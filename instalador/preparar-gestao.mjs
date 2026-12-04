#!/usr/bin/env node
/*
  Prepara o pendrive de instalação dos SISTEMAS INTERNOS da Escola (Windows, sem internet), num só pacote (ESG-GESTAO):
    INSTALAR-GESTAO-ESCOLAR-WINDOWS.bat  — Sistema de Gestão Escolar (Administração Escolar, Direcção de Ensino e
                                           departamentos, Comando, Biblioteca, registo dos estudantes e docentes);
    INSTALAR-GESTAO-DO-SITE-WINDOWS.bat  — Sistema de Gestão do Site (notícias, páginas, cursos, eventos, comentários);
    INSTALAR-BIBLIOTECA-WINDOWS.bat      — Sistema de Biblioteca (catálogo, exemplares, empréstimos; os livros leem-se no portal).
    INSTALAR-SISTEMA-DO-COMANDANTE-WINDOWS.bat — Sistema do Comandante (num só lugar, o que espera pela decisão dele em cada sistema).
    INSTALAR-CIBERSEGURANCA-WINDOWS.bat  — Sistema de Cibersegurança (vigia todos os sistemas, a comunicação e as actualizações).
    ENTRAR-NO-SISTEMA-WINDOWS.bat        — o endereço certo do painel de cada sistema e, se preciso, uma palavra-passe nova
                                           para o administrador (quando ninguém consegue entrar).
  Cada um troca os dados com o servidor online (o site público e o Portal dos estudantes e docentes, noutro servidor).

    node instalador/preparar-gestao.mjs [--destino <pasta ou pendrive>] [--ligacao-online <ligacao-online.txt>]

  1. Usa os mesmos componentes do pendrive do Pessoal (Node.js, PostgreSQL, Caddy, WinSW, Visual C++), em cache.
  2. Constrói as páginas com a API no mesmo endereço (o domínio escolhe-se na instalação): o painel em /painel/ e o
     site em pré-visualização (o Portal dos estudantes não vai: é do servidor online; o Pessoal tem o seu pendrive).
  3. Junta a API com as dependências de produção para Windows x64 (o sharp das imagens é nativo) e os
     conteúdos iniciais do site (src/data e src/assets), que entram na Gestão do Site no primeiro arranque.
  4. Escreve o MANIFESTO (o instalador confere cada ficheiro).
  Com --ligacao-online, leva o endereço do servidor online e as chaves partilhadas (o ficheiro que a primeira
  instalação escreve em config\ligacao-online.txt): não o envie por e-mail.
  Por omissão a pasta fica em instalador/pendrive/ESG-GESTAO (fora do git): copie-a para a raiz do pendrive.
*/
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { COMPONENTES } from './componentes.mjs'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const RAIZ = path.resolve(AQUI, '..')
const CACHE = path.join(AQUI, '.cache')
const arg = (n, padrao) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : padrao }
const DESTINO = path.resolve(arg('--destino', path.join(AQUI, 'pendrive')), 'ESG-GESTAO')
const passo = (t) => console.log(`\n» ${t}`)
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const correr = (cmd, args, opcoes = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opcoes })

// os componentes do Windows já descarregados (e conferidos) pelo preparar-pendrive.mjs
function componentes(pasta) {
  const falta = []
  for (const c of COMPONENTES.filter((x) => x.sistema === 'windows' || x.id === 'winsw')) {
    const f = path.join(CACHE, c.nomeFicheiro ?? path.basename(new URL(c.url).pathname))
    if (!fs.existsSync(f)) { falta.push(c.nome); continue }
    fs.copyFileSync(f, path.join(pasta, `${c.id}${f.endsWith('.exe') ? '.exe' : '.zip'}`))
    console.log(`  ✓ ${c.nome}`)
  }
  if (falta.length) throw new Error(`Faltam componentes em instalador/.cache (${falta.join(', ')}): corra primeiro  node instalador/preparar-pendrive.mjs --so-descarregar`)
}

