#!/usr/bin/env node
/*
  Diagnóstico da ligação do Sistema de Pessoal à Gestão Escolar (os docentes e os estudantes):
    node --env-file=.env scripts/diagnostico-ligacao.js [<ano lectivo>]
  Escreve: para onde envia (o endereço, se tem a chave, se passa pela Cibersegurança), quantos docentes e estudantes
  há por ano lectivo, a fila de envio (por enviar, enviados, com erro) e os erros mais frequentes, e faz um envio de
  teste VAZIO e assinado à Gestão Escolar (não muda nada lá). Não mostra chaves nem dados pessoais.
*/
import { pathToFileURL } from 'node:url'
import { assinar } from '../src/aplicacao/sincronizacao.js'

export async function diagnosticoLigacao(contentor, anoLetivo = '') {
  const { bd, config } = contentor
  const l = []
  const portal = config.portal ?? {}
  l.push('SISTEMA DE PESSOAL → GESTÃO ESCOLAR')
  l.push(`  Endereço da Gestão Escolar (PORTAL_API_URL): ${portal.url || 'NÃO ESTÁ DEFINIDO — o Pessoal não envia a ninguém'}`)
  l.push(`  Chave partilhada (INTEGRACAO_CHAVE): ${portal.chave ? `definida (${portal.chave.length} caracteres)` : 'NÃO ESTÁ DEFINIDA'}`)
  l.push(`  Passa pela Cibersegurança (CIBERSEGURANCA_URL): ${config.ciberseguranca?.url || 'não (envia directamente)'}`)
  // os anos lectivos de docentes e estudantes
  const anos = await bd.anoAcademico.groupBy({ by: ['anoLetivo', 'papel'], _count: true, orderBy: { anoLetivo: 'desc' } })
  l.push('', 'DOCENTES E ESTUDANTES NO PESSOAL (por ano lectivo)')
  for (const a of anos.slice(0, 16)) l.push(`  ${a.anoLetivo} ${a.papel.padEnd(9)} ${a._count}`)
  const ano = anoLetivo || anos.find((a) => a.papel === 'docente')?.anoLetivo || ''
  if (ano) {
    const ids = (await bd.anoAcademico.findMany({ where: { anoLetivo: ano, papel: 'docente' }, select: { pessoaId: true } })).map((x) => x.pessoaId)
    const ps = await bd.pessoa.findMany({ where: { id: { in: ids } }, select: { ativo: true, docentePendente: true, sincronizacao: { select: { estado: true, erro: true } } } })
    const n = (f) => ps.filter(f).length
    l.push('', `DOCENTES DE ${ano} NO PESSOAL: ${ps.length}`)
    l.push(`  activos ${n((p) => p.ativo)} · à espera do despacho do Comandante ${n((p) => p.docentePendente)} · sem fila de envio ${n((p) => !p.sincronizacao)}`)
    l.push(`  enviados ${n((p) => p.sincronizacao?.estado === 'enviado')} · por enviar ${n((p) => p.sincronizacao?.estado === 'pendente')} · com erro ${n((p) => p.sincronizacao?.estado === 'erro')}`)
  }
  // a fila de envio
  const fila = await bd.sincronizacao.groupBy({ by: ['estado'], _count: true })
  l.push('', `FILA DE ENVIO: ${fila.map((f) => `${f.estado} ${f._count}`).join(' · ') || 'vazia'}`)
  const erros = await bd.sincronizacao.groupBy({ by: ['erro'], where: { estado: 'erro' }, _count: true, orderBy: { _count: { erro: 'desc' } }, take: 8 })
  for (const e of erros) l.push(`  ${String(e._count).padStart(4)} × ${String(e.erro).slice(0, 180)}`)
  const ultima = await bd.sincronizacao.findFirst({ where: { ultimaTentativa: { not: null } }, orderBy: { ultimaTentativa: 'desc' }, select: { ultimaTentativa: true } })
  l.push(`  última tentativa de envio: ${ultima?.ultimaTentativa ? new Date(ultima.ultimaTentativa).toISOString().replace('T', ' ').slice(0, 19) : 'nunca'}`)
  // um envio de teste, vazio e assinado (directamente à Gestão Escolar)
  const ciber = config.ciberseguranca?.url
  l.push('', `ENVIO DE TESTE (vazio, assinado, ${ciber ? 'pela Cibersegurança, como os envios verdadeiros' : 'directamente à Gestão Escolar'})`)
  if (!portal.url || !portal.chave) l.push('  não se pode testar: falta o endereço ou a chave')
  else {
    const corpo = JSON.stringify({ pessoas: [] })
    const data = String(Math.floor(Date.now() / 1000))
    try {
      const destino = `${portal.url}/api/integracao/pessoal/contas`
      const cab = { 'Content-Type': 'application/json', 'X-Pessoal-Data': data, 'X-Pessoal-Assinatura': assinar(portal.chave, data, corpo) }
      const r = ciber
        ? await fetch(`${ciber.replace(/\/$/, '')}/api/passagem`, { method: 'POST', body: corpo, signal: AbortSignal.timeout(15_000), headers: { ...cab, 'X-Esg-Destino': destino } })
        : await fetch(destino, { method: 'POST', body: corpo, signal: AbortSignal.timeout(15_000), headers: cab })
      const j = await r.json().catch(() => ({}))
      l.push(`  resposta ${r.status}: ${r.ok ? 'a Gestão Escolar aceitou (endereço e chave certos)' : j.erro || j.codigo || 'recusado'}`)
      if (r.status === 401) l.push('  → a chave do Pessoal não é a mesma da Gestão Escolar (INTEGRACAO_CHAVE diferente)')
      if (j.codigo === 'sem_ciberseguranca') l.push('  → a Gestão Escolar ainda exige a Cibersegurança (CIBERSEGURANCA_CHAVE na configuração dela)')
    } catch (e) {
      l.push(`  sem resposta: ${e.message} → a Gestão Escolar não está a funcionar nesse endereço`)
    }
  }
  return l
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { criarConfig } = await import('../src/config.js')
  const { criarContentor } = await import('../src/contentor.js')
  const contentor = criarContentor(criarConfig())
  try {
    console.log((await diagnosticoLigacao(contentor, process.argv[2] ?? '')).join('\n'))
  } finally {
    await contentor.fechar()
  }
}
