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
  - o visitante diz que livros quer consultar (do catálogo do site ou escritos) e quem é (estudante, docente,
    investigador, outro); o estudante envia a credencial (PDF ou fotografia), que vai com o pedido ao Comandante;
  - quem já visitou escreve o BI e o site preenche o nome e a instituição da última visita (o telefone e o e-mail só
    aparecem escondidos, para não se mostrarem os dados de ninguém a quem só sabe o número do BI);
  - o bibliotecário verifica se a biblioteca os tem (o sistema procura-os no catálogo) e encaminha ao Comandante,
    com o seu parecer; o Comandante defere ou indefere em «Por aprovar» (indeferir leva o motivo);
  - a resposta vai ao visitante (por e-mail, se o deixou, e no site com o código); no dia, «chegou» regista a
    entrada na sala de leitura (só das visitas deferidas), ou «faltou».
*/
const ESTADOS = { pendente: 'Recebido (a biblioteca está a verificar)', encaminhado: 'Em apreciação pelo Comandante', confirmado: 'Deferida', recusado: 'Indeferida', realizado: 'Realizada', faltou: 'Faltou', cancelado: 'Cancelada pelo visitante' }
export const TIPOS_VISITANTE = { estudante: 'Estudante', docente: 'Docente ou formador', investigador: 'Investigador', outro: 'Outro' }
const TIPOS_CREDENCIAL = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const MAX_CREDENCIAL = 8 * 1024 * 1024
// «923456789» → «92•••••89»; «ana.silva@x.ao» → «an•••@x.ao»
const esconder = (v) => (v.length > 4 ? `${v.slice(0, 2)}${'•'.repeat(Math.max(3, v.length - 4))}${v.slice(-2)}` : '')
const esconderEmail = (v) => { const [u, d] = v.split('@'); return d ? `${u.slice(0, 2)}•••@${d}` : '' }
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
const conta = (a) => !['recusado', 'cancelado', 'faltou'].includes(estadoDe(a))

export class ServicoAgendamentos {
  constructor({ prisma, leitura, biblioteca, salas, correio, auditoria, relogio, tempoReal, urlSite = '', academico = null, privados = null, avisos = null }) {
    // avisos: os avisos à equipa da biblioteca (só onde está a biblioteca; no servidor online não há a quem avisar)
    Object.assign(this, { prisma, leitura, biblioteca, salas, correio, auditoria, relogio, tempoReal, urlSite, academico, privados, avisos })
  }

  // ---------- avisos à equipa: cada pedido novo, mesmo com o sistema fechado ----------

  // os endereços de e-mail da biblioteca que recebem os pedidos novos (vazio = as contas da biblioteca)
  async configAvisos(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const c = (await this.leitura.config('avisos')) ?? {}
    return { emails: Array.isArray(c.emails) ? c.emails : [] }
  }

