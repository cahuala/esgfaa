import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'
import { reporAdministrador } from '../../scripts/repor-administrador.js'

/*
  Quando ninguém consegue entrar no painel: no servidor, o administrador recebe uma palavra-passe nova (a conta
  reactiva-se e desbloqueia; muda-se na 1.ª entrada).
*/
describe('Repor a palavra-passe do administrador (no servidor)', () => {
  let amb
  before(async () => { amb = await criarAmbiente() })
  after(() => amb.fechar())

  it('sem e-mail lista os administradores; com o e-mail dá uma palavra-passe nova que entra', async () => {
    const { repositorios: { utilizadores } } = amb.contentor
    const admin = (await utilizadores.listar()).find((u) => u.papel === 'administrador')
    const lista = await reporAdministrador(amb.contentor)
    assert.ok(lista.linhas.some((l) => l.includes(admin.email)))
    admin.ativo = false
    admin.bloqueadoAte = new Date(Date.now() + 3600_000)
    await utilizadores.guardar(admin)
    const r = await reporAdministrador(amb.contentor, admin.email.toUpperCase())
    assert.ok(r.senha?.length >= 12)
    const depois = await utilizadores.porEmail(admin.email)
    assert.equal(depois.ativo, true)
    assert.equal(depois.bloqueadoAte, null)
    assert.equal(depois.deveMudarSenha, true)
    await amb.http().post('/api/admin/entrar').send({ email: admin.email, senha: r.senha }).expect((x) => assert.ok(x.status < 400, JSON.stringify(x.body)))
  })

  it('um e-mail que não é de administrador não muda nada', async () => {
    const r = await reporAdministrador(amb.contentor, 'ninguem@esgfaa.gov.ao')
    assert.equal(r.senha, undefined)
    assert.match(r.linhas[0], /Não há nenhuma conta de administrador/)
  })
})
