import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'
import { diagnosticoGestao } from '../../scripts/diagnostico-ligacao.js'

// o diagnóstico do que a Gestão Escolar recebeu do Pessoal (sem mostrar a chave)
describe('Diagnóstico da Gestão Escolar (o que recebeu do Pessoal)', () => {
  let amb
  before(async () => { amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: 'y'.repeat(40) } }) })
  after(() => amb.fechar())

  it('conta os docentes do ano como o ecrã e diz se tem a chave', async () => {
    const t = (await diagnosticoGestao(amb.contentor, '2026/2027')).join('\n')
    assert.match(t, /definida \(40 caracteres\)/)
    assert.match(t, /DOCENTES DE 2026\/2027 \(como o ecrã os conta\): 0/)
    assert.doesNotMatch(t, /y{40}/)
  })
})
