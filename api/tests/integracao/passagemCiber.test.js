import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { ServicoPassagem, seloCiber, viaCiberseguranca } from '../../src/aplicacao/passagem.js'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  A passagem da Cibersegurança: toda a comunicação entre os sistemas vai por ela; só entrega o que verificou; os
  sistemas com a chave dela só aceitam o que traz o selo.
*/
const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const CIBER = 'chave-da-ciberseguranca-com-mais-de-32-caracteres'
const DESTINO = 'http://escolar.interno:3001'
const assinar = (data, corpo) => crypto.createHmac('sha256', CHAVE).update(`${data}.${corpo}`).digest('hex')
const agora = () => String(Math.floor(Date.now() / 1000))
const cab = (corpo, extra = {}) => { const d = agora(); return { 'content-type': 'application/json', 'x-pessoal-data': d, 'x-pessoal-assinatura': assinar(d, corpo), ...extra } }

function passagem(entregues) {
  return new ServicoPassagem({
    destinos: [DESTINO], chaveCiber: CIBER, chaveIntegracao: CHAVE,
    buscar: async (url, o) => { entregues.push({ url, o }); return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }) },
  })
}

describe('passagem da Cibersegurança', () => {
  it('recusa destino, caminho, assinatura, __proto__ e injecções; o resto entrega com o selo', async () => {
    const entregues = []
    const p = passagem(entregues)
    const corpo = JSON.stringify({ pessoas: [] })
    const bruto = Buffer.from(corpo)
    const recusa = async (destino, h, b = bruto) => (await p.passar({ de: '10.0.0.5', destino, cabecalhos: h, bruto: b })).estado
    assert.equal(await recusa('http://outro.sitio/api/integracao/pessoal/contas', cab(corpo)), 403)
    assert.equal(await recusa(`${DESTINO}/api/admin/utilizadores`, cab(corpo)), 403)
    assert.equal(await recusa(`${DESTINO}/api/integracao/pessoal/contas`, { 'content-type': 'application/json' }), 403)
    const errada = cab(corpo); errada['x-pessoal-assinatura'] = 'a'.repeat(64)
    assert.equal(await recusa(`${DESTINO}/api/integracao/pessoal/contas`, errada), 403)
    const proto = '{"pessoas":[],"__proto__":{"admin":true}}'
    assert.equal(await recusa(`${DESTINO}/api/integracao/pessoal/contas`, cab(proto), Buffer.from(proto)), 403)
    const inj = JSON.stringify({ pessoas: [{ nome: "x' OR 1=1; DROP TABLE contas; --" }] })
    assert.equal(await recusa(`${DESTINO}/api/integracao/pessoal/contas`, cab(inj), Buffer.from(inj)), 403)
    assert.equal(entregues.length, 0)
    // o pedido certo passa, com o selo
    const h = cab(corpo)
    const r = await p.passar({ de: '10.0.0.5', destino: `${DESTINO}/api/integracao/pessoal/contas`, cabecalhos: h, bruto })
    assert.equal(r.estado, 200)
    const enviado = entregues[0].o.headers
    assert.equal(enviado['X-Ciber-Assinatura'], seloCiber(CIBER, enviado['X-Ciber-Data'], '/api/integracao/pessoal/contas', h['x-pessoal-assinatura']))
    const resumo = p.resumo()
    assert.equal(resumo.recusadas, 6)
    assert.equal(resumo.recentes[0].estado, 200)
  })

  it('quem envia vai pela passagem, com o destino num cabeçalho', async () => {
    const vistos = []
    const via = viaCiberseguranca(async (url, o) => { vistos.push([url, o.headers['X-Esg-Destino']]); return new Response('{}') }, 'https://ciber.interno')
    await via(`${DESTINO}/api/integracao/pessoal/contas`, { method: 'POST', headers: {} })
    assert.deepEqual(vistos, [['https://ciber.interno/api/passagem', `${DESTINO}/api/integracao/pessoal/contas`]])
  })

  it('com CIBERSEGURANCA_CHAVE, o sistema só aceita o que traz o selo', async () => {
    const amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE, CIBERSEGURANCA_CHAVE: CIBER } })
    try {
      const corpo = JSON.stringify({ pessoas: [] })
      const h = cab(corpo)
      const pedir = (extra = {}) => amb.http().post('/api/integracao/pessoal/contas').set({ ...h, ...extra }).send(corpo)
      assert.equal((await pedir()).status, 403)
      const d = agora()
      const ok = await pedir({ 'X-Ciber-Data': d, 'X-Ciber-Assinatura': seloCiber(CIBER, d, '/api/integracao/pessoal/contas', h['x-pessoal-assinatura']) })
      assert.equal(ok.status, 200, JSON.stringify(ok.body))
    } finally { await amb.fechar() }
  })
})
