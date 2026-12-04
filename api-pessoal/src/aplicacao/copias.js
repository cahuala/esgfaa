import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { conflito, invalido, naoEncontrado } from '../erros.js'
import { exigir } from './sessao.js'

/*
  Cópias de segurança (Configurações › Cópias de segurança): além da cópia automática de todos os dias (o serviço
  ESG-Pessoal-Copias), o administrador faz uma cópia quando quiser — por exemplo antes de uma grande alteração ou
  para a levar num disco externo. É o mesmo programa das cópias diárias (scripts/copias.mjs): a base de dados e os
  ficheiros (fotografias, documentos digitalizados), cifrados com a COPIAS_CHAVE — sem ela a cópia não abre.
  Descarregar uma cópia leva o ficheiro cifrado (.esgc), para guardar fora do servidor. Carregar traz uma cópia de
  fora (de um disco externo, de outro servidor) para a lista. Restaurar repõe uma cópia: antes faz-se uma cópia do
  estado actual («antes-do-restauro», para voltar atrás); a base repõe-se numa só transacção e os ficheiros copiam-se
  por cima (nada se apaga).
*/
const NOME = /^[\w.-]+\.esgc$/

export class ServicoCopias {
  constructor({ raiz, auditoria, env = process.env, script }) {
    // instalado (Windows): sistema\scripts\copias.mjs; no repositório: scripts/copias.mjs na raiz
    this.script = script ?? [path.join(raiz, 'scripts', 'copias.mjs'), path.join(raiz, '..', 'scripts', 'copias.mjs')].find((f) => fs.existsSync(f))
    this.pasta = path.resolve(env.COPIAS_DIR || path.join(raiz, 'copias'))
    // o PostgreSQL da instalação (pg_dump): C:\ESG-Pessoal\postgresql\bin, ao lado de sistema\
    this.pgBin = [path.join(raiz, '..', 'postgresql', 'bin')].find((p) => fs.existsSync(p)) ?? ''
    Object.assign(this, { auditoria, env, aCopiar: null })
  }

  async listar(u) {
    exigir(u, 'administrar')
    const ficheiros = fs.existsSync(this.pasta)
      ? fs.readdirSync(this.pasta).filter((f) => NOME.test(f)).map((f) => { const s = fs.statSync(path.join(this.pasta, f)); return { nome: f, tamanho: s.size, quando: s.mtime.toISOString() } }).sort((a, b) => b.quando.localeCompare(a.quando))
      : []
    let estado = null
    try { estado = JSON.parse(fs.readFileSync(path.join(this.pasta, 'estado.json'), 'utf8')) } catch { /* ainda sem cópia automática */ }
    return { pasta: this.pasta, disponivel: Boolean(this.script && this.env.COPIAS_CHAVE), aCopiar: Boolean(this.aCopiar), ultimaAutomatica: estado, ultimoEnsaio: this.estadoEnsaio(), copias: ficheiros }
  }

  // a última cópia automática e o último ensaio de restauro (para o Sistema do Comandante)
  estadoAutomatica() {
    try { return JSON.parse(fs.readFileSync(path.join(this.pasta, 'estado.json'), 'utf8')) } catch { return null }
  }

  estadoEnsaio() {
    try { return JSON.parse(fs.readFileSync(path.join(this.pasta, 'teste.json'), 'utf8')) } catch { return null }
  }

  // ensaiar o restauro desta cópia: repõe-na numa base à parte, conta tabelas e linhas, e apaga-a (o sistema não muda)
  async ensaiar(u, nome) {
    exigir(u, 'administrar')
    const f = this.#caminho(nome)
    if (!this.script) throw conflito('O programa das cópias (scripts/copias.mjs) não está instalado neste servidor.')
    if (!this.env.COPIAS_CHAVE) throw conflito('Falta a COPIAS_CHAVE na configuração do servidor.')
    if (this.aCopiar) throw conflito('Já está a fazer uma cópia ou um restauro: espere que termine.')
    this.aCopiar = this.#correr(['testar', f])
    let erro = null
    try {
      await this.aCopiar
    } catch (e) {
      erro = e
    } finally {
      this.aCopiar = null
    }
    if (erro && this.estadoEnsaio()?.ficheiro !== nome) throw erro
    await this.auditoria.registar(u, 'ensaiar_restauro', nome, { ok: !erro })
    return this.listar(u)
  }

  // faz a cópia agora (uma de cada vez) e devolve a lista actualizada
  async fazer(u) {
    exigir(u, 'administrar')
    if (!this.script) throw conflito('O programa das cópias (scripts/copias.mjs) não está instalado neste servidor.')
    if (!this.env.COPIAS_CHAVE) throw conflito('Falta a COPIAS_CHAVE na configuração do servidor: sem ela não se fazem cópias.')
    if (this.aCopiar) throw conflito('Já está a fazer uma cópia: espere que termine.')
    this.aCopiar = this.#correr(['copiar', '--sistema', 'pessoal'])
    try {
      const saida = await this.aCopiar
      await this.auditoria.registar(u, 'copia_seguranca', 'cópia manual', { saida: saida.slice(-300) })
    } finally {
      this.aCopiar = null
    }
    return this.listar(u)
  }

