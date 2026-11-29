import crypto from 'node:crypto'
import { Conflito, ErroValidacao, NaoEncontrado } from '../../dominio/comum/erros.js'
import { limparTexto } from '../../dominio/comum/texto.js'
import { DIAS, HORARIO_PADRAO } from '../../dominio/biblioteca/horario.js'

/*
  Visitas à biblioteca marcadas no site (sem conta):
  - o visitante vê as horas livres de um dia (de hora a hora, dentro do horário da biblioteca; os dias encerrados não
    têm horas) e pede: nome, documento, instituição, contacto, quantas pessoas e o motivo; recebe um código (para
    consultar e cancelar) e, se deixou o e-mail, a confirmação do pedido;
  - cada hora recebe até ao número de lugares das salas de leitura (as pessoas dos pedidos não recusados nem
    cancelados);
  - a biblioteca confirma ou recusa (com uma resposta; o visitante recebe-a por e-mail ou vê-a com o código); no dia,
    «chegou» regista a entrada na sala de leitura, ou «faltou».
*/
const ESTADOS = { pendente: 'Por confirmar', confirmado: 'Confirmada', recusado: 'Recusada', realizado: 'Realizada', faltou: 'Faltou', cancelado: 'Cancelada pelo visitante' }
const DIAS_ANTES = 60
const MAX_PESSOAS = 30
const erro = (campo, mensagem) => new ErroValidacao(mensagem, { campo })
const texto = (v, campo, rotulo, { min = 0, max = 200 } = {}) => {
  const t = limparTexto(v ?? '')
  if (t.length < min || t.length > max) throw erro(campo, min ? `${rotulo}: entre ${min} e ${max} caracteres.` : `${rotulo}: no máximo ${max} caracteres.`)
  return t
}
const minutos = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3))
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
// hoje e os minutos de agora, em Luanda
function agoraEmLuanda(agora) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Luanda', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(agora)).map((x) => [x.type, x.value]))
  return { data: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) }
}
const maisDias = (data, n) => { const d = new Date(`${data}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
// o estado que o visitante vê (o cancelamento é dele; a decisão é da biblioteca)
const estadoDe = (a) => (a.canceladoEm && !['realizado', 'faltou'].includes(a.estado) ? 'cancelado' : a.estado)
const conta = (a) => !['recusado', 'cancelado'].includes(estadoDe(a))

export class ServicoAgendamentos {
  constructor({ prisma, leitura, salas, correio, auditoria, relogio, tempoReal, urlSite = '' }) {
    Object.assign(this, { prisma, leitura, salas, correio, auditoria, relogio, tempoReal, urlSite })
  }

  async #horario() {
    return (await this.leitura.config('horario')) ?? HORARIO_PADRAO
  }

  async #lotacao() {
    const s = await this.leitura.salas()
    return s.reduce((n, x) => n + x.lugares, 0) || 20
  }

  // as horas de um dia (de hora a hora, dentro dos períodos), com os lugares livres
  async disponibilidade(data) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data))) throw erro('data', 'Escolha o dia.')
    const agora = agoraEmLuanda(this.relogio.agora())
    const [h, lotacao] = await Promise.all([this.#horario(), this.#lotacao()])
    const base = { data, dia: DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()], lotacao, nota: h.nota ?? '' }
    if (data < agora.data || data > maisDias(agora.data, DIAS_ANTES)) return { ...base, fechado: true, motivo: `Pode marcar de hoje até ${DIAS_ANTES} dias.`, horas: [] }
    const enc = (h.encerramentos ?? []).find((e) => e.de <= data && data <= (e.ate || e.de))
    if (enc) return { ...base, fechado: true, motivo: `Encerrada${enc.motivo ? `: ${enc.motivo}` : ''}.`, horas: [] }
    const periodos = h.semana?.[new Date(`${data}T12:00:00Z`).getUTCDay()] ?? []
    if (!periodos.length) return { ...base, fechado: true, motivo: 'A biblioteca está fechada neste dia.', horas: [] }
    const ja = await this.prisma.agendamentoBiblioteca.findMany({ where: { data }, select: { hora: true, pessoas: true, estado: true, canceladoEm: true } })
    const horas = []
    for (const p of periodos) {
      for (let m = minutos(p.abre); m + 60 <= minutos(p.fecha); m += 60) {
        const hora = hhmm(m)
        if (data === agora.data && m <= agora.min + 30) continue
        const ocupados = ja.filter((a) => a.hora === hora && conta(a)).reduce((n, a) => n + a.pessoas, 0)
        horas.push({ hora, livres: Math.max(0, lotacao - ocupados) })
      }
    }
    return { ...base, fechado: false, horas }
  }

  // 8 caracteres sem os que se confundem (0/O, 1/I); tenta outra vez se já existir
  async #codigo() {
    const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    for (let i = 0; i < 10; i++) {
      const c = Array.from({ length: 8 }, () => alfabeto[crypto.randomInt(alfabeto.length)]).join('')
      if (!(await this.prisma.agendamentoBiblioteca.findUnique({ where: { codigo: c } }))) return c
    }
    throw new Conflito('Não foi possível registar o pedido agora. Tente outra vez.')
  }

  async #email(a, assunto, corpo) {
    if (!a.email || !this.correio?.real) return
    await this.correio.enviar({ para: a.email, assunto: `Biblioteca da Escola Superior de Guerra — ${assunto}`, texto: `${corpo}\n\nVisita: ${a.data} às ${a.hora} · ${a.pessoas} pessoa(s)\nCódigo do pedido: ${a.codigo}${this.urlSite ? `\nConsultar ou cancelar: ${this.urlSite.replace(/\/$/, '')}/Biblioteca?codigo=${a.codigo}` : ''}` }).catch(() => {})
  }

  // o pedido do visitante (no site): só para uma hora livre
  async agendar(d) {
    const dados = {
      nome: texto(d.nome, 'nome', 'Nome', { min: 3, max: 150 }), documento: texto(d.documento, 'documento', 'Documento (BI ou passaporte)', { min: 5, max: 40 }).toUpperCase(),
      instituicao: texto(d.instituicao, 'instituicao', 'Instituição', { max: 150 }), contacto: texto(d.contacto, 'contacto', 'Telefone', { min: 9, max: 30 }),
      email: texto(d.email, 'email', 'E-mail', { max: 150 }).toLowerCase(), motivo: texto(d.motivo, 'motivo', 'Motivo da visita', { min: 3, max: 500 }),
      data: String(d.data ?? ''), hora: String(d.hora ?? ''),
    }
    if (dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) throw erro('email', 'E-mail inválido.')
    const pessoas = Number(d.pessoas ?? 1)
    if (!Number.isInteger(pessoas) || pessoas < 1 || pessoas > MAX_PESSOAS) throw erro('pessoas', `Pessoas: de 1 a ${MAX_PESSOAS} (para grupos maiores, contacte a biblioteca).`)
    const disp = await this.disponibilidade(dados.data)
    if (disp.fechado) throw erro('data', disp.motivo)
    const h = disp.horas.find((x) => x.hora === dados.hora)
    if (!h) throw erro('hora', 'Escolha uma das horas disponíveis.')
    if (h.livres < pessoas) throw new Conflito(h.livres ? `Às ${dados.hora} só há ${h.livres} lugar(es). Escolha outra hora.` : `Às ${dados.hora} já não há lugares. Escolha outra hora.`)
    // o mesmo documento não marca duas vezes o mesmo dia
    const repetido = await this.prisma.agendamentoBiblioteca.findFirst({ where: { data: dados.data, documento: dados.documento, canceladoEm: null, estado: { in: ['pendente', 'confirmado'] } } })
    if (repetido) throw new Conflito(`Já tem uma visita marcada para este dia (às ${repetido.hora}).`)
    const a = await this.prisma.agendamentoBiblioteca.create({ data: { ...dados, pessoas, codigo: await this.#codigo() } })
    await this.#email(a, 'pedido recebido', `Olá, ${a.nome}.\n\nRecebemos o seu pedido de visita. A biblioteca vai confirmá-lo; guarde o código para o consultar ou cancelar.`)
    this.tempoReal?.avisar('painel', { tipo: 'biblioteca' })
    return this.#publico(a)
  }

  #publico(a) {
    return { codigo: a.codigo, nome: a.nome, data: a.data, hora: a.hora, pessoas: a.pessoas, motivo: a.motivo, estado: estadoDe(a), estadoTexto: ESTADOS[estadoDe(a)], resposta: a.resposta }
  }

  async #porCodigo(codigo) {
    const c = String(codigo ?? '').trim().toUpperCase()
    const a = /^[A-Z0-9]{8}$/.test(c) && (await this.prisma.agendamentoBiblioteca.findUnique({ where: { codigo: c } }))
    if (!a) throw new NaoEncontrado('Não há nenhum pedido com este código.')
    return a
  }

  async consultar(codigo) {
    return this.#publico(await this.#porCodigo(codigo))
  }

  async cancelar(codigo) {
    const a = await this.#porCodigo(codigo)
    if (['realizado', 'faltou', 'recusado'].includes(a.estado) || a.canceladoEm) throw new Conflito('Este pedido já não se pode cancelar.')
    return this.#publico(await this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { canceladoEm: this.relogio.agora() } }))
  }

  // ---------- painel da biblioteca ----------

  async listar(ctx, { de, ate, estado = '' } = {}) {
    ctx.actor.exigir('biblioteca.ver')
    const hoje = agoraEmLuanda(this.relogio.agora()).data
    const inicio = /^\d{4}-\d{2}-\d{2}$/.test(String(de)) ? de : hoje
    const fim = /^\d{4}-\d{2}-\d{2}$/.test(String(ate)) ? ate : maisDias(inicio, 30)
    const l = await this.prisma.agendamentoBiblioteca.findMany({ where: { data: { gte: inicio, lte: fim } }, orderBy: [{ data: 'asc' }, { hora: 'asc' }], take: 2000 })
    const linhas = l.map((a) => ({ ...a, estado: estadoDe(a), estadoTexto: ESTADOS[estadoDe(a)] })).filter((a) => !estado || a.estado === estado)
    return { de: inicio, ate: fim, hoje, agendamentos: linhas, estados: ESTADOS, porConfirmar: await this.contarPorConfirmar() }
  }

  contarPorConfirmar() {
    return this.prisma.agendamentoBiblioteca.count({ where: { estado: 'pendente', canceladoEm: null } })
  }

  async #doPainel(id) {
    const a = await this.prisma.agendamentoBiblioteca.findUnique({ where: { id: Number(id) } })
    if (!a) throw new NaoEncontrado('Pedido de visita não encontrado.')
    if (a.canceladoEm && !['realizado', 'faltou'].includes(a.estado)) throw new Conflito('O visitante cancelou este pedido.')
    return a
  }

  async decidir(ctx, id, { estado, resposta = '' }) {
    ctx.actor.exigir('biblioteca.gerir')
    if (!['confirmado', 'recusado', 'faltou'].includes(estado)) throw erro('estado', 'Decisão desconhecida.')
    const a = await this.#doPainel(id)
    if (estado === 'recusado' && String(resposta).trim().length < 3) throw erro('resposta', 'Diga ao visitante porque não pode ser (ou proponha outro dia).')
    const g = await this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { estado, resposta: texto(resposta, 'resposta', 'Resposta', { max: 600 }), respondidoEm: this.relogio.agora(), respondidoPor: ctx.actor.nome || '' } })
    if (estado !== 'faltou') await this.#email(g, estado === 'confirmado' ? 'visita confirmada' : 'pedido não aceite', estado === 'confirmado' ? `Olá, ${g.nome}.\n\nA sua visita está confirmada. Traga o documento indicado no pedido.${g.resposta ? `\n\n${g.resposta}` : ''}` : `Olá, ${g.nome}.\n\nNão foi possível aceitar o seu pedido.\n\n${g.resposta}`)
    await this.auditoria.registar(ctx, { acao: `visita_${estado}`, colecao: 'biblioteca', alvoId: g.id, alvoTitulo: `${g.nome} — ${g.data} ${g.hora}` })
    return { ...g, estado: estadoDe(g), estadoTexto: ESTADOS[estadoDe(g)] }
  }

  // o visitante chegou: entra na sala de leitura (como visitante, com o documento do pedido)
  async chegou(ctx, id, { salaId }) {
    ctx.actor.exigir('biblioteca.gerir')
    const a = await this.#doPainel(id)
    if (a.estado === 'realizado') throw new Conflito('Esta visita já foi registada.')
    const v = await this.salas.entrar(ctx, { salaId, nome: a.nome, documento: a.documento, motivo: `Visita marcada${a.pessoas > 1 ? ` (grupo de ${a.pessoas})` : ''}${a.motivo ? ` — ${a.motivo}` : ''}`.slice(0, 120) })
    await this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { estado: 'realizado', respondidoEm: a.respondidoEm ?? this.relogio.agora(), respondidoPor: a.respondidoPor || ctx.actor.nome || '' } })
    return v
  }
}
