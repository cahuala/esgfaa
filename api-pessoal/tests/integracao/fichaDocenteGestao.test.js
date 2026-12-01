import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { assinar } from '../../src/aplicacao/sincronizacao.js'

const CHAVE = 'chave-partilhada-com-o-portal-de-32-caracteres-ou-mais'

/*
  A Administração Escolar (Gestão Escolar) completa a ficha do docente — contactos, morada, BI, formação, IBAN — e
  grava aqui: só o Pessoal guarda os dados pessoais. Só docentes; só os campos da lista; quem alterou na auditoria.
*/
describe('A ficha do docente completada pela Gestão Escolar', () => {
  it('lê, grava só os campos permitidos e recusa quem não é docente', async () => {
    const amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    try {
      const adm = amb.com(await amb.entrar())
      const doc = (await adm.post('/api/pessoas').send(militar({ nome: 'Coronel Docente Da Ficha', vinculo: 'docente', tipoDocente: 'colaborador', unidadeOrigem: 'EMG FAA' })).expect(201)).body
      const func = (await adm.post('/api/pessoas').send(militar({ nome: 'Major Nao Docente' })).expect(201)).body
      const pedir = (caminho, obj) => {
        const corpo = JSON.stringify(obj)
        const data = String(Math.floor(Date.now() / 1000))
        return amb.http().post(`/api/integracao/${caminho}`).set('Content-Type', 'application/json').set('X-Esg-Data', data).set('X-Esg-Assinatura', assinar(CHAVE, data, corpo)).set('X-Esg-Sistema', 'escolar').send(corpo)
      }
      const f = (await pedir('ficha-docente', { ref: `pessoal-${doc.id}` }).expect(200)).body
      assert.equal(f.nome, 'Coronel Docente Da Ficha')
      assert.equal(f.daEscola, false)
      assert.equal(f.campos.iban, '')
      const g = (await pedir('ficha-docente/editar', { ref: `pessoal-${doc.id}`, quem: 'Chefe da Administração Escolar', dados: { iban: 'AO06004000001234567890123', telefone: '923111222', nome: 'Nome Que Nao Muda' } }).expect(200)).body
      assert.equal(g.campos.iban, 'AO06004000001234567890123')
      assert.equal(g.campos.telefone, '923111222')
      const p = await amb.contentor.bd.pessoa.findUnique({ where: { id: doc.id } })
      assert.equal(p.nome, 'Coronel Docente Da Ficha')
      const ficha = (await adm.get(`/api/pessoas/${doc.id}`).expect(200)).body
      assert.equal(ficha.iban, 'AO06004000001234567890123')
      await pedir('ficha-docente', { ref: `pessoal-${func.id}` }).expect(404)
    } finally { await amb.fechar() }
  })
})
