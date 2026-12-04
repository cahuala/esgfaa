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
    assert.ok(p.porLigar.some((x) => x.sistema === 'pessoal'), 'o Pessoal também se liga')
    await comandante.post('/api/admin/comandante/decidir').send({ sistema: 'escolar', colecao: item.colecao, id: item.id, decisao: 'aprovar' }).expect(200)
    assert.equal(await amb.contentor.prisma.docencia.count({ where: { cadeiraId: uc.id, estado: 'aprovada' } }), 1)
    const depois = (await comandante.get('/api/admin/comandante/pendentes').expect(200)).body
    assert.ok(!depois.sistemas[0].itens.some((x) => x.colecao === 'distribuicao_docente'))
  })

  it('em cada sistema: os utilizadores (bloquear e desbloquear), a actividade e entrar já como Comandante', async () => {
    const vitima = await amb.criarUtilizador('ensino')
    const u = (await comandante.get('/api/admin/comandante/escolar/utilizadores').expect(200)).body
    assert.ok(u.papeis.some((p) => p.id === 'comandante'))
    assert.ok(u.utilizadores.some((x) => x.id === vitima.id))
    await comandante.post('/api/admin/comandante/escolar/utilizadores').send({ id: vitima.id, accao: 'bloquear' }).expect(200)
    assert.equal((await amb.com(vitima.token).get('/api/admin/eu')).status, 401)
    await comandante.post('/api/admin/comandante/escolar/utilizadores').send({ id: vitima.id, accao: 'desbloquear' }).expect(200)
    const act = (await comandante.get('/api/admin/comandante/escolar/actividade').expect(200)).body
    assert.ok(act.actividade.length > 0)
    const { url } = (await comandante.post('/api/admin/comandante/escolar/entrar').expect(200)).body
    const codigo = decodeURIComponent(/codigo-comandante=([^&]+)/.exec(url)[1])
    const e = (await amb.http().post('/api/admin/entrar-comandante').send({ codigo }).expect(200)).body
    assert.equal((await amb.com(e.token).get('/api/admin/eu').expect(200)).body.papel, 'comandante')
    // o código só serve uma vez
    assert.equal((await amb.http().post('/api/admin/entrar-comandante').send({ codigo })).status, 401)
  })
  it('a Escola num só pedido: o retrato de cada sistema (turmas e discentes, site, biblioteca), os utilizadores e a actividade', async () => {
    await comandante.put('/api/admin/comandante/ligacoes').send({ sistemas: [{ sistema: 'escolar', api: 'http://escolar.teste', painel: 'http://escolar.teste' }] }).expect(200)
    assert.equal((await ensino.get('/api/admin/comandante/geral')).status, 403)
    const g = (await comandante.get('/api/admin/comandante/geral').expect(200)).body
    const esc = g.sistemas.find((x) => x.sistema === 'escolar')
    assert.equal(esc.ok, true, esc.erro)
    assert.ok(esc.resumo.escola.geral.turmas >= 1, 'as turmas do ano')
    assert.ok(esc.resumo.escola.turmas.some((t) => t.nome === 'CEM A'))
    assert.ok(esc.resumo.site && esc.resumo.biblioteca, 'o site e a biblioteca')
    assert.ok(esc.utilizadores.some((u) => u.papel === 'comandante'))
    assert.ok(esc.papeis.length > 0)
    assert.ok(esc.actividade.length > 0, 'o que se fez')
    assert.equal(typeof esc.resumo.biblioteca.visitasPorVerificar, 'number')
    assert.ok(esc.resumo.saude && 'copia' in esc.resumo.saude && 'teste' in esc.resumo.saude, 'a saúde do sistema')
  })
  it('o que decide e o que delega, em cada sistema, a partir do Sistema do Comandante', async () => {
    const d = (await comandante.get('/api/admin/comandante/delegacoes').expect(200)).body
    const esc = d.sistemas.find((x) => x.sistema === 'escolar')
    assert.ok(esc.ok && esc.categorias.some((c) => c.id === 'notas'))
    await comandante.put('/api/admin/comandante/escolar/delegacoes').send({ notas: 'director_ensino' }).expect(200)
    assert.equal((await comandante.get('/api/admin/comandante/delegacoes').expect(200)).body.sistemas.find((x) => x.sistema === 'escolar').categorias.find((c) => c.id === 'notas').papel, 'director_ensino')
    await comandante.put('/api/admin/comandante/escolar/delegacoes').send({}).expect(200)
  })

  it('os estudantes de um ano lectivo: as turmas desse ano e, da turma escolhida, a lista com o último acesso', async () => {
    const r = (await comandante.get('/api/admin/comandante/escolar/estudantes?anoLetivo=2026/2027').expect(200)).body
    assert.ok(r.anos.includes('2026/2027'))
    assert.equal(r.anoLetivo, '2026/2027')
    const t = r.turmas.find((x) => x.nome === 'CEM A')
    assert.ok(t)
    const d = (await comandante.get(`/api/admin/comandante/escolar/estudantes?anoLetivo=2026/2027&turmaId=${t.id}`).expect(200)).body
    assert.equal(d.turma.nome, 'CEM A')
    assert.ok(Array.isArray(d.turma.estudantes))
    assert.equal((await ensino.get('/api/admin/comandante/escolar/estudantes')).status, 403)
  })
})

describe('Sistema do Comandante instalado: encontra os sistemas deste servidor', () => {
  let amb
  after(() => amb?.fechar())
  it('sem ligações gravadas, os endereços deste servidor; «Detectar» diz quem responde; a Cibersegurança vigia-o', async () => {
    // só a Gestão Escolar (porta 3001) responde neste ensaio
    const buscarComandante = async (url) => (url.startsWith('http://127.0.0.1:3001/') ? { ok: true, status: 200, json: async () => ({ ok: true, sistema: 'escolar' }) } : Promise.reject(Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } })))
    amb = await criarAmbiente({ env: { SISTEMA: 'comandante', INTEGRACAO_CHAVE: CHAVE, REPLICACAO_URL: 'https://portal.exemplo.ao' }, externos: { buscarComandante } })
    const cmd = amb.com((await amb.oComandante()).token)
    const l = (await cmd.get('/api/admin/comandante/ligacoes').expect(200)).body
    assert.equal(l.sistemas.find((x) => x.sistema === 'escolar').api, 'http://127.0.0.1:3001')
    assert.equal(l.sistemas.find((x) => x.sistema === 'pessoal').api, 'http://127.0.0.1:3002')
    assert.equal(l.sistemas.find((x) => x.sistema === 'revista').api, 'https://portal.exemplo.ao/sistema-revista')
    const d = (await cmd.post('/api/admin/comandante/detectar').expect(200)).body
    assert.equal(d.sistemas.find((x) => x.sistema === 'escolar').responde, true)
    const b = d.sistemas.find((x) => x.sistema === 'biblioteca')
    assert.deepEqual([b.responde, b.erro], [false, 'ECONNREFUSED'])
    // a lista da Cibersegurança, mesmo gravada antes, passa a ter o Sistema do Comandante
    await amb.contentor.repositorios.paginas.guardar('monitorizacao-sistemas', { sistemas: [{ id: 'escolar', nome: 'Gestão Escolar', tipo: 'escolar', dominio: '', endereco: 'http://127.0.0.1:3001' }] }, null)
    const lista = await amb.contentor.servicos.monitorizacao.lista()
    assert.deepEqual(lista.map((x) => x.tipo), ['escolar', 'comandante'])
  })
})
