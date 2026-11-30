#!/usr/bin/env node
/*
  Diagnóstico do que a Gestão Escolar recebeu do Sistema de Pessoal (os docentes e os estudantes):
    node --env-file=<escolar.env> scripts/diagnostico-ligacao.js [<ano lectivo>]
  Escreve: se tem a chave partilhada, se exige a Cibersegurança, quantas contas de docentes e de estudantes há (e
  quantas vieram do Pessoal), os docentes do ano (como o ecrã os conta: pelos anos de docente que o Pessoal envia ou
  pelas cadeiras desse ano) e os estudantes do ano por matricular. Não mostra chaves nem dados pessoais.
*/
import { pathToFileURL } from 'node:url'

export async function diagnosticoGestao(contentor, anoLetivo = '') {
  const { prisma, config } = contentor
  const l = []
  l.push('GESTÃO ESCOLAR (o que recebeu do Pessoal)')
  l.push(`  Chave partilhada com o Pessoal (INTEGRACAO_CHAVE): ${config.chaveIntegracaoPessoal ? `definida (${config.chaveIntegracaoPessoal.length} caracteres)` : 'NÃO ESTÁ DEFINIDA — recusa tudo o que vem do Pessoal'}`)
  l.push(`  Exige a Cibersegurança (CIBERSEGURANCA_CHAVE): ${config.ciberseguranca?.chave ? 'SIM — só aceita o que passa por ela' : 'não'}`)
  const contas = await prisma.contaPortal.findMany({ where: { tipo: { in: ['docente', 'estudante'] } }, select: { tipo: true, ativo: true, dados: true, anosDocente: true, criadoEm: true } })
  const doPessoal = (c) => Boolean(c.dados?.pessoalRef)
  for (const t of ['docente', 'estudante']) {
    const cs = contas.filter((c) => c.tipo === t)
    l.push(`  ${t === 'docente' ? 'Docentes' : 'Estudantes'}: ${cs.length} conta(s) · activas ${cs.filter((c) => c.ativo).length} · vindas do Pessoal ${cs.filter(doPessoal).length}`)
  }
  const ano = anoLetivo || (await prisma.anoLetivo.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }))?.id || ''
  if (ano) {
    const porAnos = contas.filter((c) => c.tipo === 'docente' && (c.anosDocente ?? []).includes(ano)).length
    const porCadeiras = await prisma.contaPortal.count({ where: { tipo: 'docente', docencias: { some: { cadeira: { turma: { anoLetivo: ano } } } } } })
    const noEcra = await prisma.contaPortal.count({ where: { tipo: 'docente', OR: [{ docencias: { some: { cadeira: { turma: { anoLetivo: ano } } } } }, { anosDocente: { has: ano } }] } })
    l.push('', `DOCENTES DE ${ano} (como o ecrã os conta): ${noEcra}`)
    l.push(`  com o ano vindo do Pessoal ${porAnos} · com cadeiras atribuídas nesse ano ${porCadeiras}`)
    const est = contas.filter((c) => c.tipo === 'estudante' && (c.dados?.anosPessoal ?? []).some((a) => a.anoLetivo === ano))
    l.push(`  estudantes que o Pessoal diz estarem em ${ano}: ${est.length}`)
  }
  // os docentes de cada ano lectivo (os anteriores também): pelos anos vindos do Pessoal e pelas cadeiras
  const anos = (await prisma.anoLetivo.findMany({ select: { id: true }, orderBy: { id: 'desc' }, take: 8 })).map((x) => x.id)
  if (anos.length) l.push('', 'DOCENTES POR ANO LECTIVO (como o ecrã os conta = do Pessoal ou com cadeiras)')
  for (const a of anos) {
    const doP = contas.filter((c) => c.tipo === 'docente' && (c.anosDocente ?? []).includes(a)).length
    const comCad = await prisma.contaPortal.count({ where: { tipo: 'docente', docencias: { some: { cadeira: { turma: { anoLetivo: a } } } } } })
    const total = await prisma.contaPortal.count({ where: { tipo: 'docente', OR: [{ docencias: { some: { cadeira: { turma: { anoLetivo: a } } } } }, { anosDocente: { has: a } }] } })
    const turmas = await prisma.turma.count({ where: { anoLetivo: a } })
    l.push(`  ${a}: ${total} (com o ano vindo do Pessoal ${doP} · com cadeiras ${comCad}) · ${turmas} turma(s)`)
  }
  const ultima = contas.filter(doPessoal).map((c) => c.criadoEm).sort((a, b) => b - a)[0]
  l.push(`  última conta criada a partir do Pessoal: ${ultima ? new Date(ultima).toISOString().replace('T', ' ').slice(0, 19) : 'nenhuma'}`)
  return l
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { criarConfig } = await import('../src/infraestrutura/config.js')
  const { criarContentor } = await import('../src/contentor.js')
  const contentor = criarContentor(criarConfig())
  try {
    console.log((await diagnosticoGestao(contentor, process.argv[2] ?? '')).join('\n'))
  } finally {
    await contentor.fechar()
  }
}