// as páginas: site (raiz), portal (/portal/) e painel (/painel/); a API no mesmo endereço
function paginas(app) {
  passo('A construir as páginas (site, Portal Académico e painel)…')
  correr('npm', ['run', 'build'], { cwd: RAIZ, env: { ...process.env, VITE_API_URL: 'mesma-origem', VITE_AMBIENTE: '', VITE_PESSOAL_API: '' } })
  const dist = path.join(RAIZ, 'dist')
  fs.cpSync(dist, app, { recursive: true })
  // o sistema de pessoal e o Portal dos estudantes não vão para estes servidores
  fs.rmSync(path.join(app, 'pessoal'), { recursive: true, force: true })
  fs.rmSync(path.join(app, 'portal'), { recursive: true, force: true })
  fs.renameSync(path.join(app, 'admin'), path.join(app, 'painel'))
}

// a API (com as migrações e os conteúdos iniciais do site) e as dependências para Windows x64
function api(sis) {
  passo('A juntar a API e as dependências de produção (Windows x64)…')
  const origem = path.join(RAIZ, 'api')
  const destino = path.join(sis, 'api')
  fs.mkdirSync(destino, { recursive: true })
  for (const f of ['package.json', 'package-lock.json', 'prisma.config.js']) fs.copyFileSync(path.join(origem, f), path.join(destino, f))
  fs.cpSync(path.join(origem, 'src'), path.join(destino, 'src'), { recursive: true })
  fs.cpSync(path.join(origem, 'prisma'), path.join(destino, 'prisma'), { recursive: true })
  fs.mkdirSync(path.join(destino, 'scripts'), { recursive: true })
  // só o que corre na Escola: migrações, conteúdos iniciais do site, troca de chave; nada de demonstração
  for (const f of ['migrar.js', 'semear.js', 'carregador-dados.js', 'nomes.js', 'trocar-chave.js', 'carregar-inicial.js', 'carregar-biblioteca.js', 'repor-administrador.js', 'diagnostico-ligacao.js']) fs.copyFileSync(path.join(origem, 'scripts', f), path.join(destino, 'scripts', f))
  // os conteúdos actuais do site (entram na base no 1.º arranque) e o package.json da raiz (módulos ES)
  fs.copyFileSync(path.join(RAIZ, 'package.json'), path.join(sis, 'package.json'))
  fs.mkdirSync(path.join(sis, 'src'), { recursive: true })
  fs.cpSync(path.join(RAIZ, 'src', 'data'), path.join(sis, 'src', 'data'), { recursive: true })
  fs.cpSync(path.join(RAIZ, 'src', 'assets'), path.join(sis, 'src', 'assets'), { recursive: true })
  fs.mkdirSync(path.join(sis, 'scripts'), { recursive: true })
  fs.copyFileSync(path.join(RAIZ, 'scripts', 'copias.mjs'), path.join(sis, 'scripts', 'copias.mjs'))
  // --os/--cpu: os binários nativos (sharp, canvas) do Windows, mesmo a preparar noutro sistema
  correr('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--os=win32', '--cpu=x64'], { cwd: destino })
  if (!fs.existsSync(path.join(destino, 'node_modules', '@img', 'sharp-win32-x64'))) throw new Error('Não ficou o sharp para Windows x64 (@img/sharp-win32-x64): actualize o npm (10+) e repita.')
  // o cliente do Prisma é JavaScript + WebAssembly; a linha de comandos e os motores desta máquina não vão
  for (const d of ['prisma', '@prisma/engines', '@prisma/studio-core', '@prisma/fetch-engine', '@prisma/get-platform', '@prisma/dev', '@electric-sql']) fs.rmSync(path.join(destino, 'node_modules', d), { recursive: true, force: true })
  fs.rmSync(path.join(destino, 'node_modules', '.bin'), { recursive: true, force: true })
  // os binários nativos de outros sistemas não fazem falta
  for (const base of ['@img', '@napi-rs']) {
    const p = path.join(destino, 'node_modules', base)
    if (!fs.existsSync(p)) continue
    for (const d of fs.readdirSync(p)) if (/(darwin|linux|freebsd|android)/.test(d)) fs.rmSync(path.join(p, d), { recursive: true, force: true })
  }
}

function manifesto(raiz) {
  const linhas = []
  const andar = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name)
      if (f.isDirectory()) { if (f.name !== 'registos') andar(p) } else if (f.name !== 'MANIFESTO.txt') linhas.push(`${sha(p)}  ${path.relative(raiz, p).split(path.sep).join('/')}`)
    }
  }
  andar(raiz)
  fs.writeFileSync(path.join(raiz, 'MANIFESTO.txt'), `${linhas.sort((a, b) => a.slice(66).localeCompare(b.slice(66))).join('\n')}\n`)
}

