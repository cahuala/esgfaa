import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { diagnosticoLigacao } from '../../scripts/diagnostico-ligacao.js'

// o diagnóstico da ligação à Gestão Escolar: o docente à espera do despacho, a fila e o envio de teste
describe('Diagnóstico da ligação do Pessoal à Gestão Escolar', () => {
  let amb
  before(async () => { amb = await criarAmbiente({ env: { PORTAL_API_URL: 'http://127.0.0.1:9', INTEGRACAO_CHAVE: 'x'.repeat(40) } }) })
  after(() => amb.fechar())

  it('mostra o docente do ano à espera do despacho e que a Gestão não responde', async () => {
    const adm = amb.com(await amb.entrar())
    const p = (await adm.post('/api/pessoas').send(militar({ nome: 'Coronel Docente Diag', nip: 'NIPDIAG1', vinculo: 'docente', tipoDocente: 'colaborador' })).expect(201)).body
    await adm.post(`/api/pessoas/${p.id}/anos-academicos`).send({ anoLetivo: '2026/2027', papel: 'docente' }).expect(201)
    const t = (await diagnosticoLigacao(amb.contentor)).join('\n')
    assert.match(t, /DOCENTES DE 2026\/2027 NO PESSOAL: 1/)
    assert.match(t, /à espera do despacho do Comandante 1/)
    assert.match(t, /sem resposta/)
    assert.doesNotMatch(t, /x{40}/)
  })
})