  // repõe uma cópia da lista (o nome do ficheiro tem de ser escrito para confirmar)
  async restaurar(u, nome, { confirmacao } = {}) {
    exigir(u, 'administrar')
    const f = this.#caminho(nome)
    if (String(confirmacao ?? '').trim() !== nome) throw invalido('Para confirmar, escreva o nome do ficheiro da cópia.')
    if (!this.script) throw conflito('O programa das cópias (scripts/copias.mjs) não está instalado neste servidor.')
    if (!this.env.COPIAS_CHAVE) throw conflito('Falta a COPIAS_CHAVE na configuração do servidor.')
    if (this.aCopiar) throw conflito('Já está a fazer uma cópia ou um restauro: espere que termine.')
    this.aCopiar = this.#correr(['restaurar', f, '--sistema', 'pessoal'])
    let saida
    try {
      saida = await this.aCopiar
    } finally {
      this.aCopiar = null
    }
    // depois do restauro (o registo de actividades também foi reposto): fica registado que se restaurou
    const antes = /[\w.-]*antes-do-restauro[\w.-]*\.esgc/.exec(saida)?.[0] ?? null
    await this.auditoria.registar(u, 'restaurar_copia', nome, { antes })
    return { ...(await this.listar(u)), restaurada: nome, antes }
  }

  // uma cópia trazida de fora (disco externo, outro servidor): fica na pasta das cópias, pronta a restaurar
  async carregar(u, nome, fluxo) {
    exigir(u, 'administrar')
    if (!NOME.test(String(nome))) throw invalido('O ficheiro tem de ser uma cópia de segurança (.esgc).')
    fs.mkdirSync(this.pasta, { recursive: true })
    const destino = path.join(this.pasta, nome)
    if (fs.existsSync(destino)) throw conflito('Já existe uma cópia com esse nome.')
    const temp = `${destino}.parcial`
    try {
      // no máximo COPIAS_MAX_MB (8 GB por omissão): um ficheiro enorme não enche o disco do servidor
      const maximo = Number(this.env.COPIAS_MAX_MB || 8192) * 1048576
      let recebidos = 0
      const contar = new Transform({ transform(bocado, _c, feito) { recebidos += bocado.length; feito(recebidos > maximo ? new Error('grande demais') : null, bocado) } })
      try {
        await pipeline(fluxo, contar, fs.createWriteStream(temp))
      } catch (e) {
        if (recebidos > maximo) throw invalido(`A cópia é maior do que o permitido (${Math.round(maximo / 1048576)} MB).`)
        throw e
      }
      const cab = Buffer.alloc(6)
      const fd = fs.openSync(temp, 'r')
      fs.readSync(fd, cab, 0, 6, 0)
      fs.closeSync(fd)
      if (cab.toString() !== 'ESGC1\n') throw invalido('Este ficheiro não é uma cópia de segurança da ESG.')
      fs.renameSync(temp, destino)
    } finally {
      fs.rmSync(temp, { force: true })
    }
    await this.auditoria.registar(u, 'carregar_copia', nome, { tamanho: fs.statSync(destino).size })
    return this.listar(u)
  }

  #caminho(nome) {
    if (!NOME.test(String(nome))) throw invalido('Nome de cópia inválido.')
    const f = path.join(this.pasta, nome)
    if (!fs.existsSync(f)) throw naoEncontrado('Essa cópia já não existe.')
    return f
  }

  #correr(args) {
    return new Promise((resolve, reject) => {
      const env = { ...this.env, ...(this.pgBin ? { PATH: `${this.pgBin}${path.delimiter}${this.env.PATH ?? ''}` } : {}) }
      const p = spawn(process.execPath, [this.script, ...args], { env, cwd: path.dirname(path.dirname(this.script)), windowsHide: true })
      let saida = ''
      p.stdout.on('data', (d) => { saida += d })
      p.stderr.on('data', (d) => { saida += d })
      const limite = setTimeout(() => p.kill(), 30 * 60_000)
      p.on('error', (e) => { clearTimeout(limite); reject(conflito(`Não foi possível fazer a cópia: ${e.message}`)) })
      p.on('close', (codigo) => {
        clearTimeout(limite)
        if (codigo === 0) resolve(saida)
        else reject(conflito(`${args[0] === 'restaurar' ? 'O restauro falhou (o sistema ficou como estava)' : args[0] === 'testar' ? 'O ensaio de restauro falhou' : 'A cópia falhou'}: ${(saida.trim().split('\n').pop() || `código ${codigo}`).replace(/^Erro:\s*/, '')}`))
      })
    })
  }

  // o ficheiro cifrado, para descarregar (e guardar num disco externo)
  async ficheiro(u, nome) {
    exigir(u, 'administrar')
    const f = this.#caminho(nome)
    await this.auditoria.registar(u, 'descarregar_copia', nome)
    return f
  }
}