async function main() {
  fs.rmSync(DESTINO, { recursive: true, force: true })
  const comp = path.join(DESTINO, 'componentes')
  const sis = path.join(DESTINO, 'sistema')
  for (const d of [comp, sis, path.join(DESTINO, 'registos')]) fs.mkdirSync(d, { recursive: true })
  passo('Os componentes (Node.js, PostgreSQL, Caddy, WinSW)…')
  componentes(comp)
  paginas(path.join(sis, 'app'))
  api(sis)

  passo('A copiar o instalador…')
  fs.mkdirSync(path.join(DESTINO, 'windows'), { recursive: true })
  for (const f of ['instalar-gestao.ps1', 'diagnostico-gestao.ps1', 'entrar-no-sistema.ps1', 'religar-sem-ciberseguranca.ps1', 'diagnostico-ligacoes.ps1', 'configurar-correio.ps1']) fs.copyFileSync(path.join(AQUI, 'windows', f), path.join(DESTINO, 'windows', f))
  // o diagnóstico do lado do Pessoal (copia-se para o Pessoal deste servidor ao correr DIAGNOSTICAR-LIGACOES)
  fs.copyFileSync(path.join(RAIZ, 'api-pessoal', 'scripts', 'diagnostico-ligacao.js'), path.join(DESTINO, 'windows', 'diagnostico-ligacao-pessoal.js'))
  for (const f of ['INSTALAR-GESTAO-ESCOLAR-WINDOWS.bat', 'INSTALAR-GESTAO-DO-SITE-WINDOWS.bat', 'INSTALAR-BIBLIOTECA-WINDOWS.bat', 'INSTALAR-CIBERSEGURANCA-WINDOWS.bat', 'INSTALAR-SISTEMA-DO-COMANDANTE-WINDOWS.bat', 'DIAGNOSTICAR-E-LIMPAR-GESTAO-ESCOLAR.bat', 'ACTUALIZAR-GESTAO-ESCOLAR-WINDOWS.bat', 'ENTRAR-NO-SISTEMA-WINDOWS.bat', 'RELIGAR-SISTEMAS-SEM-CIBERSEGURANCA-WINDOWS.bat', 'DIAGNOSTICAR-LIGACOES-WINDOWS.bat', 'CONFIGURAR-CORREIO-WINDOWS.bat']) fs.copyFileSync(path.join(AQUI, f), path.join(DESTINO, f))
  fs.copyFileSync(path.join(AQUI, 'LEIA-ME-GESTAO.txt'), path.join(DESTINO, 'LEIA-ME.txt'))
  fs.copyFileSync(path.join(AQUI, 'LEIA-PRIMEIRO-ORDEM.txt'), path.join(DESTINO, 'LEIA-PRIMEIRO-ORDEM.txt'))
  // a ligação ao servidor online (endereço e chaves partilhadas), se se deu
  if (process.argv.includes('--ligacao-online')) {
    const origem = path.resolve(arg('--ligacao-online', ''))
    const texto = fs.existsSync(origem) ? fs.readFileSync(origem, 'utf8') : ''
    if (!/^REPLICACAO_CHAVE=.{32,}$/m.test(texto) || !/^DADOS_CHAVE=.{32,}$/m.test(texto)) throw new Error(`--ligacao-online: ${origem} não tem REPLICACAO_CHAVE e DADOS_CHAVE.`)
    fs.copyFileSync(origem, path.join(DESTINO, 'ligacao-online.txt'))
    console.log('  ✓ ligação ao servidor online incluída (ligacao-online.txt)')
  }
  fs.writeFileSync(path.join(DESTINO, 'VERSAO.txt'), `${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: RAIZ }).toString().trim()} · ${new Date().toISOString().slice(0, 10)}\n`)

  passo('A escrever o manifesto (resumo de cada ficheiro)…')
  manifesto(DESTINO)
  const tam = execFileSync('du', ['-sh', DESTINO]).toString().split('\t')[0]
  console.log(`\nPacote dos sistemas internos pronto em ${DESTINO} (${tam}). Copie a pasta ESG-GESTAO para a raiz do pendrive.`)
}

main().catch((e) => { console.error(`\nERRO: ${e.message}`); process.exit(1) })
