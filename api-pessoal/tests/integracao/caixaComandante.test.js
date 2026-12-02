import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { assinar } from '../../src/aplicacao/sincronizacao.js'

// a caixa do Comandante no Pessoal: o Sistema do Comandante vê aqui o efectivo, os despachos, as contas e a actividade
const CHAVE = 'chave-partilhada-com-o-portal-de-32-caracteres-ou-mais'

describe('A caixa do Comandante no Pessoal', () => {
  it('só para o Sistema do Comandante, assinado: o retrato do efectivo, os utilizadores (bloquear) e a actividade', async () => {
    const amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    try {
      const adm = amb.com(await amb.entrar())
      await adm.post('/api/pessoas').send(militar({ nome: 'Major Do Efectivo', nip: '123456780' })).expect(201)
      const pedir = (caminho, corpo = {}, sistema = 'comandante') => {
        const bruto = JSON.stringify(corpo)
        const data = String(Math.floor(Date.now() / 1000))
        return amb.http().post(`/api/integracao/comandante/${caminho}`).set('Content-Type', 'application/json').set('X-Esg-Data', data).set('X-Esg-Assinatura', assinar(CHAVE, data, bruto)).set('X-Esg-Sistema', sistema).send(bruto)
      }
      assert.equal((await pedir('resumo', {}, 'biblioteca')).status, 403, 'só o Sistema do Comandante')
      const r = await pedir('resumo')
      assert.equal(r.status, 200, JSON.stringify(r.body))
      assert.ok(r.body.pessoal.totais.total >= 1)
      assert.equal(JSON.stringify(r.body).includes('123456780'), false, 'sem dados pessoais')
      const p = await pedir('pendentes')
      assert.equal(p.status, 200)
      assert.ok(Array.isArray(p.body.itens))
      const us = (await pedir('utilizadores')).body
      assert.ok(us.papeis.some((x) => x.id === 'comandante'))
      const alvo = us.utilizadores.find((u) => u.papel !== 'comandante')
      assert.ok(alvo)
      assert.equal((await pedir('utilizadores/accao', { id: alvo.id, accao: 'bloquear' })).status, 200)
      assert.equal((await pedir('utilizadores')).body.utilizadores.find((u) => u.id === alvo.id).ativo, false)
      await pedir('utilizadores/accao', { id: alvo.id, accao: 'desbloquear' }).expect(200)
      const a = (await pedir('actividade', { limite: 10 })).body
      assert.ok(a.actividade.some((x) => x.acao === 'bloquear_utilizador_comandante'))
    } finally { await amb.fechar() }
  })
})
