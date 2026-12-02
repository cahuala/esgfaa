import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  As listas do ano lectivo (discentes e docentes, num só pedido) e alocar mais depressa: as cadeiras ainda sem
  docentes recebem os docentes da mesma cadeira do mesmo curso no ano anterior (propostos ao Comandante).
*/
describe('Listas do ano e cópia dos docentes do ano anterior', () => {
  let amb, ensino, prof, antiga, nova
  before(async () => {
    amb = await criarAmbiente({ env: { APROVACAO_COMANDANTE: 'sim' } })
    const admin = amb.com(await amb.entrar())
    await admin.post('/api/admin/colecoes/cursos').send({ nome: 'Curso de Estado-Maior' })
    ensino = amb.com((await amb.criarUtilizador('ensino')).token)
    prof = (await ensino.post('/api/admin/academico/contas').send({ tipo: 'docente', nome: 'Docente Do Ano Anterior', email: 'anterior@esgfaa.gov.ao' })).body
    const t1 = (await admin.post('/api/admin/academico/turmas').send({ curso: 'curso-de-estado-maior', anoLetivo: '2025/2026', nome: 'CEM 2025' })).body
    const t2 = (await admin.post('/api/admin/academico/turmas').send({ curso: 'curso-de-estado-maior', anoLetivo: '2026/2027', nome: 'CEM 2026' })).body
    antiga = (await admin.post(`/api/admin/academico/turmas/${t1.id}/cadeiras`).send({ codigo: 'EST101', nome: 'Estratégia' })).body
    nova = (await admin.post(`/api/admin/academico/turmas/${t2.id}/cadeiras`).send({ codigo: 'EST101', nome: 'Estratégia' })).body
    await admin.put(`/api/admin/academico/cadeiras/${antiga.id}/docentes`).send({ docentes: [{ docenteId: prof.id, papel: 'regente', horas: 40 }] }).expect(200)
    await amb.registarEMatricular(ensino, t2.id, { nome: 'Discente Da Lista', email: 'discente.lista@esgfaa.gov.ao' })
  })
  after(() => amb.fechar())

  it('copia os docentes da mesma cadeira do ano anterior, propostos, e não toca nas que já têm', async () => {
    const r = (await ensino.post('/api/admin/academico/alocacao/copiar-ano-anterior').send({ anoLetivo: '2026/2027' }).expect(200)).body
    assert.equal(r.copiadas, 1)
    assert.equal(r.anterior, '2025/2026')
    const c = (await ensino.get(`/api/admin/academico/cadeiras/${nova.id}`).expect(200)).body
    assert.deepEqual(c.docentesPropostos.map((d) => [d.id, d.papel, d.horas]), [[prof.id, 'regente', 40]])
    assert.equal((await ensino.post('/api/admin/academico/alocacao/copiar-ano-anterior').send({ anoLetivo: '2026/2027' }).expect(200)).body.copiadas, 0)
  })

  it('as listas do ano: os discentes com a turma e os docentes com as cadeiras e as horas', async () => {
    const l = (await ensino.get('/api/admin/academico/listas?anoLetivo=2026/2027').expect(200)).body
    assert.equal(l.turmas.length, 1)
    assert.ok(l.discentes.some((e) => e.nome === 'Discente Da Lista' && e.turma === 'CEM 2026'))
    const d = l.docentes.find((x) => x.id === prof.id)
    assert.equal(d.horas, 40)
    assert.equal(d.cadeiras[0].nome, 'Estratégia')
  })

  it('a turma inactiva de um ano fechado aparece na alocação e recebe docentes (registo de quem leccionou)', async () => {
    const prisma = amb.contentor.prisma
    await prisma.turma.update({ where: { id: antiga.turmaId }, data: { ativa: false } })
    await prisma.anoLetivo.update({ where: { id: '2025/2026' }, data: { fechado: true } }).catch(() => {})
    const a = (await ensino.get('/api/admin/academico/alocacao').expect(200)).body
    assert.ok(a.cadeiras.some((c) => c.id === antiga.id))
    assert.ok(a.docentes.find((x) => x.docente.id === prof.id).cadeiras.some((c) => c.anoLetivo === '2025/2026'))
    const r = (await ensino.put(`/api/admin/academico/cadeiras/${antiga.id}/docentes`).send({ docentes: [{ docenteId: prof.id, papel: 'regente', horas: 45 }] }).expect(200)).body
    assert.equal(r.docentes[0].horas, 45)
  })
})
