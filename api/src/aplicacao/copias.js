import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { Conflito, ErroValidacao, NaoEncontrado } from '../dominio/comum/erros.js'

/*
  Cópias de segurança da Gestão (Administração do sistema › Cópias de segurança), como no Sistema de Pessoal: além da
  cópia automática de todos os dias (o serviço «…-Copias»), faz-se uma quando se quiser, descarrega-se o ficheiro
  cifrado (.esgc) para guardar fora do servidor, carrega-se uma cópia trazida de fora e restaura-se uma cópia. Antes
  de restaurar, o programa guarda o estado actual («antes-do-restauro»); a base repõe-se numa só transacção (se
  falhar, fica como estava) e os ficheiros copiam-se por cima (nada se apaga). É o programa das cópias diárias
  (scripts/copias.mjs, sistema «portal»), cifrado com a COPIAS_CHAVE — sem ela as cópias não abrem.
*/
const NOME = /^[\w.-]+\.esgc$/

export class ServicoCopias {
  constructor({ raiz, auditoria, env = process.env, script }) {
    // instalado (Windows): <pasta>\sistema\api e <pasta>\sistema\scripts\copias.mjs; no repositório: scripts/ na raiz
    this.script = script ?? [path.join(raiz, '..', 'scripts', 'copias.mjs')].find((f) => fs.existsSync(f))
    this.pasta = path.resolve(env.COPIAS_DIR || path.join(raiz, '..', 'copias'))
    // o PostgreSQL da instalação (pg_dump, pg_restore): <pasta>\postgresql\bin
    this.pgBin = [path.join(raiz, '..', '..', 'postgresql', 'bin')].find((p) => fs.existsSync(p)) ?? ''
    Object.assign(this, { auditoria, env, aCorrer: null })
  }

  async listar(ctx) {
    ctx.actor.exigir('seguranca.gerir')
    const copias = fs.existsSync(this.pasta)
      ? fs.readdirSync(this.pasta).filter((f) => NOME.test(f)).map((f) => { const s = fs.statSync(path.join(this.pasta, f)); return { nome: f, tamanho: s.size, quando: s.mtime.toISOString() } }).sort((a, b) => b.quando.localeCompare(a.quando))
      : []
    let ultimaAutomatica = null
    try { ultimaAutomatica = JSON.parse(fs.readFileSync(path.join(this.pasta, 'estado.json'), 'utf8')) } catch { /* ainda sem cópia automática */ }
    return { pasta: this.pasta, disponivel: Boolean(this.script && this.env.COPIAS_CHAVE), aCorrer: Boolean(this.aCorrer), ultimaAutomatica, ultimoEnsaio: this.estadoEnsaio(), copias }
  }

  // o último ensaio de restauro (uma cópia reposta numa base à parte): { ok, quando, ficheiro, resumo, erro } ou null
  estadoEnsaio() {
    try { return JSON.parse(fs.readFileSync(path.join(this.pasta, 'teste.json'), 'utf8')) } catch { return null }
  }

  // ensaiar o restauro desta cópia: repõe-na numa base à parte, conta tabelas e linhas, e apaga-a (o sistema não muda)
  async ensaiar(ctx, nome) {
    ctx.actor.exigir('seguranca.gerir')
    const f = this.#caminho(nome)
    let erro = null
    await this.#umaDeCadaVez(['testar', f]).catch((e) => { erro = e })
    // o programa regista o resultado (também quando falha); se nem chegou a correr, o erro é o do pedido
    if (erro && this.estadoEnsaio()?.ficheiro !== nome) throw erro
    await this.auditoria.registar(ctx, { acao: 'ensaiar_restauro', colecao: 'copias', alvoTitulo: nome, detalhes: { ok: !erro } })
    return this.listar(ctx)
  }

  // o resultado da última cópia automática (para a vigilância da Cibersegurança): { ok, quando, erro } ou null
  estadoAutomatica() {
    try { return JSON.parse(fs.readFileSync(path.join(this.pasta, 'estado.json'), 'utf8')) } catch { return null }
  }

  async fazer(ctx) {
    ctx.actor.exigir('seguranca.gerir')
    const saida = await this.#umaDeCadaVez(['copiar', '--sistema', 'portal'])
    await this.auditoria.registar(ctx, { acao: 'copia_seguranca', colecao: 'copias', alvoTitulo: 'cópia manual', detalhes: { saida: saida.slice(-300) } })
    return this.listar(ctx)
  }

