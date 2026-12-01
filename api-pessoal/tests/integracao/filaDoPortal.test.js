import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { carregarAcademicos, garantirFilaDoPortal, reenviarIdentificacao } from '../../scripts/carregar-relacoes.js'

/*
  Os docentes e os estudantes que já tinham ficha (o efectivo) e a quem a carga das listas acrescentou a função e o
  ano lectivo entram na fila de envio para a Gestão Escolar (antes ficavam de fora e não chegavam lá).
*/
describe('A fila de envio para a Gestão Escolar não deixa ninguém de fora', () => {
  let amb, adm
  const u = { email: 'carregamento', nome: 'Carregamento', papel: 'administrador' }
  before(async () => { amb = await criarAmbiente(); adm = amb.com(await amb.entrar()) })
  after(() => amb.fechar())

  it('o efectivo que a lista diz ser docente deste ano fica na fila', async () => {
    const p = (await adm.post('/api/pessoas').send(militar({ nome: 'Coronel Efectivo E Docente', nip: 'NIPFILA1' })).expect(201)).body
    assert.equal(await amb.contentor.bd.sincronizacao.count({ where: { pessoaId: p.id } }), 0)
    await carregarAcademicos(amb.contentor, { versao: 'fila-1', pessoas: [{ nome: 'Coronel Efectivo E Docente', tipo: 'militar', posto: 'coronel', ramo: 'EXE', fps: 'QP', nip: 'NIPFILA1', docente: { tipo: 'efectivo' }, anos: [{ anoLetivo: '2026/2027', papel: 'docente' }] }] }, u)
    assert.equal((await amb.contentor.bd.sincronizacao.findUnique({ where: { pessoaId: p.id } }))?.estado, 'pendente')
  })

  it('quem é docente ou estudante e nunca entrou na fila entra na actualização seguinte', async () => {
    const bd = amb.contentor.bd
    const p = (await adm.post('/api/pessoas').send(militar({ nome: 'Major Estudante Sem Fila', nip: 'NIPFILA2' })).expect(201)).body
    await bd.pessoa.update({ where: { id: p.id }, data: { outrosVinculos: ['estudante'] } })
    await bd.sincronizacao.deleteMany({ where: { pessoaId: p.id } })
    const r = (await garantirFilaDoPortal(amb.contentor)).join('\n')
    assert.match(r, /entraram na fila/)
    assert.equal((await bd.sincronizacao.findUnique({ where: { pessoaId: p.id } }))?.estado, 'pendente')
    assert.deepEqual(await garantirFilaDoPortal(amb.contentor), [])
  })

  it('quando o conteúdo enviado muda, os já enviados voltam à fila uma só vez', async () => {
    const bd = amb.contentor.bd
    await bd.sincronizacao.updateMany({ data: { estado: 'enviado' } })
    assert.match((await reenviarIdentificacao(amb.contentor)).join('\n'), /voltam a ser enviados/)
    assert.equal(await bd.sincronizacao.count({ where: { estado: 'enviado' } }), 0)
    await bd.sincronizacao.updateMany({ data: { estado: 'enviado' } })
    assert.deepEqual(await reenviarIdentificacao(amb.contentor), [])
  })
})