  async guardarConfigAvisos(ctx, { emails = [] }) {
    ctx.actor.exigir('biblioteca.gerir')
    const lista = [...new Set((Array.isArray(emails) ? emails : String(emails).split(/[,;\s]+/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean))]
    if (lista.length > 5) throw erro('emails', 'No máximo 5 endereços.')
    for (const e of lista) if (e.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw erro('emails', `E-mail inválido: ${e}`)
    await this.leitura.guardarConfig('avisos', { emails: lista })
    await this.auditoria.registar(ctx, { acao: 'avisos_biblioteca', colecao: 'biblioteca', alvoTitulo: 'avisos dos pedidos de visita' })
    return this.configAvisos(ctx)
  }

  async #avisarNovo(a) {
    if (!this.avisos) return null
    const c = (await this.leitura.config('avisos').catch(() => null)) ?? {}
    const dia = a.data.split('-').reverse().join('/')
    const quem = [TIPOS_VISITANTE[a.tipo], a.instituicao].filter(Boolean).join(' · ')
    return this.avisos.avisar({
      permissao: 'biblioteca.gerir',
      titulo: 'Novo pedido de visita à biblioteca',
      texto: `${a.nome}${quem ? ` (${quem})` : ''} — ${dia} às ${a.hora} · ${a.pessoas} pessoa(s)`,
      assunto: `Novo pedido de visita à biblioteca: ${a.nome}, ${dia} às ${a.hora}`,
      ligacao: '/biblioteca/visitas',
      emails: Array.isArray(c.emails) ? c.emails : [],
    })
  }

  /*
    Um pedido feito no site chegou pela troca com o servidor online: avisa a equipa e as páginas abertas.
    Só os pedidos por verificar e recentes (a primeira troca de uma instalação nova traz os antigos: não avisam).
  */
  async recebido(d) {
    const a = d?.codigo ? await this.prisma.agendamentoBiblioteca.findUnique({ where: { codigo: String(d.codigo) } }) : null
    if (!a) return null
    this.tempoReal?.avisar('painel', { tipo: 'biblioteca' })
    const recente = this.relogio.agora().getTime() - new Date(a.criadoEm).getTime() < 24 * 3600 * 1000
    if (a.estado !== 'pendente' || a.canceladoEm || !recente) return null
    return this.#avisarNovo(a)
  }

  contarPorVerificar(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    return this.contarPorConfirmar()
  }

  // a credencial do estudante (PDF ou fotografia, até 8 MB): fica na pasta privada, como os outros ficheiros
  async #guardarCredencial(f) {
    if (!f) return null
    if (!TIPOS_CREDENCIAL.includes(f.tipo) || f.tamanho > MAX_CREDENCIAL || (this.privados && !this.privados.confirmarTipo(f.caminho, f.tipo))) {
      throw erro('credencial', 'A credencial tem de ser um PDF ou uma fotografia (JPG, PNG), até 8 MB.')
    }
    if (!this.academico || !this.privados) throw erro('credencial', 'Este servidor não recebe ficheiros.')
    const id = f.caminho.split(/[\\/]/).pop().split('.')[0]
    await this.academico.criarFicheiro({ id, caminho: this.privados.relativo(f.caminho), nome: f.nome || 'credencial', tipo: f.tipo, tamanho: f.tamanho })
    return id
  }

  // quem já visitou: o nome, a instituição e o tipo da última visita com este documento; o telefone e o e-mail escondidos
  async visitante(documento) {
    const doc = limparTexto(documento ?? '').toUpperCase()
    if (doc.length < 5) return { encontrado: false }
    const a = await this.prisma.agendamentoBiblioteca.findFirst({ where: { documento: doc }, orderBy: { id: 'desc' } })
    if (!a) return { encontrado: false }
    return { encontrado: true, nome: a.nome, instituicao: a.instituicao, tipo: a.tipo, contacto: esconder(a.contacto), email: a.email ? esconderEmail(a.email) : '' }
  }

  // o ficheiro da credencial (para o bibliotecário e para o Comandante)
  async credencial(ctx, id) {
    if (!ctx.actor.pode('biblioteca.ver') && !ctx.actor.pode('publicacoes.aprovar')) ctx.actor.exigir('biblioteca.ver')
    const a = await this.prisma.agendamentoBiblioteca.findUnique({ where: { id: Number(id) } })
    if (!a?.credencialId) throw new NaoEncontrado('Este pedido não tem credencial.')
    const f = await this.prisma.ficheiro.findUnique({ where: { id: a.credencialId } })
    if (!f) throw new NaoEncontrado('A credencial ainda não chegou a este sistema. Tente daqui a pouco.')
    return { caminho: this.privados.absoluto(f.caminho), nome: f.nome, tipo: f.tipo }
  }