  // repõe uma cópia da lista (o nome do ficheiro escreve-se para confirmar)
  async restaurar(ctx, nome, { confirmacao } = {}) {
    ctx.actor.exigir('seguranca.gerir')
    const f = this.#caminho(nome)
    if (String(confirmacao ?? '').trim() !== nome) throw new ErroValidacao('Para confirmar, escreva o nome do ficheiro da cópia.', { campo: 'confirmacao' })
    const saida = await this.#umaDeCadaVez(['restaurar', f, '--sistema', 'portal'])
    // depois do restauro (o registo de actividades também foi reposto): fica registado que se restaurou
    const antes = /[\w.-]*antes-do-restauro[\w.-]*\.esgc/.exec(saida)?.[0] ?? null
    await this.auditoria.registar(ctx, { acao: 'restaurar_copia', colecao: 'copias', alvoTitulo: nome, detalhes: { antes } })
    return { ...(await this.listar(ctx)), restaurada: nome, antes }
  }

  // uma cópia trazida de fora (disco externo, outro servidor): fica na pasta das cópias, pronta a restaurar
  async carregar(ctx, nome, fluxo) {
    ctx.actor.exigir('seguranca.gerir')
    if (!NOME.test(String(nome))) throw new ErroValidacao('O ficheiro tem de ser uma cópia de segurança (.esgc).')
    fs.mkdirSync(this.pasta, { recursive: true })
    const destino = path.join(this.pasta, nome)
    if (fs.existsSync(destino)) throw new Conflito('Já existe uma cópia com esse nome.')
    const temp = `${destino}.parcial`
    try {
      // no máximo COPIAS_MAX_MB (8 GB por omissão): um ficheiro enorme não enche o disco do servidor
      const maximo = Number(this.env.COPIAS_MAX_MB || 8192) * 1048576
      let recebidos = 0
      const contar = new Transform({ transform(bocado, _c, feito) { recebidos += bocado.length; feito(recebidos > maximo ? new Error('grande demais') : null, bocado) } })
      try {
        await pipeline(fluxo, contar, fs.createWriteStream(temp))
      } catch (e) {
        if (recebidos > maximo) throw new ErroValidacao(`A cópia é maior do que o permitido (${Math.round(maximo / 1048576)} MB).`)
        throw e
      }
      const cab = Buffer.alloc(6)
      const fd = fs.openSync(temp, 'r')
      fs.readSync(fd, cab, 0, 6, 0)
      fs.closeSync(fd)
      if (cab.toString() !== 'ESGC1\n') throw new ErroValidacao('Este ficheiro não é uma cópia de segurança da ESG.')
      fs.renameSync(temp, destino)
    } finally {
      fs.rmSync(temp, { force: true })
    }
    await this.auditoria.registar(ctx, { acao: 'carregar_copia', colecao: 'copias', alvoTitulo: nome, detalhes: { tamanho: fs.statSync(destino).size } })
    return this.listar(ctx)
  }

  // o ficheiro cifrado, para descarregar (e guardar num disco externo)
  async ficheiro(ctx, nome) {
    ctx.actor.exigir('seguranca.gerir')
    const f = this.#caminho(nome)
    await this.auditoria.registar(ctx, { acao: 'descarregar_copia', colecao: 'copias', alvoTitulo: nome })
    return f
  }

  #caminho(nome) {
    if (!NOME.test(String(nome))) throw new ErroValidacao('Nome de cópia inválido.')
    const f = path.join(this.pasta, nome)
    if (!fs.existsSync(f)) throw new NaoEncontrado('Essa cópia já não existe.')
    return f
  }

  async #umaDeCadaVez(args) {
    if (!this.script) throw new Conflito('O programa das cópias (scripts/copias.mjs) não está instalado neste servidor.')
    if (!this.env.COPIAS_CHAVE) throw new Conflito('Falta a COPIAS_CHAVE na configuração do servidor: sem ela não se fazem nem se abrem cópias.')
    if (this.aCorrer) throw new Conflito('Já está a fazer uma cópia ou um restauro: espere que termine.')
    this.aCorrer = this.#correr(args)
    try {
      return await this.aCorrer
    } finally {
      this.aCorrer = null
    }
  }

  #correr(args) {
    return new Promise((resolve, reject) => {
      const env = { ...this.env, ...(this.pgBin ? { PATH: `${this.pgBin}${path.delimiter}${this.env.PATH ?? ''}` } : {}) }
      const p = spawn(process.execPath, [this.script, ...args], { env, cwd: path.dirname(path.dirname(this.script)), windowsHide: true })
      let saida = ''
      p.stdout.on('data', (d) => { saida += d })
      p.stderr.on('data', (d) => { saida += d })
      const limite = setTimeout(() => p.kill(), 60 * 60_000)
      p.on('error', (e) => { clearTimeout(limite); reject(new Conflito(`Não foi possível correr o programa das cópias: ${e.message}`)) })
      p.on('close', (codigo) => {
        clearTimeout(limite)
        if (codigo === 0) resolve(saida)
        else reject(new Conflito(`${args[0] === 'restaurar' ? 'O restauro falhou (o sistema ficou como estava)' : args[0] === 'testar' ? 'O ensaio de restauro falhou' : 'A cópia falhou'}: ${(saida.trim().split('\n').pop() || `código ${codigo}`).replace(/^Erro:\s*/, '')}`))
      })
    })
  }
}
