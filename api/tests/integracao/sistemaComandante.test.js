import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-dos-sistemas-com-32-caracteres-ou-mais'

/*
  O Sistema do Comandante: junta o que espera por ele em cada sistema (pela ligação assinada) e envia as decisões.
  Aqui a «Gestão Escolar» é este mesmo servidor de teste: o Sistema do Comandante pede-lhe pela caixa do Comandante.
*/
describe('Sistema do Comandante: o que espera por ele em todos os sistemas, num só lugar', () => {
  let amb, comandante, ensino
  before(async () => {
    // o pedido sai para «http://escolar.teste» e chega a este servidor (supertest)
    const buscarComandante = async (url, op) => {
      const u = new URL(url)
      let pedido = amb.http().post(u.pathname)
      for (const [k, v] of Object.entries(op.headers)) pedido = pedido.set(k, v)
      const r = await pedido.send(op.body)
      return { ok: r.status < 400, status: r.status, json: async () => r.body }
    }
    amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE, APROVACAO_COMANDANTE: 'sim' }, externos: { buscarComandante } })
    comandante = amb.com((await amb.oComandante()).token)
    ensino = amb.com((await amb.criarUtilizador('ensino')).token)
  })
  after(() => amb.fechar())

  it('só o Comandante; sem assinatura, a caixa do Comandante recusa', async () => {
    assert.equal((await ensino.get('/api/admin/comandante/pendentes')).status, 403)
    assert.equal((await amb.http().post('/api/integracao/comandante/pendentes').set('Content-Type', 'application/json').send('{}')).status, 401)
  })

  it('liga a Gestão Escolar, vê a lista dos docentes à espera dele e aprova-a daqui', async () => {
    const ANO = '2026/2027'
    const admin = amb.com(await amb.entrar())
    await admin.post('/api/admin/colecoes/cursos').send({ nome: 'Curso de Estado-Maior' })
    const turma = (await ensino.post('/api/admin/academico/turmas').send({ curso: 'curso-de-estado-maior', anoLetivo: ANO, nome: 'CEM A' })).body
    // com a ligação ao Pessoal, as contas só vêm de lá: aqui cria-se directamente
    const prof = await amb.contentor.prisma.contaPortal.create({ data: { tipo: 'docente', numero: 'D2026-9001', nome: 'Docente Prof Comando', email: 'prof.comando@esgfaa.gov.ao', senha: 'x' } })
    const uc = (await ensino.post(`/api/admin/academico/turmas/${turma.id}/cadeiras`).send({ codigo: 'EST1', nome: 'Estratégia' })).body
    await ensino.put(`/api/admin/academico/cadeiras/${uc.id}/docentes`).send({ docentes: [{ docenteId: prof.id, papel: 'regente', horas: 30 }] }).expect(200)
    await ensino.post('/api/admin/academico/distribuicao').send({ anoLetivo: ANO }).expect(200)
    const director = amb.com((await amb.criarUtilizador('director_ensino')).token)
    await director.post('/api/admin/academico/distribuicao/director').send({ anoLetivo: ANO, decisao: 'aprovar' }).expect(200)

    assert.equal((await comandante.put('/api/admin/comandante/ligacoes').send({ sistemas: [{ sistema: 'escolar', api: 'nao é endereço' }] })).status, 400)
    await comandante.put('/api/admin/comandante/ligacoes').send({ sistemas: [{ sistema: 'escolar', api: 'http://escolar.teste', painel: 'http://escolar.teste' }] }).expect(200)
    const p = (await comandante.get('/api/admin/comandante/pendentes').expect(200)).body
    const esc = p.sistemas.find((x) => x.sistema === 'escolar')
    assert.equal(esc.ok, true, esc.erro)
    const item = esc.itens.find((x) => x.colecao === 'distribuicao_docente')
    assert.ok(item, 'a lista dos docentes espera pelo Comandante')
    assert.deepEqual(item.decisoes.map((d) => d.valor), ['aprovar', 'refazer', 'rejeitar'])
    assert.ok(p.porLigar.some((x) => x.sistema === 'revista'))
    assert.ok(!p.porLigar.some((x) => x.sistema === 'pessoal'), 'o Pessoal não entra')
    await comandante.post('/api/admin/comandante/decidir').send({ sistema: 'escolar', colecao: item.colecao, id: item.id, decisao: 'aprovar' }).expect(200)
    assert.equal(await amb.contentor.prisma.docencia.count({ where: { cadeiraId: uc.id, estado: 'aprovada' } }), 1)
    const depois = (await comandante.get('/api/admin/comandante/pendentes').expect(200)).body
    assert.ok(!depois.sistemas[0].itens.some((x) => x.colecao === 'distribuicao_docente'))
  })
})
