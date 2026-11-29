import crypto from 'node:crypto'
import { injecaoNoPedido } from '../dominio/seguranca/ataques.js'

/*
  A passagem da Cibersegurança (decisão da Escola): sempre que os sistemas comunicam entre si — o Pessoal com a
  Gestão Escolar e a Biblioteca, a Gestão Escolar e a Biblioteca com o Pessoal, os sistemas internos com o servidor
  online —, o pedido vai primeiro ao Sistema de Cibersegurança, que o verifica e só então o entrega:
  1. o destino tem de ser um dos sistemas da Escola (CIBERSEGURANCA_DESTINOS) e o caminho um dos de integração ou
     de replicação; tudo o resto é recusado;
  2. a assinatura do remetente (a chave partilhada) tem de estar lá e, se a Cibersegurança tiver a chave, ser válida;
  3. o corpo tem de ser JSON sem armadilhas (__proto__, constructor) e, nas integrações, sem injecções;
  4. a resposta também se verifica (tipo e tamanho);
  5. ao entregar, junta o seu selo (X-Ciber-Data e X-Ciber-Assinatura, com CIBERSEGURANCA_CHAVE): os sistemas com
     a chave só aceitam o que traz o selo — ou seja, o que passou aqui.
  Cada passagem fica na lista (as últimas 300) do Centro de segurança; cada recusa é um evento de segurança.
  Sem a Cibersegurança a responder, nada passa (os sistemas guardam e voltam a tentar).
*/
const MAX = 64 * 1048576
const CAMINHO = /^\/api\/(integracao\/[a-z0-9-]+(\/[a-z0-9-]+)*|replicacao\/trocar)$/
const PROIBIDAS = new Set(['__proto__', 'constructor', 'prototype'])
const HMAC = (chave, texto) => crypto.createHmac('sha256', chave).update(texto).digest('hex')
const iguais = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

// a assinatura do remetente que o selo da Cibersegurança cobre (ela própria cobre o corpo)
export const assinaturaDoRemetente = (h) => String(h['x-pessoal-assinatura'] ?? h['x-esg-assinatura'] ?? h['x-assinatura'] ?? '')
export const seloCiber = (chave, data, caminho, assinatura) => HMAC(chave, `${data}.${caminho}.${assinatura}`)

function chavesProibidas(v, limite = { n: 200_000 }) {
  if (--limite.n < 0) return false
  if (Array.isArray(v)) return v.some((x) => chavesProibidas(x, limite))
  if (v && typeof v === 'object') return Object.keys(v).some((k) => PROIBIDAS.has(k) || chavesProibidas(v[k], limite))
  return false
}

export class ServicoPassagem {
  constructor({ destinos = [], chaveCiber = '', chaveIntegracao = '', chaveReplicacao = '', monitor = null, buscar = fetch, agora = () => Date.now() }) {
    Object.assign(this, { chaveCiber, chaveIntegracao, chaveReplicacao, monitor, buscar, agora })
    this.destinos = new Set(destinos.map((d) => { try { return new URL(d).origin } catch { return null } }).filter(Boolean))
    this.recentes = []
  }

