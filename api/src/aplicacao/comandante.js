import crypto from 'node:crypto'
import { ErroValidacao, SemPermissao } from '../dominio/comum/erros.js'

/*
  O Sistema do Comandante (SISTEMA=comandante, instalado na Escola): um só lugar para o que o Comandante faz em cada
  sistema (o Pessoal, a Gestão Escolar, a Gestão do Site e a Biblioteca, na rede da Escola; a Revista, online). Não guarda
  os assuntos — pede a cada sistema, pela ligação assinada (INTEGRACAO_CHAVE, a chave que os sistemas partilham; com
  a Cibersegurança, pela passagem dela), o que espera pela decisão dele, e envia-lhe a decisão. Cada decisão fica
  feita no próprio sistema, em nome do Comandante (e na auditoria dos dois). Só a conta do Comandante entra.
  As ligações (o endereço da API de cada sistema e o do seu painel) configuram-se aqui.
*/
export const SISTEMAS = {
  pessoal: 'Pessoal e Quadros', escolar: 'Gestão Escolar', site: 'Gestão do Site', biblioteca: 'Biblioteca', revista: 'Revista', ciberseguranca: 'Cibersegurança',
}
const CHAVE = 'comandante-ligacoes'
/*
  Os endereços por omissão: cada sistema na sua porta deste servidor (como o instalador os põe) e o painel no seu
  domínio; a Revista, no servidor online. Valem enquanto o Comandante não escrever outro endereço em «Ligações».
*/
const PADRAO = {
  pessoal: { api: 'http://127.0.0.1:3002', painel: '' },
  escolar: { api: 'http://127.0.0.1:3001', painel: 'https://escolar.esg.emfaa.gov.ao/painel' },
  site: { api: 'http://127.0.0.1:3003', painel: 'https://gestao-site.esg.emfaa.gov.ao/painel' },
  biblioteca: { api: 'http://127.0.0.1:3004', painel: 'https://biblioteca.esg.emfaa.gov.ao/painel' },
  ciberseguranca: { api: 'http://127.0.0.1:3005', painel: 'https://ciberseguranca.esg.emfaa.gov.ao/painel' },
}
const url = (v) => { const t = String(v ?? '').trim().replace(/\/$/, ''); if (!t) return ''; try { const u = new URL(t); return /^https?:$/.test(u.protocol) ? u.href.replace(/\/$/, '') : null } catch { return null } }

export class ServicoComandante {
  // avisos: os avisos nos aparelhos (o Comandante recebe no telemóvel cada assunto novo); contas: quem é Comandante
  constructor({ paginas, config, buscar = fetch, auditoria, relogio, avisos = null, contas = null }) {
    Object.assign(this, { paginas, config, buscar, auditoria, relogio, avisos, contas })
    this.vistos = null // os assuntos já avisados (sistema/colecao/id); null = ainda não se olhou
  }

  /*
    De tempos a tempos (no Sistema do Comandante): pergunta a todos os sistemas o que espera por ele e avisa no
    telemóvel e no computador os assuntos novos. A primeira volta só toma nota do que já lá estava (não avisa).
  */
  async vigiar() {
    if (!this.avisos || !this.contas) return { novos: 0 }
    const g = await this.#ligacoes()
    const ligados = Object.keys(SISTEMAS).filter((k) => g[k]?.api && k !== 'ciberseguranca')
    const atuais = new Map()
    const falharam = new Set()
    await Promise.all(ligados.map(async (k) => {
      try {
        for (const x of (await this.#pedir(g[k].api, 'pendentes', {})).itens ?? []) atuais.set(`${k}/${x.colecao}/${x.id}`, { sistema: SISTEMAS[k], titulo: x.titulo })
      } catch { falharam.add(k) }
    }))
    const primeira = this.vistos === null
    const antes = this.vistos ?? new Set()
    const novos = primeira ? [] : [...atuais].filter(([k]) => !antes.has(k))
    // um sistema que não respondeu não apaga o que se sabia dele (senão voltava a avisar tudo)
    this.vistos = new Set([...atuais.keys(), ...[...antes].filter((k) => falharam.has(k.split('/')[0]))])
    if (!novos.length) return { novos: 0 }
    const ids = (await this.contas.listar()).filter((u) => u.ativo && u.papel === 'comandante').map((u) => u.id)
    const carga = novos.length === 1
      ? { titulo: 'Novo assunto por decidir', texto: `${novos[0][1].sistema}: ${novos[0][1].titulo}`, ligacao: '/decidir' }
      : { titulo: `${novos.length} assuntos novos por decidir`, texto: novos.slice(0, 3).map(([, x]) => `${x.sistema}: ${x.titulo}`).join(' · '), ligacao: '/decidir' }
    await this.avisos.enviarAparelhos(ids, carga)
    return { novos: novos.length }
  }

  #exigir(ctx) {
    if (ctx.actor?.papel !== 'comandante') throw new SemPermissao('Só o Comandante.')
  }

  // as ligações gravadas; sem nenhuma gravada (a primeira vez), os endereços deste servidor
  async #ligacoes() {
    const g = await this.paginas.ler(CHAVE)
    if (g && Object.keys(g).length) return g
    if (this.config.sistema !== 'comandante') return {}
    const online = String(this.config.replicacao?.url ?? '').replace(/\/$/, '')
    return { ...PADRAO, ...(online ? { revista: { api: `${online}/sistema-revista`, painel: `${online}/sistema-revista` } } : {}) }
  }

