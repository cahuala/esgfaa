import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, noticia } from '../apoio/ambiente.js'

// a pesquisa do cabeçalho do painel: cada área só entra se a conta a puder ver
describe('pesquisa em todo o sistema (/api/admin/procurar)', () => {
  let amb
  before(async () => { amb = await criarAmbiente() })
  after(() => amb.fechar())

  it('o administrador encontra contas e notícias; perdoa acentos e uma letra errada', async () => {
    const admin = amb.com((await amb.criarUtilizador('administrador')).token)
    const criada = await admin.post('/api/admin/colecoes/noticias').send(noticia({ titulo: 'Cerimónia de encerramento do curso' }))
    assert.equal(criada.status, 201)
    const r = await admin.get('/api/admin/procurar').query({ q: 'cerimonia encerrameto' })
    assert.equal(r.status, 200)
    assert.ok(r.body.conteudos.some((c) => c.colecao === 'noticias' && c.titulo.startsWith('Cerimónia')))
    await amb.criarUtilizador('moderador')
    const contas = await admin.get('/api/admin/procurar').query({ q: 'utilizador moderador' })
    assert.ok(contas.body.contas.some((u) => u.nome === 'Utilizador moderador'))
  })

  it('o Redactor só vê o que pode: sem contas, pessoas, obras nem leitores', async () => {
    await amb.criarUtilizador('bibliotecario')
    const redator = amb.com((await amb.criarUtilizador('redator')).token)
    const r = await redator.get('/api/admin/procurar').query({ q: 'utilizador' })
    assert.equal(r.status, 200)
    for (const k of ['contas', 'pessoas', 'turmas', 'cadeiras', 'obras', 'leitores']) assert.deepEqual(r.body[k], [], k)
  })

  it('sem termos (menos de 2 letras) não procura', async () => {
    const admin = amb.com((await amb.criarUtilizador('administrador')).token)
    const r = await admin.get('/api/admin/procurar').query({ q: 'a' })
    assert.deepEqual(r.body.conteudos, [])
  })
})
