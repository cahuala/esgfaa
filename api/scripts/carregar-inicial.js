#!/usr/bin/env node
/*
  Carga inicial da Gestão Escolar, na instalação (e em cada actualização; não repete nada):
    - arranque-*.json        as turmas do ano lectivo com as cadeiras dos planos, as matrículas, o departamento de
                             cada cadeira e os docentes habituais (propostos ao Comandante);
    - gestao-pautas*.json    as pautas assinadas do arquivo (as notas, a média final e a classificação), com as contas
                             dos discentes que o Pessoal ainda não enviou (activas, para verem as notas);
    - programas-*.json       os programas das cadeiras (objectivos e plano das sessões), dos planos de curso.
  No fim, as cadeiras do arquivo sem horas nem créditos ficam com os do plano actual do mesmo curso.
  O que já está no sistema não muda; os anos fechados ficam de fora.
    node --env-file=<config> scripts/carregar-inicial.js <pasta com os ficheiros> [relatorio.txt]
*/
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { postoOficial } from '../src/dominio/academico/pessoas/postos.js'

// quem carrega: a instalação (fica no registo de actividades)
const INSTALACAO = { id: null, nome: 'Instalação (carga inicial do arquivo)', papel: 'administrador', pode: () => true, exigir: () => {} }

export async function carregarInicial(contentor, pasta) {
  const linhas = [`Carga inicial da Gestão Escolar — ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, '']
  const ctx = { actor: INSTALACAO, ip: null, agente: 'instalador' }
  const arq = contentor.servicos.administracaoEscolar.arquivo
  const ficheiros = fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((f) => f.endsWith('.json')).sort() : []
  if (!ficheiros.length) return [...linhas, `Sem ficheiros para carregar em ${pasta}.`]
  // primeiro o arranque do ano (o catálogo das cadeiras), depois o arquivo
  // pela ordem certa: o arranque do ano (o catálogo), as pautas e as turmas do arquivo, os docentes de cada ano (precisam
  // das turmas) e os horários (precisam dos docentes nas turmas)
  const ORDEM = { 'arranque-ano-lectivo': 0, 'arquivo-administracao-escolar': 1, 'docentes-dos-anos': 2, 'docentes-horarios': 3, programas: 4 }
  const lidos = ficheiros.map((f) => ({ f, j: JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')) })).sort((a, b) => (ORDEM[a.j.tipo] ?? 1) - (ORDEM[b.j.tipo] ?? 1) || a.f.localeCompare(b.f))
  for (const { f, j } of lidos) {
    try {
      // os docentes dos horários do arquivo: ficam guardados para a Repartição confirmar (Docentes dos horários)
      if (j.tipo === 'docentes-horarios') {
        const g = await contentor.servicos.administracaoEscolar.docentesHorarios.guardar(ctx, { linhas: j.linhas ?? [] })
        // os anos anteriores sem dúvida ficam logo; o resto espera pela Repartição
        const sd = await contentor.servicos.administracaoEscolar.docentesHorarios.confirmarSemDuvida(ctx)
        linhas.push(`${f}: ${g.linhas} linha(s) dos horários guardadas; ${sd.feitas} docente(s) sem dúvida ficaram nas cadeiras dos anos anteriores — os outros confirma-os a Repartição em «Configuração do ensino › Arquivo e instalação › Docentes dos horários antigos».`, '')
        continue
      }
      // quem assina (dos documentos assinados do arquivo), escrito à mão só onde ainda não há nome: o do Pessoal
      // (quem ocupa o cargo na orgânica) continua a valer primeiro
      if (j.tipo === 'quem-assina') {
        const conc = contentor.servicos.administracaoEscolar.conclusao
        const atual = (await conc.documentosAcademicos(ctx)).manual ?? {}
        const novos = Object.fromEntries(Object.entries(j.assinantes ?? {}).filter(([k, v]) => ['chefeRae', 'directorEnsino', 'comandante'].includes(k) && v?.nome && !atual[k]?.nome).map(([k, v]) => [k, { cargo: atual[k]?.cargo || v.cargo || '', nome: v.nome, posto: v.posto ?? '', origem: 'manual' }]))
        if (Object.keys(novos).length) await conc.guardarDocumentosAcademicos(ctx, novos)
        linhas.push(`${f}: ${Object.keys(novos).length ? `escrito à mão (sem o Pessoal): ${Object.values(novos).map((x) => `${x.nome} — ${x.cargo}`).join('; ')}` : 'quem assina já estava escrito (fica como está).'}`, '')
        continue
      }
      // os programas das cadeiras (dos planos de curso): só nas cadeiras que ainda não têm programa
      if (j.tipo === 'programas') {
        const g = await contentor.servicos.administracaoEscolar.planosCurso.carregarProgramas(ctx, j)
        linhas.push(`${f}: ${g.preenchidas} cadeira(s) com o programa do plano de curso; ${g.jaTinham} já tinham programa (ficam como estão).`, ...g.semCadeira.map((x) => `   sem cadeira com este nome: ${x}`), '')
        continue
      }
      // os docentes de cada ano anterior (as listas do corpo docente): nas cadeiras desse ano
      if (j.tipo === 'docentes-dos-anos') {
        const g = await arq.guardarDocentesDosAnos(ctx, j.anos ?? [])
        linhas.push(`${f}: as listas do corpo docente de ${g.anos} ano(s) lectivo(s) guardadas; ${g.propostos} docente(s) ficaram nas cadeiras desses anos (os que ainda não chegaram do Pessoal entram quando chegarem).`, '')
        continue
      }
      const r = j.tipo === 'arranque-ano-lectivo'
        ? await arq.arrancar(ctx, { anoLetivo: j.anoLetivo, cadeiras: j.cadeiras ?? [], turmas: j.turmas ?? [], simular: false })
        : await arq.importar(ctx, { turmas: j.turmas ?? [], simular: false, mesmoFechados: true })
      // as datas dos anos lectivos anteriores (dos documentos assinados)
      if (j.anos) for (const x of await arq.datasDosAnos(ctx, j.anos)) linhas.push(`   datas do ano lectivo ${x}`)
      linhas.push(`${f}:`)
      for (const t of r.turmas) {
        linhas.push(`   ${t.turma}: ${t.estado}${t.motivo ? ` — ${t.motivo}` : ''}${t.discentes !== undefined ? ` · ${t.discentes} discente(s), ${t.comConta} com conta` : ''}${t.contasNovas?.length ? `, ${t.contasNovas.length} conta(s) criada(s)` : ''}`)
        if (t.nomeNaLista) linhas.push(`      nome: ${t.nomeNaLista}`)
        if (t.foraDaLista?.length) linhas.push(`      matriculados no sistema que não vêm na lista (ficam; a Repartição confere): ${t.foraDaLista.join('; ')}`)
        if (t.semConta?.length) linhas.push(`      sem conta (não se pôde criar): ${t.semConta.join('; ')}`)
      }
      if (j.avisos?.length) linhas.push('   Para conferir:', ...j.avisos.map((a) => `   - ${a}`))
    } catch (e) {
      linhas.push(`${f}: ERRO — ${e.message}`)
    }
    linhas.push('')
  }
  // as cadeiras do arquivo sem horas nem créditos ficam com os do plano actual do mesmo curso
  try {
    const h = await contentor.servicos.administracaoEscolar.planosCurso.horasDoPlanoActual(ctx)
    if (h.preenchidas || h.semPar.length) linhas.push(`Horas e créditos do plano actual em ${h.preenchidas} cadeira(s) do arquivo (os planos da época não os tinham).`, ...(h.semPar.length ? ['   Sem cadeira correspondente no plano actual (ficam sem horas):', ...h.semPar.map((x) => `   - ${x}`)] : []), '')
  } catch (e) {
    linhas.push(`Horas do plano actual: ERRO — ${e.message}`, '')
  }
  // no fim: os anos lectivos anteriores ao actual ficam fechados (só consulta e impressão)
  const fechados = await contentor.servicos.administracaoEscolar.anosLetivos.fecharAnteriores().catch(() => [])
  if (fechados.length) linhas.push(`Anos lectivos fechados (anteriores ao actual: só consulta e impressão): ${fechados.join(', ')}.`, '')
  linhas.push(...await corrigirPostos(contentor.prisma))
  return linhas
}

/*
  Os postos das contas escritos como na lei: as contas criadas pelas pautas do arquivo e pelas listas ficaram com o
  posto como vinha escrito («T. Coronel», «BRIGA», «Sup-Chefe», «tenente_coronel»…). Muda só o que se reconhece (os
  postos das forças estrangeiras ficam como estão, com o equivalente das FAA para ordenar); o que vem do Pessoal já
  está certo. Corre em todas as actualizações (o que já está certo não muda).
*/
export async function corrigirPostos(prisma) {
  const contas = await prisma.contaPortal.findMany({ where: { tipo: { in: ['estudante', 'docente'] } }, select: { id: true, dados: true } })
  const exemplos = new Map()
  let n = 0
  for (const c of contas) {
    const d = c.dados ?? {}
    if (!d.posto) continue
    const po = postoOficial(d.posto, d.ramo)
    const novo = { ...d, posto: po.posto, ...(po.postoEquivalente && !d.postoEquivalente ? { postoEquivalente: po.postoEquivalente } : {}) }
    if (novo.posto === d.posto && novo.postoEquivalente === d.postoEquivalente) continue
    await prisma.contaPortal.update({ where: { id: c.id }, data: { dados: novo } })
    n++
    if (novo.posto !== d.posto) exemplos.set(`${d.posto} → ${novo.posto}`, (exemplos.get(`${d.posto} → ${novo.posto}`) ?? 0) + 1)
  }
  const semPosto = contas.filter((c) => !c.dados?.posto).length
  return n || semPosto ? ['', `Postos: ${n} conta(s) com o posto escrito como na lei.${semPosto ? ` ${semPosto} conta(s) sem posto (civis, ou à espera do Sistema de Pessoal).` : ''}`, ...[...exemplos].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => `   ${k} (${v})`)] : []
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [pasta, relatorio] = process.argv.slice(2)
  if (!pasta || !fs.existsSync(pasta)) {
    console.log('Sem dados para a carga inicial.')
    process.exit(0)
  }
  const { criarConfig } = await import('../src/infraestrutura/config.js')
  const { criarContentor } = await import('../src/contentor.js')
  const contentor = criarContentor(criarConfig())
  let linhas
  try {
    linhas = await carregarInicial(contentor, pasta)
  } finally {
    await contentor.fechar()
  }
  const texto = linhas.join('\n')
  console.log(texto)
  if (relatorio) fs.writeFileSync(relatorio, `\uFEFF${texto.replace(/\n/g, '\r\n')}\r\n`)
}
