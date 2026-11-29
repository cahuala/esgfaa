import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

// as províncias, os municípios e as comunas de Angola: vêm com o sistema (sem internet) e actualizam-se da API
describe('divisão administrativa de Angola', () => {
  it('sem internet: a lista do sistema (21 províncias, 326 municípios); a ficha guarda a província e a comuna da morada', async () => {
    const amb = await criarAmbiente()
    try {
      const adm = amb.com(await amb.entrar())
      const l = (await adm.get('/api/divisao-administrativa').expect(200)).body
      assert.equal(l.provincias.length, 21)
      assert.equal(l.provincias.reduce((s, p) => s + p.municipios.length, 0), 326)
      const luanda = l.provincias.find((p) => p.nome === 'Luanda')
      assert.ok(luanda.municipios.some((m) => m.nome === 'Ingombota'))
      // sem ligação à API: diz que continua a lista guardada
      amb.contentor.servicos.divisao.buscar = async () => { throw new Error('getaddrinfo ENOTFOUND') }
      const falha = await adm.post('/api/divisao-administrativa/actualizar')
      assert.equal(falha.status, 400)
      assert.match(falha.body.erro, /Continua a lista guardada/)
      const p = (await adm.post('/api/pessoas').send(militar({ nip: 'NIP0730', provincia: 'Huambo', naturalidade: 'Caála', provinciaMorada: 'Luanda', municipio: 'Ingombota', comuna: 'Ingombota' })).expect(201)).body
      const f = (await adm.get(`/api/pessoas/${p.id}`).expect(200)).body
      assert.deepEqual([f.provinciaMorada, f.municipio, f.comuna], ['Luanda', 'Ingombota', 'Ingombota'])
    } finally { await amb.fechar() }
  })

  it('com internet: guarda a versão nova da API; recusa uma resposta que não seja a de Angola', async () => {
    const amb = await criarAmbiente()
    try {
      const adm = amb.com(await amb.entrar())
      const provincias = Array.from({ length: 21 }, (_, i) => ({ name: `Província ${i + 1}`, capital: { name: `Capital ${i + 1}` }, municipalities: [{ name: `Município ${i + 1}`, communes: [{ name: `Comuna ${i + 1}` }] }] }))
      amb.contentor.servicos.divisao.buscar = async () => new Response(JSON.stringify({ success: true, data: provincias }), { status: 200, headers: { 'content-type': 'application/json' } })
      assert.equal((await adm.post('/api/divisao-administrativa/actualizar').expect(200)).body.provincias.length, 21)
      assert.equal((await adm.get('/api/divisao-administrativa').expect(200)).body.provincias[0].municipios[0].comunas[0], 'Comuna 1')
      amb.contentor.servicos.divisao.buscar = async () => new Response(JSON.stringify({ data: [] }), { status: 200 })
      assert.equal((await adm.post('/api/divisao-administrativa/actualizar')).status, 400)
    } finally { await amb.fechar() }
  })
})
