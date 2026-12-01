import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const assinar = (data, corpo) => crypto.createHmac('sha256', CHAVE).update(`${data}.${corpo}`).digest('hex')

/*
  A Administração Escolar completa a ficha do docente (IBAN, contactos…): lê-a e grava-a no Sistema de Pessoal (aqui
  simulado); nada fica na Gestão Escolar. Também a de quem já saiu (anos anteriores).
*/
describe('A ficha do docente completada pela Administração Escolar', () => {
  let amb, adm, conta
  const gravados = []
  const ficha = { ref: 'pessoal-901', nome: 'Docente Da Ficha', campos: { iban: '', telefone: '' }, opcoes: {} }
  const fichasPessoal = {
    ligada: true, efectivo: async () => ({ efectivo: [] }), porContas: async () => ({ dados: {}, ligada: true }), porPessoas: async () => ({ dados: {}, ligada: true }), completarContas: async () => ({ ligada: true }),
    fichaDocente: async (ref) => ({ ...ficha, ref }),
    editarDocente: async (ref, dados, quem) => { gravados.push({ ref, dados, quem }); return { ...ficha, campos: { ...ficha.campos, ...dados } } },
  }
  before(async () => {
    amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE }, externos: { fichasPessoal } })
    adm = amb.com(await amb.entrar())
    const corpo = JSON.stringify({ pessoas: [{ ref: 'pessoal-901', tipo: 'docente', nome: 'Docente Da Ficha', email: 'docente.ficha@esgfaa.gov.ao', ativo: false, dados: { origem: 'civil', numeroAgente: '1234567' } }] })
    const data = String(Math.floor(Date.now() / 1000))
    await amb.http().post('/api/integracao/pessoal/contas').set('Content-Type', 'application/json').set('X-Pessoal-Data', data).set('X-Pessoal-Assinatura', assinar(data, corpo)).send(corpo).expect(200)
    conta = (await adm.get('/api/admin/academico/contas?tipo=docente').expect(200)).body.find((c) => c.nome === 'Docente Da Ficha')
  })
  after(() => amb.fechar())

  it('lê a ficha no Pessoal e grava lá o que se completou (com quem alterou); nada fica aqui', async () => {
    assert.equal((await adm.get(`/api/admin/academico/contas/${conta.id}/ficha-docente`).expect(200)).body.ref, 'pessoal-901')
    const r = (await adm.put(`/api/admin/academico/contas/${conta.id}/ficha-docente`).send({ iban: 'AO06004000001234567890123', telefone: '923111222' }).expect(200)).body
    assert.equal(r.campos.iban, 'AO06004000001234567890123')
    assert.equal(gravados[0].ref, 'pessoal-901')
    assert.ok(gravados[0].quem)
    const aqui = await amb.contentor.prisma.contaPortal.findUnique({ where: { id: conta.id } })
    assert.equal(JSON.stringify(aqui).includes('AO0600400000'), false)
  })

  it('quem só consulta não grava', async () => {
    const leitor = amb.com((await amb.criarUtilizador('director_ensino')).token)
    await leitor.get(`/api/admin/academico/contas/${conta.id}/ficha-docente`).expect(200)
    await leitor.put(`/api/admin/academico/contas/${conta.id}/ficha-docente`).send({ iban: 'X' }).expect(403)
  })
})
