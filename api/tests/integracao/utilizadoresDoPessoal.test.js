import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const impressao = (t) => crypto.createHmac('sha256', CHAVE).update(t).digest('hex')

/*
  Os utilizadores criam-se como no Sistema de Pessoal: escolhe-se a pessoa do efectivo (vem do Pessoal) e o papel;
  o militar entra com o NIP e a palavra-passe inicial é o NIP; o civil entra com o BI.
*/
describe('Utilizadores a partir do efectivo do Sistema de Pessoal', () => {
  let amb, adm
  const efectivo = [
    { ref: 'pessoal-11', nome: 'Major Bibliotecario Efectivo', nip: '123456789', posto: 'Major', tipo: 'militar', unidade: 'Biblioteca', cargo: 'Chefe da Biblioteca', email: '', entraCom: 'NIP', impressao: impressao('nip:123456789') },
    { ref: 'pessoal-12', nome: 'Civil Tecnica Biblioteca', nip: 'A0099', posto: '', tipo: 'civil', unidade: 'Biblioteca', cargo: '', email: '', entraCom: 'BI', impressao: impressao('bi:001234567LA041') },
    { ref: 'pessoal-14', nome: 'Civil Com Numero De Agente', nip: '20231234', numeroAgente: '20231234', posto: 'Civil', tipo: 'civil', unidade: 'Secretaria', cargo: '', email: '', entraCom: 'AGENTE', identificador: '20231234', impressao: impressao('nip:20231234') },
    { ref: 'pessoal-13', nome: 'Sem Identificacao Valida', nip: '', posto: '', tipo: 'civil', unidade: '', cargo: '', email: '', entraCom: '', impressao: '' },
  ]
  const fichasPessoal = { ligada: true, efectivo: async () => ({ efectivo }), porContas: async () => ({ dados: {}, ligada: true }), porPessoas: async () => ({ dados: {}, ligada: true }), completarContas: async () => ({ ligada: true }) }
  before(async () => {
    amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE }, externos: { fichasPessoal } })
    adm = amb.com(await amb.entrar())
  })
  after(() => amb.fechar())

  it('a lista do efectivo vem sem a impressão; quem não tem NIP/BI não pode entrar', async () => {
    const l = (await adm.get('/api/admin/utilizadores/efectivo').expect(200)).body
    assert.equal(l.length, 4)
    assert.equal(l[0].impressao, undefined)
    assert.equal(l.find((x) => x.ref === 'pessoal-13').podeEntrar, false)
  })

  it('o militar entra com o NIP e a palavra-passe inicial é o NIP; não se cria duas vezes', async () => {
    const r = (await adm.post('/api/admin/utilizadores/do-pessoal').send({ ref: 'pessoal-11', papel: 'administrador' }).expect(201)).body
    assert.deepEqual([r.entraCom, r.identificador, r.senha], ['NIP', '123456789', '123456789'])
    const entrar = await amb.http().post('/api/admin/entrar').send({ email: '123456789', senha: '123456789' })
    assert.ok(entrar.status < 400, JSON.stringify(entrar.body))
    await adm.post('/api/admin/utilizadores/do-pessoal').send({ ref: 'pessoal-11', papel: 'administrador' }).expect(409)
    assert.ok((await adm.get('/api/admin/utilizadores/efectivo').expect(200)).body.find((x) => x.ref === 'pessoal-11').conta)
  })

  it('o civil entra com o BI e uma palavra-passe gerada', async () => {
    const r = (await adm.post('/api/admin/utilizadores/do-pessoal').send({ ref: 'pessoal-12', papel: 'administrador' }).expect(201)).body
    assert.equal(r.entraCom, 'BI')
    assert.ok(r.senha.length >= 12)
    const entrar = await amb.http().post('/api/admin/entrar').send({ email: '001234567LA041', senha: r.senha })
    assert.ok(entrar.status < 400, JSON.stringify(entrar.body))
  })

  it('as contas criadas do efectivo não se desactivam quando chegam as contas do ensino', async () => {
    await amb.contentor.servicos.utilizadores.receberContasDoEnsino({ actor: { id: null, nome: 'teste' } }, [])
    const u = await amb.contentor.prisma.utilizador.findFirst({ where: { nome: 'Major Bibliotecario Efectivo' } })
    assert.equal(u.ativo, true)
  })

  it('o civil entra com o n.º de agente e a palavra-passe inicial é esse número (como no Pessoal)', async () => {
    const r = (await adm.post('/api/admin/utilizadores/do-pessoal').send({ ref: 'pessoal-14', papel: 'administrador' }).expect(201)).body
    assert.deepEqual([r.entraCom, r.identificador, r.senha], ['AGENTE', '20231234', '20231234'])
    const entrar = await amb.http().post('/api/admin/entrar').send({ email: '20231234', senha: '20231234' })
    assert.ok(entrar.status < 400, JSON.stringify(entrar.body))
  })
})
