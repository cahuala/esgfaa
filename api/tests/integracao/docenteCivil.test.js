import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const assinar = (data, corpo) => crypto.createHmac('sha256', CHAVE).update(`${data}.${corpo}`).digest('hex')

/*
  O docente civil vindo do Pessoal: «Civil» no lugar do posto (em todas as listas e documentos) e o n.º de agente no
  lugar do NIP; o cargo na Escola e a função do colaborador chegam com a identificação.
*/
describe('Docente civil vindo do Pessoal', () => {
  let amb, adm
  before(async () => {
    amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    adm = amb.com(await amb.entrar())
    const pessoas = [
      { ref: 'pessoal-801', tipo: 'docente', nome: 'Maria Civil Docente', email: 'maria.civil@esgfaa.gov.ao', ativo: true, dados: { origem: 'civil', numeroAgente: 'AG-4512', cargo: 'Chefe do Departamento de Ciências Sociais' } },
      { ref: 'pessoal-802', tipo: 'docente', nome: 'Joao Militar Docente', email: 'joao.militar@esgfaa.gov.ao', ativo: true, dados: { origem: 'faa', posto: 'Coronel', nip: 'NIP802', funcao: 'Chefe de Estado-Maior' } },
    ]
    const corpo = JSON.stringify({ pessoas })
    const data = String(Math.floor(Date.now() / 1000))
    await amb.http().post('/api/integracao/pessoal/contas').set('Content-Type', 'application/json').set('X-Pessoal-Data', data).set('X-Pessoal-Assinatura', assinar(data, corpo)).send(corpo).expect(200)
  })
  after(() => amb.fechar())

  it('o civil fica com «Civil» no posto e o n.º de agente no NIP; o militar com o posto e o NIP', async () => {
    const l = (await adm.get('/api/admin/academico/contas?tipo=docente').expect(200)).body
    const civil = l.find((c) => c.nome === 'Maria Civil Docente')
    assert.equal(civil.dados.posto, 'Civil')
    assert.equal(civil.dados.nip, 'AG-4512')
    assert.equal(civil.dados.cargo, 'Chefe do Departamento de Ciências Sociais')
    const mil = l.find((c) => c.nome === 'Joao Militar Docente')
    assert.deepEqual([mil.dados.posto, mil.dados.nip, mil.dados.funcao], ['Coronel', 'NIP802', 'Chefe de Estado-Maior'])
    // os militares primeiro, o civil no fim
    assert.ok(l.indexOf(mil) < l.indexOf(civil))
  })
})
