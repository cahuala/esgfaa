import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const impressao = (t) => crypto.createHmac('sha256', CHAVE).update(t).digest('hex')

/*
  A conta do Comandante vinda do Pessoal (Site, Biblioteca, Cibersegurança): entra com o NIP, a palavra-passe inicial
  é o NIP e muda-se na primeira entrada; quem deixa o cargo deixa de ser Comandante. O Administrador pode tudo.
*/
describe('Comandante com o NIP em todos os sistemas; o Administrador pode o que ele pode', () => {
  let amb
  let efectivo = [{ ref: 'pessoal-31', nome: 'General Comandante Da Escola', nip: '987654321', posto: 'General', tipo: 'militar', email: '', unidade: 'Comando', cargo: 'Comandante da Escola Superior de Guerra', comandante: true, entraCom: 'NIP', impressao: impressao('nip:987654321') }]
  const fichasPessoal = { ligada: true, efectivo: async () => ({ efectivo }), porContas: async () => ({ dados: {}, ligada: true }), porPessoas: async () => ({ dados: {}, ligada: true }), completarContas: async () => ({ ligada: true }) }
  before(async () => { amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE }, externos: { fichasPessoal } }) })
  after(() => amb.fechar())

  it('cria a conta: entra com o NIP e a palavra-passe NIP, e tem de a mudar', async () => {
    const r = await amb.contentor.servicos.utilizadores.garantirComandante()
    assert.equal(r.estado, 'criada')
    const e = await amb.http().post('/api/admin/entrar').send({ email: '987654321', senha: '987654321' })
    assert.ok(e.status < 400, JSON.stringify(e.body))
    const u = await amb.contentor.prisma.utilizador.findFirst({ where: { nome: 'General Comandante Da Escola' } })
    assert.deepEqual([u.papel, u.deveMudarSenha], ['comandante', true])
    assert.equal((await amb.contentor.servicos.utilizadores.garantirComandante()).estado, 'existe')
  })

  it('o novo Comandante fica com a conta; o anterior deixa de entrar como Comandante', async () => {
    efectivo = [{ ...efectivo[0], ref: 'pessoal-32', nome: 'General Novo Comandante', nip: '111222333', impressao: impressao('nip:111222333') }]
    await amb.contentor.servicos.utilizadores.garantirComandante()
    const antigo = await amb.contentor.prisma.utilizador.findFirst({ where: { nome: 'General Comandante Da Escola' } })
    assert.equal(antigo.ativo, false)
    assert.ok(await amb.contentor.prisma.utilizador.findFirst({ where: { nome: 'General Novo Comandante', papel: 'comandante', ativo: true } }))
  })

  it('o Administrador tem as permissões do Comandante (aprovar, homologar)', async () => {
    const adm = amb.com(await amb.entrar())
    const eu = (await adm.get('/api/admin/eu').expect(200)).body
    for (const p of ['academico.homologar', 'utilizadores.aprovar', 'publicacoes.aprovar']) assert.ok(eu.permissoes.includes(p), p)
  })
})
