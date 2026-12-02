import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  Tirar e trocar pessoas: o estudante matriculado por engano sai da turma (sem notas; com notas, anula-se); outro
  estudante entra no lugar de um (fica com o número de matrícula); um docente é substituído por outro nas cadeiras
  do ano (com o papel e as horas de quem sai).
*/
describe('Gestão Escolar: remover e substituir estudantes e docentes', () => {
  let amb, ensino, turma, cad
  const conta = async (tipo, nome) => (await ensino.post('/api/admin/academico/contas').send({ tipo, nome, email: `${nome.toLowerCase().replace(/\W+/g, '.')}@esgfaa.gov.ao` }).expect(201)).body
  before(async () => {
    amb = await criarAmbiente()
    const admin = amb.com(await amb.entrar())
    await admin.post('/api/admin/colecoes/cursos').send({ nome: 'Curso de Estado-Maior' })
    ensino = amb.com((await amb.criarUtilizador('ensino')).token)
    turma = (await admin.post('/api/admin/academico/turmas').send({ curso: 'curso-de-estado-maior', anoLetivo: '2026/2027', nome: '10.º Curso de Estado-Maior' })).body
    cad = (await ensino.post(`/api/admin/academico/turmas/${turma.id}/cadeiras`).send({ codigo: 'EST1', nome: 'Estratégia', horas: 60 })).body
  })
  after(() => amb.fechar())

  it('remove sem notas; com notas recusa; substitui (o novo fica com o número; o antigo com notas fica anulado)', async () => {
    const a = await conta('estudante', 'Estudante Alfa Troca')
    const b = await conta('estudante', 'Estudante Beta Troca')
    const c = await conta('estudante', 'Estudante Gama Troca')
    for (const e of [a, b]) await ensino.post(`/api/admin/academico/turmas/${turma.id}/matriculas`).send({ estudanteId: e.id }).expect(201)
    let t = (await ensino.get(`/api/admin/academico/turmas/${turma.id}`).expect(200)).body
    const ma = t.matriculas.find((m) => m.estudante.id === a.id)
    const mb = t.matriculas.find((m) => m.estudante.id === b.id)
    // A sem notas: sai
    await ensino.delete(`/api/admin/academico/matriculas/${ma.id}`).expect(204)
    // B com nota: não se apaga; troca-se por C
    await ensino.put(`/api/admin/academico/cadeiras/${cad.id}/pauta`).send({ linhas: [{ estudanteId: b.id, p1: 14 }] }).expect(200)
    assert.equal((await ensino.delete(`/api/admin/academico/matriculas/${mb.id}`)).status, 409)
    const r = (await ensino.post(`/api/admin/academico/matriculas/${mb.id}/substituir`).send({ estudanteId: c.id }).expect(200)).body
    assert.equal(r.anulada, true)
    assert.equal(r.numero, mb.numero)
    t = (await ensino.get(`/api/admin/academico/turmas/${turma.id}`).expect(200)).body
    assert.deepEqual(t.matriculas.map((m) => [m.estudante.id, m.estado]).sort(), [[b.id, 'anulada'], [c.id, 'ativa']].sort())
    assert.equal((await ensino.post(`/api/admin/academico/matriculas/${mb.id}/substituir`).send({ estudanteId: c.id })).status, 409)
  })

  it('substitui o docente nas cadeiras do ano, com o papel e as horas', async () => {
    const p1 = await conta('docente', 'Docente Sai Troca')
    const p2 = await conta('docente', 'Docente Entra Troca')
    await ensino.put(`/api/admin/academico/cadeiras/${cad.id}/docentes`).send({ docentes: [{ docenteId: p1.id, papel: 'regente', horas: 40 }] }).expect(200)
    const r = (await ensino.post('/api/admin/academico/alocacao/substituir').send({ de: p1.id, para: p2.id, anoLetivo: '2026/2027' }).expect(200)).body
    assert.equal(r.cadeiras, 1)
    const c = (await ensino.get(`/api/admin/academico/cadeiras/${cad.id}`).expect(200)).body
    const todos = [...c.docentes, ...c.docentesPropostos]
    assert.deepEqual(todos.map((d) => [d.id, d.papel, d.horas]), [[p2.id, 'regente', 40]])
    assert.equal((await ensino.post('/api/admin/academico/alocacao/substituir').send({ de: p1.id, para: p2.id, anoLetivo: '2026/2027' })).status, 400)
  })
})