  // os livros pedidos: os do catálogo (só os que estão no site) pelo id, os outros pelo título escrito
  async #livros(lista) {
    if (!Array.isArray(lista)) return []
    if (lista.length > 10) throw erro('livros', 'No máximo 10 livros por visita.')
    const r = []
    for (const x of lista) {
      const obraId = Number(x?.obraId) || null
      if (obraId) {
        const o = await this.biblioteca.obra(obraId)
        if (!o || o.portal !== 'aprovado') throw erro('livros', 'Um dos livros escolhidos já não está no catálogo.')
        r.push({ obraId: o.id, titulo: o.titulo, autores: o.autores.join('; '), cota: o.cota })
      } else {
        const titulo = texto(x?.titulo, 'livros', 'Título do livro', { min: 2, max: 200 })
        r.push({ obraId: null, titulo })
      }
    }
    return r
  }

  // o que a biblioteca tem de cada livro pedido: a obra do catálogo e os exemplares disponíveis
  async #verificar(livros) {
    const r = []
    for (const l of livros ?? []) {
      const o = l.obraId ? await this.biblioteca.obra(l.obraId) : (await this.biblioteca.pesquisarObras({ q: l.titulo, limite: 1 }))[0]
      const ex = (o?.exemplares ?? []).filter((x) => !['perdido', 'abatido'].includes(x.estado))
      const livres = ex.filter((x) => !x.emprestimo && !x.emConsulta).length
      r.push({ titulo: l.titulo, obraId: o?.id ?? null, encontrado: o?.titulo ?? null, exemplares: ex.length, disponiveis: livres, digital: Boolean(o?.ficheiroId) })
    }
    return r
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
  // o mês inteiro (para o calendário): cada dia aberto ou fechado e os lugares livres que ainda há
  async mes(mes) {
    if (!/^\d{4}-\d{2}$/.test(String(mes))) throw erro('mes', 'Mês inválido.')
    const [a, m] = mes.split('-').map(Number)
    const dias = new Date(Date.UTC(a, m, 0)).getUTCDate()
    const r = []
    for (let d = 1; d <= dias; d++) {
      const data = `${mes}-${String(d).padStart(2, '0')}`
      const x = await this.disponibilidade(data)
      r.push({ data, fechado: x.fechado, motivo: x.fechado ? x.motivo : '', horas: x.horas.length, livres: x.horas.reduce((n, h) => n + h.livres, 0), lotacao: x.lotacao })
    }
    return { mes, dias: r }
  }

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
  async agendar(d, credencial = null) {
    try {
      return await this.#agendar(d, credencial)
    } catch (e) {
      if (credencial?.caminho) this.privados?.apagar(credencial.caminho)
      throw e
    }
  }

  async #agendar(d, credencial) {
    const tipo = String(d.tipo ?? '')
    if (tipo && !TIPOS_VISITANTE[tipo]) throw erro('tipo', 'Escolha quem é: estudante, docente, investigador ou outro.')
    if (tipo === 'estudante' && !credencial) throw erro('credencial', 'Os estudantes enviam a credencial da instituição (PDF ou fotografia).')
    const dados = {
      tipo,
      nome: texto(d.nome, 'nome', 'Nome', { min: 3, max: 150 }), documento: texto(d.documento, 'documento', 'Documento (BI ou passaporte)', { min: 5, max: 40 }).toUpperCase(),
      instituicao: texto(d.instituicao, 'instituicao', 'Instituição', { max: 150 }), contacto: texto(d.contacto, 'contacto', 'Telefone', { min: 9, max: 30 }),
      email: texto(d.email, 'email', 'E-mail', { max: 150 }).toLowerCase(), motivo: texto(d.motivo, 'motivo', 'Motivo da visita', { min: 3, max: 500 }),
      data: String(d.data ?? ''), hora: String(d.hora ?? ''),
      livros: await this.#livros(d.livros),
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
    const repetido = await this.prisma.agendamentoBiblioteca.findFirst({ where: { data: dados.data, documento: dados.documento, canceladoEm: null, estado: { in: ['pendente', 'encaminhado', 'confirmado'] } } })
    if (repetido) throw new Conflito(`Já tem uma visita marcada para este dia (às ${repetido.hora}).`)
    const credencialId = await this.#guardarCredencial(credencial)
    const a = await this.prisma.agendamentoBiblioteca.create({ data: { ...dados, pessoas, credencialId, codigo: await this.#codigo() } })
    await this.#email(a, 'pedido recebido', `Olá, ${a.nome}.\n\nRecebemos o seu pedido de visita. A biblioteca verifica os livros pedidos e o Comandante da Escola decide; guarde o código para consultar a resposta ou cancelar.`)
    this.tempoReal?.avisar('painel', { tipo: 'biblioteca' })
    // o aviso não atrasa a resposta ao visitante
    this.#avisarNovo(a).catch(() => {})
    return this.#publico(a)
  }

  #publico(a) {
    return { codigo: a.codigo, nome: a.nome, data: a.data, hora: a.hora, pessoas: a.pessoas, motivo: a.motivo, livros: (a.livros ?? []).map((l) => l.titulo), estado: estadoDe(a), estadoTexto: ESTADOS[estadoDe(a)], resposta: a.resposta }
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
    await this.auditoria?.registar({ actor: { id: null, nome: `Visitante (${a.codigo})` } }, { acao: 'visita_cancelada', colecao: 'biblioteca', alvoId: a.id, alvoTitulo: `${a.nome} — ${a.data} ${a.hora}` }).catch(() => {})
    return this.#publico(await this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { canceladoEm: this.relogio.agora() } }))
  }

  // ---------- painel da biblioteca ----------

  async listar(ctx, { de, ate, estado = '' } = {}) {
    ctx.actor.exigir('biblioteca.ver')
    const hoje = agoraEmLuanda(this.relogio.agora()).data
    const inicio = /^\d{4}-\d{2}-\d{2}$/.test(String(de)) ? de : hoje
    const fim = /^\d{4}-\d{2}-\d{2}$/.test(String(ate)) ? ate : maisDias(inicio, 30)
    const l = await this.prisma.agendamentoBiblioteca.findMany({ where: { data: { gte: inicio, lte: fim } }, orderBy: [{ data: 'asc' }, { hora: 'asc' }], take: 2000 })
    const linhas = []
    for (const a of l) {
      const e = estadoDe(a)
      if (estado && e !== estado) continue
      linhas.push({ ...a, tipoTexto: TIPOS_VISITANTE[a.tipo] ?? '', temCredencial: Boolean(a.credencialId), estado: e, estadoTexto: ESTADOS[e], verificacao: e === 'pendente' ? await this.#verificar(a.livros) : a.livrosVerificados })
    }
    return { de: inicio, ate: fim, hoje, agendamentos: linhas, estados: ESTADOS, tipos: TIPOS_VISITANTE, porVerificar: await this.contarPorConfirmar() }
  }

  contarPorConfirmar() {
    return this.prisma.agendamentoBiblioteca.count({ where: { estado: 'pendente', canceladoEm: null } })
  }

  contarEncaminhadas() {
    return this.prisma.agendamentoBiblioteca.count({ where: { estado: 'encaminhado', canceladoEm: null } })
  }

  async #doPainel(id) {
    const a = await this.prisma.agendamentoBiblioteca.findUnique({ where: { id: Number(id) } })
    if (!a) throw new NaoEncontrado('Pedido de visita não encontrado.')
    if (a.canceladoEm && !['realizado', 'faltou'].includes(a.estado)) throw new Conflito('O visitante cancelou este pedido.')
    return a
  }

  // o bibliotecário verificou os livros: encaminha ao Comandante com o parecer
  async encaminhar(ctx, id, { parecer = '', livros } = {}) {
    ctx.actor.exigir('biblioteca.gerir')
    const a = await this.#doPainel(id)
    if (a.estado !== 'pendente') throw new Conflito('Este pedido já foi encaminhado.')
    const verificados = Array.isArray(livros) ? livros.slice(0, 10).map((l) => ({ titulo: texto(l?.titulo, 'livros', 'Título', { max: 200 }), temos: Boolean(l?.temos), nota: texto(l?.nota, 'livros', 'Nota', { max: 200 }) })) : (await this.#verificar(a.livros)).map((v) => ({ titulo: v.titulo, temos: v.disponiveis > 0, nota: v.encontrado ? `${v.disponiveis} de ${v.exemplares} disponível(eis)` : 'não está no catálogo' }))
    const g = await this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { estado: 'encaminhado', livrosVerificados: verificados, parecer: texto(parecer, 'parecer', 'Parecer', { max: 800 }), encaminhadoPor: ctx.actor.nome || '', encaminhadoEm: this.relogio.agora() } })
    await this.auditoria.registar(ctx, { acao: 'visita_encaminhada', colecao: 'biblioteca', alvoId: g.id, alvoTitulo: `${g.nome} — ${g.data} ${g.hora}` })
    return { ...g, estado: estadoDe(g), estadoTexto: ESTADOS[estadoDe(g)] }
  }

  // o visitante não veio
  async faltou(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const a = await this.#doPainel(id)
    if (a.estado !== 'confirmado') throw new Conflito('Só uma visita deferida pode ficar como «faltou».')
    return this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { estado: 'faltou' } })
  }

  // ---------- o Comandante: defere ou indefere (em «Por aprovar») ----------

  async paraAprovar(ctx) {
    if (!ctx.actor.pode('publicacoes.aprovar')) return []
    const l = await this.prisma.agendamentoBiblioteca.findMany({ where: { estado: 'encaminhado', canceladoEm: null }, orderBy: { encaminhadoEm: 'asc' } })
    return l.map((a) => ({
      colecao: 'visitas_biblioteca', id: String(a.id), titulo: `${a.nome} — ${a.data} às ${a.hora}`, pedidoPor: a.encaminhadoPor, pedidoEm: a.encaminhadoEm?.toISOString?.() ?? a.encaminhadoEm,
      resumo: [`${TIPOS_VISITANTE[a.tipo] ? `${TIPOS_VISITANTE[a.tipo]} · ` : ''}${a.pessoas} pessoa(s)${a.instituicao ? ` · ${a.instituicao}` : ''} · ${a.documento}`, `Motivo: ${a.motivo}`,
        a.credencialId && 'Credencial do estudante: anexada (abrir em baixo).',
        ...(a.livrosVerificados ?? []).map((l) => `• ${l.titulo}: ${l.temos ? 'temos' : 'não temos'}${l.nota ? ` (${l.nota})` : ''}`),
        a.parecer && `Parecer da biblioteca: ${a.parecer}`].filter(Boolean).join('\n'),
      ligacao: '/biblioteca/visitas',
      anexos: a.credencialId ? [{ nome: 'Credencial do estudante', caminho: `/biblioteca/agendamentos/${a.id}/credencial` }] : [],
    }))
  }

  contarParaAprovar(ctx) {
    return ctx.actor.pode('publicacoes.aprovar') ? this.prisma.agendamentoBiblioteca.count({ where: { estado: 'encaminhado', canceladoEm: null } }) : 0
  }

  async decidirComandante(ctx, id, { decisao, motivo = '' }) {
    ctx.actor.exigir('publicacoes.aprovar')
    const a = await this.#doPainel(id)
    if (a.estado !== 'encaminhado') throw new Conflito('Este pedido já não está à espera de decisão.')
    const deferir = decisao === 'aprovar'
    const g = await this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { estado: deferir ? 'confirmado' : 'recusado', resposta: texto(motivo, 'motivo', 'Resposta', { max: 600 }), respondidoEm: this.relogio.agora(), respondidoPor: ctx.actor.nome || '' } })
    await this.#email(g, deferir ? 'visita deferida' : 'visita indeferida', deferir ? `Olá, ${g.nome}.\n\nA sua visita à biblioteca foi deferida. Apresente-se no balcão com o documento indicado no pedido.${g.resposta ? `\n\n${g.resposta}` : ''}` : `Olá, ${g.nome}.\n\nO seu pedido de visita não foi deferido.${g.resposta ? `\n\n${g.resposta}` : ''}`)
    await this.auditoria.registar(ctx, { acao: deferir ? 'visita_deferida' : 'visita_indeferida', colecao: 'biblioteca', alvoId: g.id, alvoTitulo: `${g.nome} — ${g.data} ${g.hora}`, detalhes: deferir ? undefined : { motivo } })
    return g
  }

  // o visitante chegou: entra na sala de leitura (como visitante, com o documento do pedido)
  async chegou(ctx, id, { salaId }) {
    ctx.actor.exigir('biblioteca.gerir')
    const a = await this.#doPainel(id)
    if (a.estado === 'realizado') throw new Conflito('Esta visita já foi registada.')
    if (a.estado !== 'confirmado') throw new Conflito('A visita ainda não foi deferida pelo Comandante.')
    const v = await this.salas.entrar(ctx, { salaId, nome: a.nome, documento: a.documento, motivo: `Visita marcada${a.pessoas > 1 ? ` (grupo de ${a.pessoas})` : ''}${a.motivo ? ` — ${a.motivo}` : ''}`.slice(0, 120) })
    await this.prisma.agendamentoBiblioteca.update({ where: { id: a.id }, data: { estado: 'realizado', respondidoEm: a.respondidoEm ?? this.relogio.agora(), respondidoPor: a.respondidoPor || ctx.actor.nome || '' } })
    return v
  }
}