  #registar(x) {
    this.recentes.unshift({ em: new Date(this.agora()).toISOString(), ...x })
    if (this.recentes.length > 300) this.recentes.length = 300
    if (x.bloqueio) this.monitor?.evento({ tipo: 'passagem_bloqueada', ip: x.de, exemplo: `${x.bloqueio} · ${x.destino}` })
  }

  // o que a Cibersegurança deixou passar e o que recusou (para o Centro de segurança)
  resumo() {
    const n = (f) => this.recentes.filter(f).length
    return { destinos: [...this.destinos], selo: Boolean(this.chaveCiber), total: this.recentes.length, recusadas: n((x) => x.bloqueio), recentes: this.recentes.slice(0, 100) }
  }

  #verificar({ destino, cabecalhos: h, bruto }) {
    let u
    try { u = new URL(destino) } catch { return 'destino inválido' }
    if (!this.destinos.has(u.origin)) return 'destino não autorizado'
    if (!CAMINHO.test(u.pathname) || u.search) return 'caminho não autorizado'
    if (bruto.length > MAX) return 'pedido demasiado grande'
    let corpo
    try { corpo = JSON.parse(bruto.toString('utf8')) } catch { return 'corpo que não é JSON' }
    if (chavesProibidas(corpo)) return 'corpo com chaves proibidas (__proto__)'
    const agoraS = this.agora() / 1000
    const recente = (d) => /^\d{9,12}$/.test(String(d)) && Math.abs(agoraS - Number(d)) <= 300
    if (u.pathname === '/api/replicacao/trocar') {
      const [sistema, data, ass] = [h['x-sistema'], h['x-data'], h['x-assinatura']]
      if (!sistema || !recente(data) || !/^[0-9a-f]{64}$/.test(String(ass))) return 'replicação sem assinatura válida'
      if (this.chaveReplicacao && !iguais(HMAC(this.chaveReplicacao, `${sistema}.${data}.${bruto.toString('utf8')}`), ass)) return 'assinatura da replicação errada'
    } else {
      const data = h['x-pessoal-data'] ?? h['x-esg-data']
      const ass = h['x-pessoal-assinatura'] ?? h['x-esg-assinatura']
      if (!recente(data) || !/^[0-9a-f]{64}$/.test(String(ass))) return 'integração sem assinatura válida'
      if (this.chaveIntegracao && !iguais(HMAC(this.chaveIntegracao, `${data}.${bruto.toString('utf8')}`), ass)) return 'assinatura da integração errada'
      const inj = injecaoNoPedido({ corpo })
      if (inj) return `injecção no conteúdo (${inj.categoria})`
    }
    return null
  }

  // devolve { estado, tipo, corpo (Buffer) } para responder a quem pediu
  async passar({ de, destino, cabecalhos, bruto }) {
    const inicio = this.agora()
    const sistema = String(cabecalhos['x-sistema'] ?? cabecalhos['x-esg-sistema'] ?? (cabecalhos['x-pessoal-assinatura'] ? 'pessoal' : '')).slice(0, 30)
    const bloqueio = this.#verificar({ destino: String(destino ?? ''), cabecalhos, bruto })
    const alvo = (() => { try { const x = new URL(destino); return `${x.host}${x.pathname}` } catch { return String(destino ?? '').slice(0, 120) } })()
    if (bloqueio) {
      this.#registar({ de, sistema, destino: alvo, estado: 403, bloqueio, bytes: bruto.length, ms: this.agora() - inicio })
      return { estado: 403, tipo: 'application/json', corpo: Buffer.from(JSON.stringify({ erro: `A Cibersegurança recusou o pedido: ${bloqueio}.`, codigo: 'recusado_ciberseguranca' })) }
    }
    const u = new URL(destino)
    const passa = Object.fromEntries(Object.entries(cabecalhos).filter(([k]) => /^(content-type|x-pessoal-(data|assinatura)|x-esg-(data|assinatura|sistema)|x-sistema|x-data|x-assinatura|x-id-pedido)$/.test(k)))
    const data = String(Math.floor(this.agora() / 1000))
    const selo = this.chaveCiber ? { 'X-Ciber-Data': data, 'X-Ciber-Assinatura': seloCiber(this.chaveCiber, data, u.pathname, assinaturaDoRemetente(cabecalhos)) } : {}
    let r
    try {
      r = await this.buscar(u.href, { method: 'POST', headers: { ...passa, ...selo }, body: bruto, signal: AbortSignal.timeout(120_000) })
    } catch (e) {
      this.#registar({ de, sistema, destino: alvo, estado: 502, erro: e.message, bytes: bruto.length, ms: this.agora() - inicio })
      return { estado: 502, tipo: 'application/json', corpo: Buffer.from(JSON.stringify({ erro: `O destino não respondeu: ${e.message}`, codigo: 'destino_sem_resposta' })) }
    }
    const tipo = r.headers.get('content-type') || ''
    const corpo = Buffer.from(await r.arrayBuffer())
    const respostaMa = corpo.length > MAX ? 'resposta demasiado grande' : !/^(application\/json|image\/(jpeg|png|webp))/.test(tipo) && corpo.length ? 'resposta de tipo inesperado' : null
    if (respostaMa) {
      this.#registar({ de, sistema, destino: alvo, estado: 502, bloqueio: respostaMa, bytes: corpo.length, ms: this.agora() - inicio })
      return { estado: 502, tipo: 'application/json', corpo: Buffer.from(JSON.stringify({ erro: `A Cibersegurança recusou a resposta: ${respostaMa}.`, codigo: 'recusado_ciberseguranca' })) }
    }
    this.#registar({ de, sistema, destino: alvo, estado: r.status, bytes: bruto.length + corpo.length, ms: this.agora() - inicio })
    return { estado: r.status, tipo: tipo || 'application/json', corpo }
  }
}

// do lado de quem envia: com CIBERSEGURANCA_URL, cada pedido a outro sistema vai à passagem (com o destino num cabeçalho)
export function viaCiberseguranca(buscar, url) {
  if (!url) return buscar
  const base = url.replace(/\/$/, '')
  return (destino, opcoes = {}) => buscar(`${base}/api/passagem`, { ...opcoes, headers: { ...(opcoes.headers ?? {}), 'X-Esg-Destino': String(destino) } })
}

// do lado de quem recebe: com CIBERSEGURANCA_CHAVE, só se aceita o que traz o selo da passagem (null = aceite)
export function semSeloCiber(chave, req, agora = Date.now()) {
  if (!chave) return null
  const data = String(req.get('x-ciber-data') || '')
  const ass = String(req.get('x-ciber-assinatura') || '')
  const h = { 'x-pessoal-assinatura': req.get('x-pessoal-assinatura'), 'x-esg-assinatura': req.get('x-esg-assinatura'), 'x-assinatura': req.get('x-assinatura') }
  const caminho = (req.originalUrl || '').split('?')[0]
  if (!/^\d{9,12}$/.test(data) || Math.abs(agora / 1000 - Number(data)) > 300 || !iguais(seloCiber(chave, data, caminho, assinaturaDoRemetente(h)), ass)) {
    return { erro: 'Só se aceitam pedidos que passaram pela Cibersegurança.', codigo: 'sem_ciberseguranca' }
  }
  return null
}
