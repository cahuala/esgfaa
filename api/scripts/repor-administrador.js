#!/usr/bin/env node
/*
  Quando ninguém consegue entrar no painel de um sistema (Biblioteca, Gestão Escolar, Gestão do Site, Cibersegurança):
    node --env-file=<sistema>.env scripts/repor-administrador.js [<e-mail>]
  - sem e-mail: lista as contas de administrador (activas ou não), para escolher;
  - com o e-mail de um administrador: dá-lhe uma palavra-passe nova (mostrada uma única vez; muda-se na 1.ª entrada),
    reactiva a conta e tira o bloqueio das tentativas falhadas; as sessões abertas dessa conta terminam.
  - se o sistema ainda não tem nenhuma conta: cria o administrador com o e-mail de ADMIN_EMAIL.
  Fica na auditoria. Corre-se no próprio servidor (é preciso o ficheiro de configuração com as chaves).
*/
import { pathToFileURL } from 'node:url'
import { gerarSenha } from '../src/aplicacao/arranque.js'
import { ADMINISTRADOR } from '../src/dominio/identidade/permissoes.js'
import { normalizarEmail } from '../src/dominio/identidade/email.js'
import { Utilizador } from '../src/dominio/identidade/utilizador.js'

export async function reporAdministrador(contentor, email = '') {
  const { repositorios: { utilizadores }, cifra, config } = contentor
  const linhas = []
  if ((await utilizadores.contar()) === 0) {
    const senha = gerarSenha()
    const u = Utilizador.novo({ nome: config.administrador.nome || 'Administrador', email: config.administrador.email, papel: ADMINISTRADOR, senhaCifrada: await cifra.cifrar(senha), deveMudarSenha: true })
    await utilizadores.criar(u)
    return { email: u.email, senha, criada: true, linhas }
  }
  const admins = (await utilizadores.listar()).filter((u) => u.papel === ADMINISTRADOR)
  if (!email) {
    linhas.push('Contas de administrador deste sistema:', ...admins.map((u) => `   ${u.email}${u.ativo ? '' : ' (desactivada)'}${u.bloqueadoAte && new Date(u.bloqueadoAte) > new Date() ? ' (bloqueada)' : ''}`))
    return { linhas }
  }
  const u = await utilizadores.porEmail(normalizarEmail(email))
  if (!u || u.papel !== ADMINISTRADOR) {
    linhas.push(`Não há nenhuma conta de administrador com o e-mail ${email}.`, 'Contas de administrador:', ...admins.map((x) => `   ${x.email}`))
    return { linhas }
  }
  const senha = gerarSenha()
  u.mudarSenha(await cifra.cifrar(senha))
  Object.assign(u, { deveMudarSenha: true, ativo: true, tentativasFalhadas: 0, bloqueadoAte: null, versaoToken: (u.versaoToken ?? 0) + 1 })
  await utilizadores.guardar(u)
  await contentor.servicos.auditoria?.registar?.({ actor: { id: null, nome: 'Servidor (repor administrador)' } }, { acao: 'repor_administrador', colecao: 'utilizadores', alvoId: u.id, alvoTitulo: u.nome }).catch(() => {})
  return { email: u.email, senha, linhas }
}

// corrido directamente (também no Windows, onde o caminho tem C:\ e barras ao contrário)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { criarConfig } = await import('../src/infraestrutura/config.js')
  const { criarContentor } = await import('../src/contentor.js')
  const contentor = criarContentor(criarConfig())
  try {
    const r = await reporAdministrador(contentor, process.argv[2] ?? '')
    for (const l of r.linhas) console.log(l)
    if (r.senha) {
      console.log('')
      console.log(r.criada ? 'Administrador criado (o sistema ainda não tinha contas):' : 'Palavra-passe nova do administrador:')
      console.log(`   E-mail:        ${r.email}`)
      console.log(`   Palavra-passe: ${r.senha}`)
      console.log('   (mostra-se só agora; muda-se na primeira entrada)')
    }
  } finally {
    await contentor.fechar()
  }
}
