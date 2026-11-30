import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

/*
  Militares agregados: estão na Escola e registados, mas não contam no efectivo até chegar a nomeação; com a
  nomeação passam a efectivos (fica na história da ficha).
*/
describe('Militares agregados (à espera da nomeação)', () => {
  let amb, adm, ag
  before(async () => {
    amb = await criarAmbiente()
    adm = amb.com(await amb.entrar())
    ag = (await adm.post('/api/pessoas').send(militar({ nome: 'Tenente Agregado Espera', nip: 'NIPAGR1', vinculo: 'agregado' })).expect(201)).body
    await adm.post('/api/pessoas').send(militar({ nome: 'Capitão Efectivo Normal', nip: 'NIPAGR2' })).expect(201)
  })
  after(() => amb.fechar())

  it('regista-se, mas fica fora do efectivo (lista e painel); vê-se pelo filtro e pela pesquisa', async () => {
    const efectivo = (await adm.get('/api/pessoas').expect(200)).body
    assert.ok(!efectivo.some((p) => p.id === ag.id))
    assert.ok(efectivo.some((p) => p.nome === 'Capitão Efectivo Normal'))
    assert.deepEqual((await adm.get('/api/pessoas').query({ vinculo: 'agregado' }).expect(200)).body.map((p) => p.id), [ag.id])
    assert.ok((await adm.get('/api/pessoas').query({ q: 'Agregado Espera' }).expect(200)).body.some((p) => p.id === ag.id))
    assert.equal((await adm.get('/api/painel').expect(200)).body.totais.agregados, 1)
  })

  it('só os militares ficam agregados', async () => {
    await adm.post('/api/pessoas').send({ tipo: 'civil', vinculo: 'agregado', nome: 'Civil Que Nao Pode', genero: 'F' }).expect(400)
  })

  it('com a nomeação passa a efectivo, com a data e o documento na história', async () => {
    const r = (await adm.post(`/api/pessoas/${ag.id}/nomeacao`).send({ data: '2026-11-20', documento: 'Ordem de Serviço n.º 12/2026' }).expect(200)).body
    assert.equal(r.vinculo, 'funcionario')
    assert.ok((await adm.get('/api/pessoas').expect(200)).body.some((p) => p.id === ag.id))
    const ev = await amb.contentor.bd.evento.findFirst({ where: { pessoaId: ag.id, tipo: 'colocacao' } })
    assert.match(ev.descricao, /Ordem de Serviço n\.º 12\/2026/)
    await adm.post(`/api/pessoas/${ag.id}/nomeacao`).send({ data: '2026-11-21' }).expect(400)
  })
})