  // detectar os sistemas: quais respondem no endereço que está nas ligações (e no endereço por omissão deste servidor)
  async detectar(ctx) {
    this.#exigir(ctx)
    const g = await this.#ligacoes()
    const tentar = async (api) => {
      if (!api) return { responde: false, erro: 'sem endereço' }
      try {
        const r = await this.buscar(`${api}/api/saude`, { signal: AbortSignal.timeout(4000) })
        const j = await r.json().catch(() => ({}))
        return { responde: r.ok, sistemaQueResponde: j.sistema ?? '', erro: r.ok ? '' : `respondeu ${r.status}` }
      } catch (e) {
        return { responde: false, erro: e.name === 'TimeoutError' ? 'não respondeu em 4 segundos' : String(e.cause?.code || e.message).slice(0, 120) }
      }
    }
    return {
      sistemas: await Promise.all(Object.entries(SISTEMAS).map(async ([k, nome]) => {
        const api = g[k]?.api || PADRAO[k]?.api || ''
        return { sistema: k, nome, api, painel: g[k]?.painel || PADRAO[k]?.painel || '', ...(await tentar(api)) }
      })),
      chave: Boolean(this.config.chaveIntegracaoPessoal),
    }
  }

  async ligacoes(ctx) {
    this.#exigir(ctx)
    const g = await this.#ligacoes()
    return { sistemas: Object.entries(SISTEMAS).map(([k, nome]) => ({ sistema: k, nome, api: g[k]?.api ?? '', painel: g[k]?.painel ?? '' })), chave: Boolean(this.config.chaveIntegracaoPessoal), ciberseguranca: Boolean(this.config.ciberseguranca?.url) }
  }

  async guardarLigacoes(ctx, lista) {
    this.#exigir(ctx)
    const novo = {}
    for (const l of lista ?? []) {
      if (!SISTEMAS[l.sistema]) continue
      const api = url(l.api)
      const painel = url(l.painel)
      if (api === null || painel === null) throw new ErroValidacao(`${SISTEMAS[l.sistema]}: endereço inválido (ex.: http://10.0.0.5:3001).`, { campo: l.sistema })
      if (api || painel) novo[l.sistema] = { api, painel }
    }
    await this.paginas.guardar(CHAVE, novo, ctx.actor.id)
    await this.auditoria.registar(ctx, { acao: 'ligacoes_comandante', colecao: 'comandante', alvoTitulo: Object.keys(novo).join(', ') })
    return this.ligacoes(ctx)
  }

