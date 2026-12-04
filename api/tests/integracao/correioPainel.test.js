import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

// o ecrã do correio: diz se está configurado; sem SMTP o e-mail de experiência explica o que fazer
describe('o correio do sistema no painel', () => {
  let amb, adm
  before(async () => {
    amb = await criarAmbiente()
    adm = amb.com((await amb.criarUtilizador('administrador')).token)
  })
  after(() => amb.fechar())

  it('sem SMTP: não configurado e a experiência diz como configurar; só quem gere a segurança', async () => {
    assert.equal((await adm.get('/api/admin/correio').expect(200)).body.configurado, false)
    assert.match((await adm.post('/api/admin/correio/experimentar').send({ para: 'eu@teste.ao' })).body.erro, /CONFIGURAR-CORREIO/)
    assert.equal((await adm.post('/api/admin/correio/experimentar').send({ para: 'nao-e-email' })).status, 400)
    const red = amb.com((await amb.criarUtilizador('redator')).token)
    assert.equal((await red.get('/api/admin/correio')).status, 403)
  })
})
