import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  O Comandante escolhe o que decide e o que delega: o que delegou sai da lista dele e vai para quem o recebeu, que
  decide com a autoridade dele só nesse tipo. As contas do painel nunca se delegam.
*/
describe('o Comandante delega decisões', () => {
  let amb, comandante, bib, redator, visita
  before(async () => {
    amb = await criarAmbiente()
    comandante = amb.com((await amb.criarUtilizador('comandante')).token)
    bib = amb.com((await amb.criarUtilizador('bibliotecario')).token)
    redator = amb.com((await amb.criarUtilizador('redator')).token)
    visita = await amb.contentor.prisma.agendamentoBiblioteca.create({ data: { codigo: 'DELEG234', nome: 'Visitante Delegado', documento: 'BI000', data: '2027-01-20', hora: '10:00', pessoas: 1, estado: 'encaminhado', encaminhadoPor: 'Bibliotecária', encaminhadoEm: new Date() } })
  })
  after(() => amb.fechar())

  it('só o Comandante escolhe; as categorias e os papéis possíveis', async () => {
    assert.equal((await bib.get('/api/admin/delegacoes')).status, 403)
    const d = (await comandante.get('/api/admin/delegacoes').expect(200)).body
    assert.ok(d.categorias.some((c) => c.id === 'biblioteca' && c.papel === ''))
    assert.ok(!d.categorias.some((c) => c.id === 'utilizadores'))
    assert.ok(d.papeis.some((p) => p.id === 'bibliotecario') && !d.papeis.some((p) => ['comandante', 'administrador'].includes(p.id)))
    assert.equal((await comandante.put('/api/admin/delegacoes').send({ biblioteca: 'administrador' })).status, 400)
  })

  it('delegar as visitas à biblioteca: saem da lista do Comandante e vão à do bibliotecário, que decide', async () => {
    const tem = async (q) => (await q.get('/api/admin/publicacoes').expect(200)).body.some((x) => x.colecao === 'visitas_biblioteca' && x.id === String(visita.id))
    assert.equal(await tem(comandante), true)
    assert.equal((await bib.get('/api/admin/publicacoes')).status, 403)
    await comandante.put('/api/admin/delegacoes').send({ biblioteca: 'bibliotecario' }).expect(200)
    assert.equal(await tem(comandante), false)
    assert.deepEqual((await bib.get('/api/admin/eu').expect(200)).body.delegacoes, ['biblioteca'])
    const l = (await bib.get('/api/admin/publicacoes').expect(200)).body
    assert.deepEqual(l.map((x) => [x.colecao, x.porDelegacao]), [['visitas_biblioteca', 'Biblioteca: obras no portal e visitas']])
    assert.equal((await bib.get('/api/admin/publicacoes/contagem').expect(200)).body.pendentes, 1)
    // quem não recebeu a delegação continua sem poder decidir
    assert.equal((await redator.post(`/api/admin/publicacoes/visitas_biblioteca/${visita.id}/decisao`).send({ decisao: 'aprovar' })).status, 403)
    await bib.post(`/api/admin/publicacoes/visitas_biblioteca/${visita.id}/decisao`).send({ decisao: 'aprovar', motivo: 'Bem-vindo.' }).expect(200)
    assert.equal((await amb.contentor.prisma.agendamentoBiblioteca.findUnique({ where: { id: visita.id } })).estado, 'confirmado')
    // a autoridade é só nesse tipo: o bibliotecário não decide outras coisas
    assert.equal((await bib.get('/api/admin/delegacoes')).status, 403)
    // o Comandante retira a delegação
    await comandante.put('/api/admin/delegacoes').send({}).expect(200)
    assert.deepEqual((await bib.get('/api/admin/eu').expect(200)).body.delegacoes, [])
  })
})
