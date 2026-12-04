import fs from 'node:fs'
import path from 'node:path'
import webpush from 'web-push'
import { invalido, naoEncontrado } from '../erros.js'
import { pode } from './sessao.js'

/*
  Avisos no telemóvel e no computador (Web Push, o padrão dos navegadores: sem serviço contratado), mesmo com o
  sistema fechado. Cada conta liga os avisos em cada aparelho seu (no cabeçalho: o sino).
  Uma vez por dia (de manhã, em Luanda), quem gere o pessoal recebe os prazos que chegam: as licenças que terminam
  nos próximos 7 dias e as passagens à reserva e à reforma nos próximos 60.
  As chaves (VAPID) criam-se na primeira vez e ficam na pasta de dados.
*/
function chavesVapid(pasta) {
  const ficheiro = pasta ? path.join(pasta, 'vapid.json') : null
  if (ficheiro && fs.existsSync(ficheiro)) return JSON.parse(fs.readFileSync(ficheiro, 'utf8'))
  const novas = webpush.generateVAPIDKeys()
  if (ficheiro) {
    fs.mkdirSync(pasta, { recursive: true })
    fs.writeFileSync(ficheiro, JSON.stringify(novas), { mode: 0o600 })
  }
  return novas
}

export function criarPushPessoal(pasta) {
  const chaves = chavesVapid(pasta)
  return {
    chavePublica: chaves.publicKey,
    async enviar(s, carga) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(carga), { TTL: 86_400, vapidDetails: { subject: 'mailto:geral@esgfaa.gov.ao', publicKey: chaves.publicKey, privateKey: chaves.privateKey } })
        return 'ok'
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) return 'expirada'
        throw e
      }
    },
  }
}

const HORA_DOS_PRAZOS = 7 // de manhã, em Luanda
const dataLuanda = (d) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10)

export class ServicoAvisosAparelhos {
  constructor({ bd, pessoas, push = null, agora = () => new Date(), registar = (x) => console.error(JSON.stringify(x)) }) {
    Object.assign(this, { bd, pessoas, push, agora, registar })
    this.ultimoDia = ''
  }

  chave() {
    if (!this.push) throw naoEncontrado('Os avisos no aparelho não estão disponíveis neste servidor.')
    return { chave: this.push.chavePublica }
  }

  async estado(u) {
    return { disponivel: Boolean(this.push), aparelhos: await this.bd.subscricaoAviso.count({ where: { utilizadorId: u.id } }), email: false }
  }

  async subscrever(u, { endpoint, keys, aparelho = '' }) {
    if (!this.push) throw naoEncontrado('Os avisos no aparelho não estão disponíveis neste servidor.')
    if (!/^https:\/\//.test(String(endpoint || '')) || !keys?.p256dh || !keys?.auth) throw invalido('Subscrição inválida.', 'endpoint')
    const dados = { utilizadorId: u.id, p256dh: String(keys.p256dh), auth: String(keys.auth), aparelho: String(aparelho).slice(0, 80) }
    await this.bd.subscricaoAviso.upsert({ where: { endpoint }, create: { endpoint, ...dados }, update: dados })
    return this.estado(u)
  }

  async cancelar(u, { endpoint }) {
    await this.bd.subscricaoAviso.deleteMany({ where: { endpoint: String(endpoint || ''), utilizadorId: u.id } })
    return this.estado(u)
  }

  async experimentar(u) {
    return { enviados: await this.enviar([u.id], { titulo: 'Avisos ligados', texto: 'Este aparelho vai receber os avisos do Sistema de Pessoal, mesmo com ele fechado.', ligacao: '/' }) }
  }

  // um aviso por aparelho; os que já não aceitam saem da lista
  async enviar(ids, carga) {
    if (!this.push || !ids.length) return 0
    let n = 0
    for (const s of await this.bd.subscricaoAviso.findMany({ where: { utilizadorId: { in: ids } } })) {
      const r = await this.push.enviar(s, carga).catch((e) => { this.registar({ nivel: 'aviso', mensagem: 'Aviso no aparelho não entregue', erro: e.message }); return 'falhou' })
      if (r === 'expirada') await this.bd.subscricaoAviso.deleteMany({ where: { endpoint: s.endpoint } })
      if (r === 'ok') n++
    }
    return n
  }

  // os prazos que chegam: licenças a terminar (7 dias) e passagens à reserva e à reforma (60 dias)
  async prazos() {
    const hoje = this.agora()
    const d0 = dataLuanda(hoje)
    const d7 = dataLuanda(new Date(hoje.getTime() + 7 * 86_400_000))
    const d60 = dataLuanda(new Date(hoje.getTime() + 60 * 86_400_000))
    const licencas = await this.bd.licenca.findMany({ where: { fim: { gte: new Date(`${d0}T00:00:00Z`), lte: new Date(`${d7}T00:00:00Z`) } }, select: { fim: true, pessoa: { select: { nome: true } } }, orderBy: { fim: 'asc' } })
    const projecao = await this.pessoas.projecaoReserva({ id: 0, papel: 'administrador' }, { anos: 1 }).catch(() => [])
    const passagens = projecao.filter((x) => !x.atrasado && x.data >= d0 && x.data <= d60)
    return { licencas: licencas.map((l) => ({ nome: l.pessoa?.nome ?? '', fim: l.fim.toISOString().slice(0, 10) })), passagens: passagens.map((x) => ({ nome: x.nome, passagem: x.passagem, data: x.data })) }
  }

  // uma vez por dia, de manhã: o resumo dos prazos a quem gere o pessoal (só se houver algum)
  async avisarPrazos({ forcar = false } = {}) {
    const agora = this.agora()
    const dia = dataLuanda(agora)
    const horaLuanda = (agora.getUTCHours() + 1) % 24
    if (!forcar && (this.ultimoDia === dia || horaLuanda < HORA_DOS_PRAZOS)) return { enviados: 0 }
    this.ultimoDia = dia
    const p = await this.prazos()
    if (!p.licencas.length && !p.passagens.length) return { enviados: 0, ...p }
    const contas = (await this.bd.utilizador.findMany({ where: { ativo: true, aguardaDespacho: false } })).filter((u) => pode(u, 'editar'))
    const partes = [
      p.licencas.length && `${p.licencas.length} licença(s) terminam nos próximos 7 dias${p.licencas.length <= 2 ? ` (${p.licencas.map((l) => l.nome).join(', ')})` : ''}`,
      p.passagens.length && `${p.passagens.length} passagem(ns) à reserva ou à reforma nos próximos 60 dias`,
    ].filter(Boolean)
    const enviados = await this.enviar(contas.map((u) => u.id), { titulo: 'Prazos do pessoal', texto: `${partes.join(' · ')}.`, ligacao: p.passagens.length && !p.licencas.length ? '/reserva' : '/licencas' })
    return { enviados, ...p }
  }
}
