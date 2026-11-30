import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { vinculosAConferir } from '../../scripts/carregar-relacoes.js'

/*
  Guardar só uma parte da ficha (os familiares, o registo biográfico, a disciplina) não muda a função na Escola
  (o zod 4 punha o «Efectivo» por omissão); e as fichas que a falha antiga pode ter mudado ficam para conferir.
*/
describe('A função na Escola não muda ao guardar só uma parte da ficha', () => {
  let amb, adm, est
  before(async () => {
    amb = await criarAmbiente()
    adm = amb.com(await amb.entrar())
    est = (await adm.post('/api/pessoas').send(militar({ nome: 'Major Estudante Familiares', nip: 'NIPVIN1', vinculo: 'estudante' })).expect(201)).body
  })
  after(() => amb.fechar())

  it('os familiares e o registo biográfico gravam-se e o estudante continua estudante', async () => {
    await adm.put(`/api/pessoas/${est.id}`).send({ agregado: [{ nome: 'Filho Do Estudante', parentesco: 'Filho' }] }).expect((r) => assert.equal(r.status, 200, JSON.stringify(r.body)))
    await adm.put(`/api/pessoas/${est.id}`).send({ registo: { saude: { dador: true } } }).expect((r) => assert.equal(r.status, 200, JSON.stringify(r.body)))
    assert.equal((await amb.contentor.bd.pessoa.findUnique({ where: { id: est.id } })).vinculo, 'estudante')
  })

  it('a ficha que a falha antiga passou a efectivo aparece para conferir (sem se mudar)', async () => {
    const bd = amb.contentor.bd
    const p = (await adm.post('/api/pessoas').send(militar({ nome: 'Capitão Antigo Estudante', nip: 'NIPVIN2', vinculo: 'estudante' })).expect(201)).body
    await adm.post(`/api/pessoas/${p.id}/anos-academicos`).send({ anoLetivo: '2025/2026', papel: 'estudante', curso: '17.º Curso' }).expect(201)
    await bd.pessoa.update({ where: { id: p.id }, data: { vinculo: 'funcionario' } })
    await bd.auditoria.create({ data: { utilizador: 'x', acao: 'editar_ficha', alvo: `${p.nome} (#${p.id})`, detalhes: { campos: ['agregado', 'vinculo'] } } })
    const l = await vinculosAConferir(bd)
    assert.equal(l.length, 1)
    assert.match(l[0], /Capitão Antigo Estudante.*anos lectivos como estudante/)
    assert.equal((await bd.pessoa.findUnique({ where: { id: p.id } })).vinculo, 'funcionario')
  })
})
