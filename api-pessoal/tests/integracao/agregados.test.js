import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { carregarRelacoes } from '../../scripts/carregar-relacoes.js'

/*
  Militares agregados: estão na Escola e registados, mas não contam no efectivo até chegar a nomeação; com a
  nomeação passam a efectivos (fica na história da ficha).
*/
describe('Militares agregados (à espera da nomeação)', () => {
  let amb, adm, ag
  before(async () => {
    amb = await criarAmbiente()
    adm = amb.com(await amb.entrar())
    ag = (await adm.post('/api/pessoas').send(militar({ nome: 'Tenente Agregado Espera', nip: 'NIPAGR1', vinculo: 'agregado', posto: 'coronel' })).expect(201)).body
    await adm.post('/api/pessoas').send(militar({ nome: 'Capitão Efectivo Normal', nip: 'NIPAGR2' })).expect(201)
  })
  after(() => amb.fechar())

  it('aparece nas listas no fim dos militares (mesmo com posto mais alto), fora dos totais do painel', async () => {
    const lista = (await adm.get('/api/pessoas').expect(200)).body
    const militares = lista.filter((p) => p.tipo === 'militar')
    assert.equal(militares.at(-1).id, ag.id)
    assert.ok(militares.findIndex((p) => p.nome === 'Capitão Efectivo Normal') < militares.findIndex((p) => p.id === ag.id))
    const antig = (await adm.get('/api/carreira/antiguidade').expect(200)).body
    assert.equal(antig.at(-1).id, ag.id)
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
    const militares = (await adm.get('/api/pessoas').expect(200)).body.filter((p) => p.tipo === 'militar')
    assert.equal(militares[0].id, ag.id) // já efectivo, o coronel passa à frente
    const ev = await amb.contentor.bd.evento.findFirst({ where: { pessoaId: ag.id, tipo: 'colocacao' } })
    assert.match(ev.descricao, /Ordem de Serviço n\.º 12\/2026/)
    await adm.post(`/api/pessoas/${ag.id}/nomeacao`).send({ data: '2026-11-21' }).expect(400)
  })

  it('a relação nominal dos agregados entra como agregados (fora do efectivo)', async () => {
    const r = (await carregarRelacoes(amb.contentor, { militares: [{ nip: 'NIPAGR9', nome: 'Major Agregado Da Relacao', tipo: 'militar', vinculo: 'Agregado (aguarda nomeação)', posto: 'Major', ramo: 'EXE', fps: 'QP', observacoes: 'Militar agregado da ESG' }] })).join('\n')
    const p = await amb.contentor.bd.pessoa.findFirst({ where: { nip: 'NIPAGR9' } })
    assert.equal(p?.vinculo, 'agregado', r)
  })
})
