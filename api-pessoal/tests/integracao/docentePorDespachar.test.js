import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

// a fila leva sempre todos: o docente à espera do despacho do Comandante também vai, assinalado «por despachar»
describe('O docente por despachar também vai para a Gestão Escolar', () => {
  let amb, adm
  const enviados = []
  before(async () => {
    const enviar = async (url, op) => { enviados.push(JSON.parse(op.body)); return new Response(JSON.stringify({ resultados: JSON.parse(op.body).pessoas.map((p) => ({ ref: p.ref, ok: true, contaId: 1 })) }), { status: 200, headers: { 'Content-Type': 'application/json' } }) }
    amb = await criarAmbiente({ env: { PORTAL_API_URL: 'http://gestao.teste', INTEGRACAO_CHAVE: 'x'.repeat(40) }, enviar })
    adm = amb.com(await amb.entrar())
  })
  after(() => amb.fechar())

  it('entra na fila e segue com docentePendente «sim»', async () => {
    const p = (await adm.post('/api/pessoas').send(militar({ nome: 'Coronel Docente Por Despachar', nip: 'NIPDESP1', vinculo: 'docente', tipoDocente: 'colaborador' })).expect(201)).body
    const bd = amb.contentor.bd
    assert.equal((await bd.pessoa.findUnique({ where: { id: p.id } })).docentePendente, true)
    assert.ok(await bd.sincronizacao.findUnique({ where: { pessoaId: p.id } }))
    await amb.contentor.servicos.sincronizacao.enviarPendentes()
    const x = enviados.flatMap((c) => c.pessoas ?? []).find((y) => y.ref === `pessoal-${p.id}`)
    assert.ok(x, JSON.stringify(enviados).slice(0, 300))
    assert.equal(x.ativo, true)
    assert.equal(x.dados.docentePendente, 'sim')
  })
})
