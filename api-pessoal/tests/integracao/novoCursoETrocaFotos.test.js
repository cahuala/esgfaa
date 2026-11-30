import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

/*
  O estudante que já fez um curso e entra noutro: a ficha que existe (pelo BI, NIP ou n.º de agente) junta-se ao
  ano lectivo novo, sem segunda ficha, e segue para a Gestão Escolar. E a troca das fotografias de duas fichas.
*/
describe('Estudante que volta para outro curso e troca de fotografias', () => {
  let amb, adm, antigo, efectivo
  before(async () => {
    amb = await criarAmbiente()
    adm = amb.com(await amb.entrar())
    antigo = (await adm.post('/api/pessoas').send(militar({ nome: 'Major Antigo Estudante', nip: 'NIPVOLTA1', bi: '004455667LA041', vinculo: 'estudante' })).expect(201)).body
    await adm.post(`/api/pessoas/${antigo.id}/anos-academicos`).send({ anoLetivo: '2024/2025', papel: 'estudante', curso: '17.º Curso de Estado-Maior', concluido: true }).expect(201)
    await adm.put(`/api/pessoas/${antigo.id}`).send({ ativo: false, motivoSaida: 'Terminou o curso' }).expect(200)
    efectivo = (await adm.post('/api/pessoas').send(militar({ nome: 'Capitão Efectivo Da Escola', nip: 'NIPVOLTA2' })).expect(201)).body
  })
  after(() => amb.fechar())

  it('encontra quem já tem ficha pelo BI ou pelo NIP, com os cursos que já fez', async () => {
    const porBi = (await adm.get('/api/pessoas-existente').query({ bi: '004455667la041' }).expect(200)).body.pessoa
    assert.equal(porBi.id, antigo.id)
    assert.equal(porBi.ativo, false)
    assert.deepEqual(porBi.anos.map((a) => [a.anoLetivo, a.curso]), [['2024/2025', '17.º Curso de Estado-Maior']])
    assert.equal((await adm.get('/api/pessoas-existente').query({ nip: 'nipvolta2' }).expect(200)).body.pessoa.id, efectivo.id)
    assert.equal((await adm.get('/api/pessoas-existente').query({ nip: 'NINGUEM99' }).expect(200)).body.pessoa, null)
  })

  it('o antigo estudante volta como estudante do ano novo e vai para o portal (Gestão Escolar)', async () => {
    const r = (await adm.post(`/api/pessoas/${antigo.id}/novo-curso`).send({ anoLetivo: '2026/2027', curso: '33.º Curso Superior de Comando e Direcção' }).expect(200)).body
    assert.equal(r.ativo, true)
    assert.deepEqual(r.anos.map((a) => a.anoLetivo), ['2026/2027', '2024/2025'])
    const bd = amb.contentor.bd
    assert.equal((await bd.sincronizacao.findUnique({ where: { pessoaId: antigo.id } }))?.estado, 'pendente')
    assert.equal(await bd.pessoa.count({ where: { nip: 'NIPVOLTA1' } }), 1)
  })

  it('o efectivo da Escola fica também estudante (sem perder o vínculo) e na fila do portal', async () => {
    const r = (await adm.post(`/api/pessoas/${efectivo.id}/novo-curso`).send({ anoLetivo: '2026/2027', curso: '18.º Curso de Promoção' }).expect(200)).body
    assert.deepEqual(r.vinculos.sort(), ['estudante', 'funcionario'])
    assert.ok(await amb.contentor.bd.sincronizacao.findUnique({ where: { pessoaId: efectivo.id } }))
  })

  it('sem curso não se junta', async () => {
    await adm.post(`/api/pessoas/${efectivo.id}/novo-curso`).send({ anoLetivo: '2026/2027', curso: '' }).expect(400)
  })

  it('troca as fotografias de duas fichas (e a que não tinha fica com a da outra)', async () => {
    const bd = amb.contentor.bd
    await bd.pessoa.update({ where: { id: antigo.id }, data: { fotoId: 'foto-a.jpg' } })
    await bd.pessoa.update({ where: { id: efectivo.id }, data: { fotoId: 'foto-b.jpg' } })
    await adm.post('/api/fotos/trocar').send({ a: antigo.id, b: efectivo.id }).expect(200)
    assert.equal((await bd.pessoa.findUnique({ where: { id: antigo.id } })).fotoId, 'foto-b.jpg')
    assert.equal((await bd.pessoa.findUnique({ where: { id: efectivo.id } })).fotoId, 'foto-a.jpg')
    await bd.pessoa.update({ where: { id: efectivo.id }, data: { fotoId: null } })
    await adm.post('/api/fotos/trocar').send({ a: antigo.id, b: efectivo.id }).expect(200)
    assert.equal((await bd.pessoa.findUnique({ where: { id: antigo.id } })).fotoId, null)
    assert.equal((await bd.pessoa.findUnique({ where: { id: efectivo.id } })).fotoId, 'foto-b.jpg')
    await adm.post('/api/fotos/trocar').send({ a: antigo.id, b: antigo.id }).expect(400)
  })
})
