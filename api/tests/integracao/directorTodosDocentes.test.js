import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const assinar = (data, corpo) => crypto.createHmac('sha256', CHAVE).update(`${data}.${corpo}`).digest('hex')
const impressao = (t) => crypto.createHmac('sha256', CHAVE).update(t).digest('hex')

/*
  O Director de curso escolhe-se entre TODOS os docentes vindos do Pessoal (não só os que já têm conta no painel):
  quem ainda não tem conta recebe-a do Pessoal ao ser escolhido (papel Director de curso; entra com o NIP).
*/
describe('Director de curso: todos os docentes', () => {
  let amb, rae
  const efectivo = [{ ref: 'pessoal-951', nome: 'Coronel Docente Sem Conta', nip: '555666777', posto: 'Coronel', tipo: 'militar', unidade: '', cargo: '', email: '', entraCom: 'NIP', identificador: '555666777', impressao: impressao('nip:555666777') }]
  const fichasPessoal = { ligada: true, efectivo: async () => ({ efectivo }), porContas: async () => ({ dados: {}, ligada: true }), porPessoas: async () => ({ dados: {}, ligada: true }), completarContas: async () => ({ ligada: true }) }
  before(async () => {
    amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE }, externos: { fichasPessoal } })
    const adm = amb.com(await amb.entrar())
    await adm.post('/api/admin/colecoes/cursos').send({ nome: 'Curso de Estado-Maior' })
    rae = amb.com((await amb.criarUtilizador('secretaria')).token)
    const corpo = JSON.stringify({ pessoas: [{ ref: 'pessoal-951', tipo: 'docente', nome: 'Coronel Docente Sem Conta', email: 'docente.semconta@esgfaa.gov.ao', ativo: true, dados: { posto: 'Coronel', nip: '555666777' } }] })
    const data = String(Math.floor(Date.now() / 1000))
    await amb.http().post('/api/integracao/pessoal/contas').set('Content-Type', 'application/json').set('X-Pessoal-Data', data).set('X-Pessoal-Assinatura', assinar(data, corpo)).send(corpo).expect(200)
  })
  after(() => amb.fechar())

  it('o docente sem conta no painel aparece e, escolhido, fica Director (com a conta criada do Pessoal)', async () => {
    const c = (await rae.get('/api/admin/academico/directores-curso').expect(200)).body
    const x = c.candidatos.find((u) => u.nome === 'Coronel Docente Sem Conta')
    assert.ok(x)
    assert.equal(x.temConta, false)
    const r = (await rae.put('/api/admin/academico/cursos/curso-de-estado-maior/director').send({ docenteId: x.docenteId }).expect(200)).body
    assert.equal(r.directores['curso-de-estado-maior'].nome, 'Coronel Docente Sem Conta')
    assert.equal(r.candidatos.find((u) => u.docenteId === x.docenteId).temConta, true)
    // entra com o NIP; a palavra-passe inicial é o NIP
    const e = await amb.http().post('/api/admin/entrar').send({ email: '555666777', senha: '555666777' })
    assert.ok(e.status < 400, JSON.stringify(e.body))
  })
})