  // o pedido assinado a um sistema (pela Cibersegurança, se houver)
  async #pedir(base, caminho, corpo) {
    const chave = this.config.chaveIntegracaoPessoal
    if (!chave) throw new ErroValidacao('Falta a chave de integração (INTEGRACAO_CHAVE) neste sistema.')
    const bruto = JSON.stringify(corpo ?? {})
    const data = String(Math.floor(this.relogio.agora().getTime() / 1000))
    const assinatura = crypto.createHmac('sha256', chave).update(`${data}.${bruto}`).digest('hex')
    const destino = `${base}/api/integracao/comandante/${caminho}`
    const ciber = this.config.ciberseguranca?.url
    const r = await this.buscar(ciber ? `${ciber}/api/passagem` : destino, {
      method: 'POST', body: bruto, signal: AbortSignal.timeout(20_000),
      headers: { 'Content-Type': 'application/json', 'X-Esg-Data': data, 'X-Esg-Assinatura': assinatura, 'X-Esg-Sistema': 'comandante', ...(ciber ? { 'X-Esg-Destino': destino } : {}) },
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw Object.assign(new Error(j.erro || `O sistema respondeu ${r.status}.`), { estado: r.status })
    return j
  }

  // o que espera pelo Comandante em todos os sistemas (cada sistema à parte: um que não responde não impede os outros)
  async pendentes(ctx) {
    this.#exigir(ctx)
    const g = await this.#ligacoes()
    const ligados = Object.keys(SISTEMAS).filter((k) => g[k]?.api)
    const r = await Promise.all(ligados.map(async (k) => {
      try {
        const x = await this.#pedir(g[k].api, 'pendentes', {})
        return { sistema: k, nome: SISTEMAS[k], painel: g[k].painel, ok: true, itens: x.itens ?? [] }
      } catch (e) {
        return { sistema: k, nome: SISTEMAS[k], painel: g[k].painel, ok: false, erro: e.name === 'TimeoutError' ? 'Não respondeu a tempo.' : e.message, itens: [] }
      }
    }))
    return { sistemas: r, porLigar: Object.keys(SISTEMAS).filter((k) => !g[k]?.api).map((k) => ({ sistema: k, nome: SISTEMAS[k] })), em: this.relogio.agora().toISOString() }
  }

  // tudo de todos os sistemas num só pedido: o que espera pela decisão, o retrato de cada sistema (a escola, o site,
  // a biblioteca, a revista), os utilizadores e a actividade — cada sistema à parte (um que falhe não impede os outros)
  async geral(ctx) {
    this.#exigir(ctx)
    const g = await this.#ligacoes()
    const ligados = Object.keys(SISTEMAS).filter((k) => g[k]?.api)
    const pedir = async (k, caminho, corpo) => { try { return { ok: true, ...(await this.#pedir(g[k].api, caminho, corpo)) } } catch (e) { return { ok: false, erro: e.name === 'TimeoutError' ? 'Não respondeu a tempo.' : e.message } } }
    const sistemas = await Promise.all(ligados.map(async (k) => {
      const [pend, resumo, us, act] = await Promise.all([pedir(k, 'pendentes', {}), pedir(k, 'resumo', {}), pedir(k, 'utilizadores', {}), pedir(k, 'actividade', { limite: 40 })])
      return {
        sistema: k, nome: SISTEMAS[k], painel: g[k].painel, ok: pend.ok || resumo.ok, erro: pend.ok ? '' : pend.erro,
        itens: pend.itens ?? [], resumo: resumo.ok ? { escola: resumo.escola, site: resumo.site, biblioteca: resumo.biblioteca, revista: resumo.revista, pessoal: resumo.pessoal, saude: resumo.saude ?? null } : null,
        papeis: us.papeis ?? [], utilizadores: us.utilizadores ?? [], actividade: act.actividade ?? [],
      }
    }))
    return { sistemas, porLigar: Object.keys(SISTEMAS).filter((k) => !g[k]?.api).map((k) => ({ sistema: k, nome: SISTEMAS[k] })), em: this.relogio.agora().toISOString() }
  }

  async decidir(ctx, { sistema, colecao, id, decisao, motivo }) {
    this.#exigir(ctx)
    const g = await this.#ligacoes()
    if (!g[sistema]?.api) throw new ErroValidacao('Esse sistema não está ligado.', { campo: 'sistema' })
    let r
    try {
      r = await this.#pedir(g[sistema].api, 'decidir', { colecao, id: String(id), decisao, ...(motivo ? { motivo } : {}) })
    } catch (e) {
      throw new ErroValidacao(`${SISTEMAS[sistema]}: ${e.message}`)
    }
    await this.auditoria.registar(ctx, { acao: 'decisao_comandante', colecao: sistema, alvoId: String(id), alvoTitulo: `${SISTEMAS[sistema]} · ${colecao} · ${decisao}`, detalhes: motivo ? { motivo } : {} })
    return { ok: true, resultado: r }
  }

  // ---------- o resto, sistema a sistema ----------
  async #sistema(sistema) {
    const g = await this.#ligacoes()
    if (!SISTEMAS[sistema] || !g[sistema]?.api) throw new ErroValidacao('Esse sistema não está ligado.', { campo: 'sistema' })
    return g[sistema]
  }

  async #noSistema(ctx, sistema, caminho, corpo = {}) {
    this.#exigir(ctx)
    const g = await this.#sistema(sistema)
    try {
      return { ligacao: g, r: await this.#pedir(g.api, caminho, corpo) }
    } catch (e) {
      throw new ErroValidacao(`${SISTEMAS[sistema]}: ${e.name === 'TimeoutError' ? 'não respondeu a tempo.' : e.message}`)
    }
  }

  async utilizadores(ctx, sistema) {
    return (await this.#noSistema(ctx, sistema, 'utilizadores')).r
  }

  async accaoUtilizador(ctx, sistema, { id, accao, papel }) {
    const { r } = await this.#noSistema(ctx, sistema, 'utilizadores/accao', { id: Number(id), accao, ...(papel ? { papel } : {}) })
    await this.auditoria.registar(ctx, { acao: `utilizador_${accao}_comandante`, colecao: sistema, alvoId: String(id), alvoTitulo: `${SISTEMAS[sistema]} · ${r.nome ?? id}${papel ? ` → ${papel}` : ''}` })
    return r
  }

  async actividade(ctx, sistema) {
    return (await this.#noSistema(ctx, sistema, 'actividade', { limite: 100 })).r
  }

  // os estudantes de um ano lectivo (as turmas e, da turma escolhida, a pauta final e o último acesso ao portal)
  async estudantes(ctx, sistema, filtro) {
    return (await this.#noSistema(ctx, sistema, 'estudantes', filtro)).r
  }

  // um anexo de um assunto (a credencial do estudante de uma visita), para o Comandante ver
  async anexo(ctx, sistema, { colecao, id }) {
    const { r } = await this.#noSistema(ctx, sistema, 'anexo', { colecao, id: String(id) })
    return { nome: r.nome, tipo: r.tipo, dados: Buffer.from(r.dados ?? '', 'base64') }
  }

  // o que o Comandante decide e o que delega, em cada sistema onde se decide (o Pessoal, a Revista e a
  // Cibersegurança não têm decisões delegáveis)
  async delegacoes(ctx) {
    this.#exigir(ctx)
    const g = await this.#ligacoes()
    const onde = Object.keys(SISTEMAS).filter((k) => g[k]?.api && !['pessoal', 'revista', 'ciberseguranca'].includes(k))
    return {
      sistemas: (await Promise.all(onde.map(async (k) => {
        try {
          const r = await this.#pedir(g[k].api, 'delegacoes', {})
          return { sistema: k, nome: SISTEMAS[k], ok: true, categorias: r.categorias ?? [], papeis: r.papeis ?? [] }
        } catch (e) {
          return { sistema: k, nome: SISTEMAS[k], ok: false, erro: e.name === 'TimeoutError' ? 'Não respondeu a tempo.' : e.message, categorias: [], papeis: [] }
        }
      }))).filter((x) => !x.ok || x.categorias.length),
    }
  }

  async guardarDelegacoes(ctx, sistema, escolhas) {
    const { r } = await this.#noSistema(ctx, sistema, 'delegacoes/guardar', { escolhas })
    await this.auditoria.registar(ctx, { acao: 'delegar_decisoes_comandante', colecao: sistema, alvoTitulo: `${SISTEMAS[sistema]}: decisões delegadas`, detalhes: escolhas })
    return r
  }

  // entrar no painel do sistema já como Comandante: o endereço com o código de uso único (1 minuto)
  async entrar(ctx, sistema) {
    const { ligacao, r } = await this.#noSistema(ctx, sistema, 'entrar')
    const painel = (ligacao.painel || r.painel || '').replace(/\/$/, '')
    if (!painel) throw new ErroValidacao(`${SISTEMAS[sistema]}: falta o endereço do painel (em «Ligações aos sistemas»).`)
    await this.auditoria.registar(ctx, { acao: 'entrar_sistema_comandante', colecao: sistema, alvoTitulo: SISTEMAS[sistema] })
    return { url: `${painel}/#/?codigo-comandante=${encodeURIComponent(r.codigo)}` }
  }
}
