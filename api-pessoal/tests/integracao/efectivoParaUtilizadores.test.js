import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { assinar } from '../../src/aplicacao/sincronizacao.js'

// o efectivo para os outros sistemas criarem os utilizadores: só a identificação e a impressão do NIP (ou do BI)
const CHAVE = 'chave-partilhada-com-o-portal-de-32-caracteres-ou-mais'

describe('O efectivo para os outros sistemas criarem utilizadores', () => {
  it('devolve o efectivo activo com a impressão do NIP, sem dados pessoais; sem assinatura recusa', async () => {
    const amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    try {
      const adm = amb.com(await amb.entrar())
      await adm.post('/api/pessoas').send(militar({ nome: 'Major Para Utilizador', nip: '123456789', telefone: '923000999' })).expect(201)
      await adm.post('/api/pessoas').send({ tipo: 'civil', vinculo: 'funcionario', nome: 'Ana Civil Para Utilizador', carreiraCivil: 'tecnico_medio', numeroAgente: '20231234' }).expect(201)
      const corpo = '{}'
      const data = String(Math.floor(Date.now() / 1000))
      const r = await amb.http().post('/api/integracao/efectivo').set('Content-Type', 'application/json').set('X-Esg-Data', data).set('X-Esg-Assinatura', assinar(CHAVE, data, corpo)).set('X-Esg-Sistema', 'biblioteca').send(corpo)
      assert.equal(r.status, 200, JSON.stringify(r.body))
      const e = r.body.efectivo.find((x) => x.nome === 'Major Para Utilizador')
      assert.equal(e.entraCom, 'NIP')
      assert.equal(e.impressao, crypto.createHmac('sha256', CHAVE).update('nip:123456789').digest('hex'))
      assert.equal(e.posto, 'Capitão')
      assert.equal(JSON.stringify(e).includes('923000999'), false)
      assert.equal(e.bi, undefined)
      // o civil entra com o n.º de agente (como no Pessoal); no lugar do posto, «Civil»
      const c = r.body.efectivo.find((x) => x.nome === 'Ana Civil Para Utilizador')
      assert.deepEqual([c.entraCom, c.identificador, c.posto, c.tipo], ['AGENTE', '20231234', 'Civil', 'civil'])
      assert.equal(c.impressao, crypto.createHmac('sha256', CHAVE).update('nip:20231234').digest('hex'))
      const falsa = await amb.http().post('/api/integracao/efectivo').set('Content-Type', 'application/json').set('X-Esg-Data', data).set('X-Esg-Assinatura', 'a'.repeat(64)).send(corpo)
      assert.equal(falsa.status, 401)
    } finally { await amb.fechar() }
  })
})
