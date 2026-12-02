import { Conflito, ErroValidacao, NaoEncontrado } from '../../dominio/comum/erros.js'
import { limparTexto } from '../../dominio/comum/texto.js'
import { exemplarEmprestavel } from '../../dominio/biblioteca/obra.js'
import { TIPOS_LEITOR } from '../../dominio/biblioteca/emprestimo.js'
import { DIAS, HORARIO_PADRAO, estadoHorario, validarHorario } from '../../dominio/biblioteca/horario.js'

/*
  A biblioteca para lá dos empréstimos:
  - leitores da biblioteca sem conta no portal: o pessoal da Escola (efectivo), leitores externos (de outras
    instituições, com cartão e validade) e visitantes (só lêem nas salas); cada um com o seu cartão de leitor;
  - salas de leitura: cada uma com os seus lugares; regista-se a entrada (um leitor do portal, um leitor da
    biblioteca ou um visitante só com o nome e o documento) e a saída; os livros lidos lá dentro (consultas)
    saem da estante para a sala e não se emprestam enquanto lá estão; à saída voltam todos à estante;
  - sugestões de aquisição dos leitores (no portal) e a resposta da biblioteca;
  - inventário: começa-se, lê-se o código de cada exemplar na estante e, no fim, vêem-se os que faltam;
  - relatórios: empréstimos, visitas às salas, obras mais procuradas, leitores por tipo.
*/
const TIPOS_EXTERNOS = ['efectivo', 'externo', 'visitante']
const ESTADOS_SUGESTAO = { pendente: 'Por analisar', aceite: 'Aceite (a adquirir)', adquirida: 'Adquirida', recusada: 'Recusada' }
const erro = (campo, mensagem) => new ErroValidacao(mensagem, { campo })
const texto = (v, campo, rotulo, { min = 0, max = 200 } = {}) => {
  const t = limparTexto(v ?? '')
  if (t.length < min || t.length > max) throw erro(campo, min ? `${rotulo}: entre ${min} e ${max} caracteres.` : `${rotulo}: no máximo ${max} caracteres.`)
  return t
}

function validarLeitor(d, atual = null) {
  const r = {}
  const tem = (k) => d[k] !== undefined || !atual
  if (tem('tipo')) {
    if (!TIPOS_EXTERNOS.includes(d.tipo)) throw erro('tipo', 'Tipo de leitor: pessoal da Escola, externo ou visitante.')
    r.tipo = d.tipo
  }
  if (tem('nome')) r.nome = texto(d.nome, 'nome', 'Nome', { min: 3, max: 150 })
  if (tem('documento')) r.documento = texto(d.documento, 'documento', 'Documento', { max: 40 }).toUpperCase()
  if (tem('nip')) r.nip = texto(d.nip, 'nip', 'NIP', { max: 20 }).replace(/\D/g, '')
  if (tem('instituicao')) r.instituicao = texto(d.instituicao, 'instituicao', 'Unidade ou instituição', { max: 150 })
  if (tem('contacto')) r.contacto = texto(d.contacto, 'contacto', 'Contacto', { max: 40 })
  if (tem('email')) {
    r.email = texto(d.email, 'email', 'E-mail', { max: 150 }).toLowerCase()
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) throw erro('email', 'E-mail inválido.')
  }
  if (tem('validoAte')) {
    const v = d.validoAte ? new Date(d.validoAte) : null
    if (v && Number.isNaN(v.getTime())) throw erro('validoAte', 'Data de validade inválida.')
    r.validoAte = v
  }
  if (d.ativo !== undefined) r.ativo = Boolean(d.ativo)
  if (tem('observacoes')) r.observacoes = texto(d.observacoes, 'observacoes', 'Observações', { max: 500 })
  const tipo = r.tipo ?? atual?.tipo
  if (tipo === 'externo' && !(r.documento ?? atual?.documento)) throw erro('documento', 'O leitor externo precisa do n.º do documento (BI ou passaporte).')
  return r
}

export class ServicoBibliotecaLeitura {
  constructor({ leitura, biblioteca, contas, notificacoes, auditoria, relogio }) {
    Object.assign(this, { leitura, biblioteca, contas, notificacoes, auditoria, relogio })
  }

  // ---------- leitores da biblioteca ----------

  async leitores(ctx, filtros = {}) {
    ctx.actor.exigir('biblioteca.ver')
    const agora = this.relogio.agora()
    const l = await this.leitura.listarLeitores(filtros)
    return Promise.all(l.map(async (x) => {
      const ativos = await this.biblioteca.ativosDoLeitor(x.id, { externo: true })
      return { ...x, caducado: Boolean(x.validoAte && new Date(x.validoAte) < agora), emprestados: ativos.length, atrasados: ativos.filter((e) => e.emAtraso(agora)).length }
    }))
  }

  async leitor(ctx, id) {
    ctx.actor.exigir('biblioteca.ver')
    const l = await this.leitura.leitor(id)
    if (!l) throw new NaoEncontrado('Leitor não encontrado.')
    return l
  }

  async criarLeitor(ctx, dados) {
    ctx.actor.exigir('biblioteca.gerir')
    const limpo = validarLeitor(dados)
    const repetido = await this.leitura.leitorPorDocumento({ documento: limpo.documento, nip: limpo.nip })
    if (repetido) throw new Conflito(`Já existe o leitor ${repetido.nome} (cartão ${repetido.numero}) com este documento ou NIP.`)
    const l = await this.leitura.criarLeitor(limpo)
    await this.auditoria.registar(ctx, { acao: 'criar_leitor_biblioteca', colecao: 'biblioteca', alvoId: l.id, alvoTitulo: `${l.numero} — ${l.nome}` })
    return l
  }

  async editarLeitor(ctx, id, dados) {
    ctx.actor.exigir('biblioteca.gerir')
    const atual = await this.leitor(ctx, id)
    const l = await this.leitura.guardarLeitor(atual.id, validarLeitor(dados, atual))
    await this.auditoria.registar(ctx, { acao: 'editar_leitor_biblioteca', colecao: 'biblioteca', alvoId: l.id, alvoTitulo: `${l.numero} — ${l.nome}` })
    return l
  }

  // uma lista de leitores (do Excel: o efectivo da Escola, uma turma de visitantes…): os que já existem (pelo
  // documento ou NIP) ficam como estão; simular: só diz o que faria
  async importarLeitores(ctx, { linhas = [], tipo = 'efectivo', simular = true } = {}) {
    ctx.actor.exigir('biblioteca.gerir')
    if (!Array.isArray(linhas) || linhas.length > 5000) throw erro('linhas', 'Envie até 5000 linhas.')
    const r = { novos: 0, existentes: 0, erros: [] }
    for (const [i, x] of linhas.entries()) {
      try {
        const limpo = validarLeitor({ tipo: x.tipo || tipo, nome: x.nome, documento: x.documento ?? '', nip: x.nip ?? '', instituicao: x.instituicao ?? '', contacto: x.contacto ?? '', email: x.email ?? '' })
        if ((limpo.documento || limpo.nip) && (await this.leitura.leitorPorDocumento(limpo))) { r.existentes++; continue }
        if (!simular) await this.leitura.criarLeitor(limpo)
        r.novos++
      } catch (e) {
        r.erros.push(`Linha ${i + 2}: ${e.message}`)
      }
    }
    if (!simular) await this.auditoria.registar(ctx, { acao: 'importar_leitores_biblioteca', colecao: 'biblioteca', alvoTitulo: `${r.novos} leitor(es)`, detalhes: { existentes: r.existentes, erros: r.erros.length } })
    return { ...r, simular }
  }

  /*
    O efectivo da Escola vem do Sistema de Pessoal (pedido assinado): cada militar ou civil fica leitor (com o cartão),
    só com a identificação — nome, NIP, posto e unidade; nada de documentos nem contactos (a ficha consulta-se no
    Pessoal). Quem já estava registado à mão (pelo NIP) fica ligado e sem os dados pessoais que tinha. Quem sai da
    Escola fica inactivo (não leva mais livros) e, se ainda tiver livros, fica no registo para o bibliotecário.
  */
  async receberEfectivosDoPessoal(ctx, efectivos) {
    const existentes = new Map((await this.leitura.leitoresDoPessoal()).map((l) => [l.refPessoal, l]))
    const r = { novos: 0, actualizados: 0, sairam: [] }
    for (const e of efectivos) {
      const l = existentes.get(e.ref) ?? (await this.leitura.efectivoSemLigacao(e.nip))
      const dados = { tipo: 'efectivo', nome: e.nome.slice(0, 200), nip: e.nip.slice(0, 40), posto: e.posto.slice(0, 60), instituicao: e.unidade.slice(0, 200), ativo: e.ativo, refPessoal: e.ref }
      if (!l) {
        if (!e.ativo) continue
        await this.leitura.criarLeitor(dados)
        r.novos++
        continue
      }
      const mudou = ['nome', 'nip', 'posto', 'instituicao', 'ativo', 'refPessoal'].some((k) => l[k] !== dados[k]) || l.documento || l.contacto
      if (!mudou) continue
      await this.leitura.guardarLeitor(l.id, { ...dados, documento: '', contacto: '' })
      r.actualizados++
      if (l.ativo && !e.ativo) {
        const livros = await this.biblioteca.ativosDoLeitor(l.id, { externo: true })
        if (livros.length) r.sairam.push({ nome: l.nome, numero: l.numero, livros: livros.map((x) => x.exemplar?.obra?.titulo ?? '') })
      }
    }
    if (r.novos || r.actualizados) {
      await this.auditoria.registar(ctx, { acao: 'efectivo_do_pessoal', colecao: 'biblioteca', alvoTitulo: `${r.novos} novo(s), ${r.actualizados} actualizado(s)`, detalhes: { sairamComLivros: r.sairam } })
    }
    for (const x of r.sairam) {
      await this.auditoria.registar(ctx, { acao: 'saiu_com_livros', colecao: 'biblioteca', alvoTitulo: `${x.nome} (${x.numero}) saiu da Escola com ${x.livros.length} livro(s) por devolver`, detalhes: { livros: x.livros } })
    }
    return { novos: r.novos, actualizados: r.actualizados, sairamComLivros: r.sairam.length }
  }

  // «nada consta»: os livros que uma pessoa ainda tem (pelo Pessoal: o efectivo pela ref; estudantes e docentes pela conta)
  async pendencias({ refs = [], contaIds = [] }) {
    const agora = this.relogio.agora()
    const livros = []
    const porConta = {}
    const juntar = (lista) => lista.map((x) => ({ titulo: x.exemplar?.obra?.titulo ?? '', codigo: x.exemplar?.codigo ?? '', emprestadoEm: x.emprestadoEm, prazo: x.prazo, emAtraso: x.emAtraso(agora) }))
    for (const ref of refs) {
      const l = await this.leitura.leitorPorRef(ref)
      if (l) livros.push(...juntar(await this.biblioteca.ativosDoLeitor(l.id, { externo: true })))
    }
    for (const id of contaIds) {
      const ls = juntar(await this.biblioteca.ativosDoLeitor(id))
      porConta[id] = ls
      livros.push(...ls)
    }
    return { livros, porConta }
  }

  // ---------- salas de leitura ----------

  async salas(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const agora = this.relogio.agora()
    const inicioDia = new Date(agora)
    inicioDia.setHours(0, 0, 0, 0)
    const [salas, presentes, hoje] = await Promise.all([this.leitura.salas({ todas: true }), this.leitura.presentes(), this.leitura.visitasEntre(inicioDia, new Date(agora.getTime() + 60_000))])
    const geral = (await this.leitura.config('horario')) ?? HORARIO_PADRAO
    return {
      salas: salas.map((s) => {
        const ali = presentes.filter((p) => p.salaId === s.id)
        return { ...s, ocupados: ali.length, livres: Math.max(0, s.lugares - ali.length), presentes: ali, livrosEmConsulta: ali.reduce((n, p) => n + p.consultas.filter((c) => !c.fim).length, 0), estado: estadoHorario(s.horario ?? geral, agora) }
      }),
      estado: estadoHorario(geral, agora),
      hoje: { visitas: hoje.length, consultas: hoje.reduce((n, v) => n + v.consultas.length, 0), saidas: hoje.filter((v) => v.saida).length },
      tipos: TIPOS_LEITOR,
    }
  }

  #dadosSala(d, atual = null) {
    const r = {}
    if (d.nome !== undefined || !atual) r.nome = texto(d.nome, 'nome', 'Nome da sala', { min: 2, max: 80 })
    if (d.lugares !== undefined || !atual) {
      const n = Number(d.lugares)
      if (!Number.isInteger(n) || n < 1 || n > 2000) throw erro('lugares', 'Lugares: de 1 a 2000.')
      r.lugares = n
    }
    if (d.descricao !== undefined) r.descricao = texto(d.descricao, 'descricao', 'Descrição', { max: 300 })
    if (d.ativa !== undefined) r.ativa = Boolean(d.ativa)
    if (d.ordem !== undefined) r.ordem = Number(d.ordem) || 0
    // horário próprio da sala (null: o da biblioteca)
    if (d.horario !== undefined) r.horario = d.horario === null ? null : validarHorario(d.horario)
    return r
  }

  async criarSala(ctx, dados) {
    ctx.actor.exigir('biblioteca.gerir')
    const s = await this.leitura.criarSala(this.#dadosSala(dados))
    await this.auditoria.registar(ctx, { acao: 'criar_sala_leitura', colecao: 'biblioteca', alvoId: s.id, alvoTitulo: s.nome })
    return this.salas(ctx)
  }

  async editarSala(ctx, id, dados) {
    ctx.actor.exigir('biblioteca.gerir')
    const s = await this.leitura.sala(id)
    if (!s) throw new NaoEncontrado('Sala não encontrada.')
    await this.leitura.guardarSala(s.id, this.#dadosSala(dados, s))
    return this.salas(ctx)
  }

  /*
    Entrada numa sala: um leitor do portal (contaId), um leitor da biblioteca (leitorId) ou um visitante só com o
    nome e o documento. Não entra duas vezes, nem numa sala cheia ou fechada.
  */
  async entrar(ctx, { salaId, contaId = null, leitorId = null, nome = '', documento = '', motivo = '', lugar = '' }) {
    ctx.actor.exigir('biblioteca.gerir')
    const sala = await this.leitura.sala(salaId)
    if (!sala || !sala.ativa) throw new NaoEncontrado('Sala de leitura não encontrada (ou fechada).')
    let quem
    if (contaId) {
      const c = await this.contas.porId(contaId)
      if (!c) throw new NaoEncontrado('Leitor não encontrado.')
      quem = { contaId: c.id, nome: c.nome, documento: c.numero ?? '', tipo: c.tipo }
    } else if (leitorId) {
      const l = await this.leitura.leitor(leitorId)
      if (!l) throw new NaoEncontrado('Leitor não encontrado.')
      if (!l.ativo) throw new Conflito(`O cartão de ${l.nome} está desactivado.`)
      quem = { leitorId: l.id, nome: l.nome, documento: l.documento || l.nip, tipo: l.tipo }
    } else {
      quem = { nome: texto(nome, 'nome', 'Nome do visitante', { min: 3, max: 150 }), documento: texto(documento, 'documento', 'Documento', { min: 3, max: 40 }).toUpperCase(), tipo: 'visitante' }
    }
    const ja = await this.leitura.presenteDe(quem)
    if (ja) throw new Conflito(`${quem.nome} já está na sala ${ja.sala} (entrou às ${new Date(ja.entrada).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Luanda' })}).`)
    const ocupados = (await this.leitura.presentes()).filter((p) => p.salaId === sala.id).length
    if (ocupados >= sala.lugares) throw new Conflito(`A sala ${sala.nome} está cheia (${sala.lugares} lugares).`)
    const v = await this.leitura.entrar({ salaId: sala.id, ...quem, motivo: texto(motivo, 'motivo', 'Motivo', { max: 120 }), lugar: texto(lugar, 'lugar', 'Lugar', { max: 20 }), entrada: this.relogio.agora(), registadoPor: ctx.actor.nome || '' })
    await this.leitura.recontar(sala.id)
    await this.auditoria.registar(ctx, { acao: 'entrada_sala_leitura', colecao: 'biblioteca', alvoId: v.id, alvoTitulo: `${v.nome} → ${sala.nome}` })
    return v
  }

  async #visitaAberta(id) {
    const v = await this.leitura.visita(id)
    if (!v) throw new NaoEncontrado('Entrada não encontrada.')
    if (v.saida) throw new Conflito(`${v.nome} já saiu da sala.`)
    return v
  }

  async sair(ctx, visitaId) {
    ctx.actor.exigir('biblioteca.gerir')
    const v = await this.#visitaAberta(visitaId)
    const g = await this.leitura.sair(v.id, this.relogio.agora())
    await this.leitura.recontar(v.salaId)
    await this.auditoria.registar(ctx, { acao: 'saida_sala_leitura', colecao: 'biblioteca', alvoId: v.id, alvoTitulo: v.nome, detalhes: { livros: v.consultas.filter((c) => !c.fim).length } })
    return g
  }

  // um livro levado da estante para a sala (pelo código do exemplar)
  async consultar(ctx, visitaId, { codigo }) {
    ctx.actor.exigir('biblioteca.gerir')
    const v = await this.#visitaAberta(visitaId)
    const x = String(codigo ?? '').trim() && (await this.biblioteca.exemplarPorCodigo(codigo))
    if (!x) throw new NaoEncontrado(`Não há nenhum exemplar com o código ${String(codigo ?? '').trim().toUpperCase()}.`)
    if (!exemplarEmprestavel(x)) throw new Conflito(`O exemplar ${x.codigo} está marcado como ${x.estado}.`)
    if (x.emprestimos.length) throw new Conflito(`O exemplar ${x.codigo} está emprestado (fora da biblioteca).`)
    const g = await this.leitura.consultar({ exemplarId: x.id, visitaId: v.id, inicio: this.relogio.agora() })
    return g
  }

  // o livro voltou à estante (pelo id da consulta ou pelo código do exemplar)
  async devolverConsulta(ctx, { consultaId, codigo }) {
    ctx.actor.exigir('biblioteca.gerir')
    let id = consultaId
    if (!id) {
      const x = String(codigo ?? '').trim() && (await this.biblioteca.exemplarPorCodigo(codigo))
      if (!x) throw new NaoEncontrado('Exemplar não encontrado.')
      const c = await this.leitura.consultaAtivaDoExemplar(x.id)
      if (!c) throw new Conflito(`O exemplar ${x.codigo} não está em nenhuma sala.`)
      id = c.id
    }
    await this.leitura.fecharConsulta(Number(id), this.relogio.agora())
    return { ok: true }
  }

  // quem esteve nas salas num dia (ou num período), com os livros que leu
  async visitas(ctx, { de, ate } = {}) {
    ctx.actor.exigir('biblioteca.ver')
    // os dias (AAAA-MM-DD) contam na hora local do servidor, do início do primeiro ao fim do último
    const local = (d, fimDoDia) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? new Date(`${d}T${fimDoDia ? '23:59:59.999' : '00:00:00'}`) : new Date(d))
    const fim = ate ? local(ate, true) : this.relogio.agora()
    const inicio = de ? local(de, false) : new Date(new Date(fim).setHours(0, 0, 0, 0))
    if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) throw erro('de', 'Datas inválidas.')
    return this.leitura.visitasEntre(inicio, new Date(fim.getTime() + 1))
  }

  // ---------- horário (configurado pelo bibliotecário) ----------

  async horario(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const h = (await this.leitura.config('horario')) ?? HORARIO_PADRAO
    return { horario: h, estado: estadoHorario(h, this.relogio.agora()), dias: DIAS }
  }

  async guardarHorario(ctx, dados) {
    ctx.actor.exigir('biblioteca.gerir')
    const h = validarHorario(dados)
    await this.leitura.guardarConfig('horario', h)
    await this.auditoria.registar(ctx, { acao: 'horario_biblioteca', colecao: 'biblioteca', alvoTitulo: 'horário da biblioteca' })
    return this.horario(ctx)
  }

  // ---------- a planta: estantes e prateleiras ----------

  async estantes(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    return this.leitura.estantes()
  }

  async guardarEstante(ctx, id, d) {
    ctx.actor.exigir('biblioteca.gerir')
    const atual = id ? await this.leitura.estante(id) : null
    if (id && !atual) throw new NaoEncontrado('Estante não encontrada.')
    const n = Number(d.prateleiras ?? atual?.prateleiras ?? 5)
    if (!Number.isInteger(n) || n < 1 || n > 30) throw erro('prateleiras', 'Prateleiras: de 1 a 30.')
    const codigo = texto(d.codigo ?? atual?.codigo, 'codigo', 'Código da estante', { min: 1, max: 10 }).toUpperCase()
    if (!/^[A-Z0-9-]+$/.test(codigo)) throw erro('codigo', 'Código da estante: letras e algarismos (ex.: A, B, E01).')
    const e = await this.leitura.guardarEstante(atual?.id ?? null, {
      codigo, prateleiras: n, nome: texto(d.nome ?? atual?.nome, 'nome', 'Nome', { max: 80 }), local: texto(d.local ?? atual?.local, 'local', 'Onde fica', { max: 80 }),
      assuntos: texto(d.assuntos ?? atual?.assuntos, 'assuntos', 'Assuntos', { max: 120 }), ordem: Number(d.ordem ?? atual?.ordem ?? 0) || 0,
    })
    await this.auditoria.registar(ctx, { acao: id ? 'editar_estante' : 'criar_estante', colecao: 'biblioteca', alvoId: e.id, alvoTitulo: `Estante ${e.codigo}` })
    return this.leitura.estantes()
  }

  /*
    Arrumar os livros nas prateleiras (catalogar a localização): numa estante, escolhe-se a prateleira e lê-se (ou
    escreve-se) o n.º de tombo de cada exemplar, ou procura-se pelo título; o exemplar fica fixado nessa estante e
    prateleira (o portal diz ao leitor onde está). Tirar = deixa de ter lugar.
  */
  async exemplaresDaEstante(ctx, id) {
    ctx.actor.exigir('biblioteca.ver')
    const e = await this.leitura.estante(id)
    if (!e) throw new NaoEncontrado('Estante não encontrada.')
    return { estante: e, exemplares: await this.leitura.exemplaresDaEstante(e.id) }
  }

  async procurarExemplares(ctx, q) {
    ctx.actor.exigir('biblioteca.ver')
    return String(q ?? '').trim().length < 2 ? [] : this.leitura.procurarExemplares(q)
  }

  async arrumar(ctx, id, { codigo, exemplarId, prateleira, tirar = false }) {
    ctx.actor.exigir('biblioteca.gerir')
    const e = await this.leitura.estante(id)
    if (!e) throw new NaoEncontrado('Estante não encontrada.')
    const x = exemplarId ? (await this.biblioteca.exemplar(exemplarId)) : await this.leitura.exemplarPorCodigo(codigo ?? '')
    if (!x) throw new NaoEncontrado(`Não há nenhum exemplar com o n.º de tombo «${String(codigo ?? '').trim()}».`)
    if (tirar) {
      if (x.estanteId !== e.id) throw new Conflito('Esse exemplar não está nesta estante.')
      await this.leitura.arrumar(x.id, null, '')
    } else {
      const p = Number(prateleira)
      if (!Number.isInteger(p) || p < 1 || p > e.prateleiras) throw erro('prateleira', `Prateleira: de 1 a ${e.prateleiras}.`)
      await this.leitura.arrumar(x.id, e.id, String(p))
    }
    await this.auditoria.registar(ctx, { acao: tirar ? 'tirar_da_prateleira' : 'arrumar_na_prateleira', colecao: 'biblioteca', alvoId: x.obraId, alvoTitulo: `${x.codigo} — Estante ${e.codigo}${tirar ? '' : `, prateleira ${prateleira}`}` })
    return this.exemplaresDaEstante(ctx, e.id)
  }

  async apagarEstante(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const e = await this.leitura.estante(id)
    if (!e) throw new NaoEncontrado('Estante não encontrada.')
    if (e.exemplares) throw new Conflito(`A estante ${e.codigo} tem ${e.exemplares} exemplar(es): mude-os primeiro para outra estante.`)
    await this.leitura.apagarEstante(e.id)
    return this.leitura.estantes()
  }

  /*
    No portal (o que é público, sem nomes): o horário e se está aberta agora, e as salas com os lugares livres.
    No servidor online os números chegam do sistema da biblioteca (replicação).
  */
  async espacoPortal() {
    const agora = this.relogio.agora()
    const geral = (await this.leitura.config('horario')) ?? HORARIO_PADRAO
    const salas = (await this.leitura.salas()).map((s) => ({ id: s.id, nome: s.nome, descricao: s.descricao, lugares: s.lugares, ocupados: s.ocupadosPortal, livres: Math.max(0, s.lugares - s.ocupadosPortal), horario: s.horario, estado: estadoHorario(s.horario ?? geral, agora) }))
    return { horario: geral, estado: estadoHorario(geral, agora), dias: DIAS, salas }
  }

  // ---------- sugestões de aquisição ----------

  async sugerir(ctx, d) {
    const s = await this.leitura.sugerir({
      contaId: ctx.conta.id, nome: ctx.conta.nome,
      titulo: texto(d.titulo, 'titulo', 'Título', { min: 2, max: 300 }), autores: texto(d.autores, 'autores', 'Autores', { max: 300 }),
      isbn: texto(d.isbn, 'isbn', 'ISBN', { max: 20 }).replace(/[\s-]/g, ''), motivo: texto(d.motivo, 'motivo', 'Porquê', { max: 1000 }),
    })
    return s
  }

  minhasSugestoes(ctx) {
    return this.leitura.sugestoesDe(ctx.conta.id)
  }

  async sugestoes(ctx, { estado = '' } = {}) {
    ctx.actor.exigir('biblioteca.ver')
    return { sugestoes: await this.leitura.sugestoes({ estado }), estados: ESTADOS_SUGESTAO }
  }

  async responderSugestao(ctx, id, { estado, resposta = '' }) {
    ctx.actor.exigir('biblioteca.gerir')
    const s = await this.leitura.sugestao(id)
    if (!s) throw new NaoEncontrado('Sugestão não encontrada.')
    if (!ESTADOS_SUGESTAO[estado]) throw erro('estado', 'Estado desconhecido.')
    const g = await this.leitura.responderSugestao(s.id, { estado, resposta: texto(resposta, 'resposta', 'Resposta', { max: 1000 }), respondidaEm: this.relogio.agora() })
    if (s.contaId) {
      await this.notificacoes?.notificar([s.contaId], { tipo: 'biblioteca', titulo: `Biblioteca: «${s.titulo}» — ${ESTADOS_SUGESTAO[estado].toLowerCase()}`, texto: g.resposta || 'A biblioteca respondeu à sua sugestão de compra.', ligacao: '/biblioteca' })
    }
    await this.auditoria.registar(ctx, { acao: 'responder_sugestao_biblioteca', colecao: 'biblioteca', alvoId: s.id, alvoTitulo: s.titulo, detalhes: { estado } })
    return g
  }

  // ---------- inventário ----------

  async inventario(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const [aberto, anteriores, exemplares] = await Promise.all([this.leitura.inventarioAberto(), this.leitura.inventarios(), this.leitura.exemplaresDoInventario()])
    if (!aberto) return { aberto: null, anteriores, total: exemplares.length }
    const desde = new Date(aberto.inicio)
    const linhas = exemplares.map((x) => ({
      id: x.id, codigo: x.codigo, estado: x.estado, localizacao: x.localizacao, obra: x.obra,
      situacao: x.verificadoEm && new Date(x.verificadoEm) >= desde ? 'visto' : x.emprestimos.length ? 'emprestado' : x.consultas.length ? 'em_consulta' : x.estado === 'perdido' ? 'perdido' : 'por_ver',
    }))
    const conta = (s) => linhas.filter((l) => l.situacao === s).length
    return {
      aberto, anteriores, total: linhas.length,
      vistos: conta('visto'), emprestados: conta('emprestado'), emConsulta: conta('em_consulta'), perdidos: conta('perdido'),
      porVer: linhas.filter((l) => l.situacao === 'por_ver'),
    }
  }

  async iniciarInventario(ctx, { notas = '' } = {}) {
    ctx.actor.exigir('biblioteca.gerir')
    if (await this.leitura.inventarioAberto()) throw new Conflito('Já há um inventário a decorrer.')
    await this.leitura.abrirInventario({ inicio: this.relogio.agora(), por: ctx.actor.nome || '', notas: texto(notas, 'notas', 'Notas', { max: 300 }) })
    await this.auditoria.registar(ctx, { acao: 'iniciar_inventario_biblioteca', colecao: 'biblioteca', alvoTitulo: 'inventário' })
    return this.inventario(ctx)
  }

  // o código lido na estante
  async verificar(ctx, { codigo }) {
    ctx.actor.exigir('biblioteca.gerir')
    if (!(await this.leitura.inventarioAberto())) throw new Conflito('Comece primeiro o inventário.')
    const x = String(codigo ?? '').trim() && (await this.biblioteca.exemplarPorCodigo(codigo))
    if (!x) throw new NaoEncontrado(`Não há nenhum exemplar com o código ${String(codigo ?? '').trim().toUpperCase()}.`)
    await this.leitura.verificarExemplar(x.id, this.relogio.agora())
    return { codigo: x.codigo, titulo: x.obra.titulo, estado: x.estado, localizacao: x.localizacao }
  }

  // fecha o inventário; com marcarPerdidos, os que não se viram (e não estão emprestados nem em consulta) ficam «perdido»
  async terminarInventario(ctx, { marcarPerdidos = false } = {}) {
    ctx.actor.exigir('biblioteca.gerir')
    const aberto = await this.leitura.inventarioAberto()
    if (!aberto) throw new Conflito('Não há inventário a decorrer.')
    const estado = await this.inventario(ctx)
    if (marcarPerdidos && estado.porVer.length) await this.leitura.marcarPerdidos(estado.porVer.map((x) => x.id))
    await this.leitura.fecharInventario(aberto.id, { fim: this.relogio.agora(), notas: `${aberto.notas ? `${aberto.notas} · ` : ''}${estado.vistos} vistos de ${estado.total}; ${estado.porVer.length} por encontrar${marcarPerdidos ? ' (marcados como perdidos)' : ''}` })
    await this.auditoria.registar(ctx, { acao: 'terminar_inventario_biblioteca', colecao: 'biblioteca', alvoTitulo: 'inventário', detalhes: { vistos: estado.vistos, porEncontrar: estado.porVer.length, marcarPerdidos } })
    return this.inventario(ctx)
  }

  // ---------- relatórios ----------

  async relatorio(ctx, { de, ate } = {}) {
    ctx.actor.exigir('biblioteca.ver')
    const agora = this.relogio.agora()
    const fim = ate ? new Date(`${ate}T23:59:59`) : agora
    const inicio = de ? new Date(`${de}T00:00:00`) : new Date(fim.getTime() - 30 * 86_400_000)
    if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime()) || inicio > fim) throw erro('de', 'Período inválido.')
    const [n, acervo] = await Promise.all([this.leitura.numeros(inicio, new Date(fim.getTime() + 1)), this.leitura.acervo()])
    const mes = (d) => new Date(d).toISOString().slice(0, 7)
    const contar = (l, f) => l.reduce((m, x) => { const k = f(x); m[k] = (m[k] ?? 0) + 1; return m }, {})
    const topo = (l) => Object.values(l.reduce((m, x) => {
      const o = x.exemplar?.obra
      if (o) (m[o.id] ??= { id: o.id, titulo: o.titulo, autores: o.autores, vezes: 0 }).vezes++
      return m
    }, {})).sort((a, b) => b.vezes - a.vezes).slice(0, 10)
    const horas = n.visitas.filter((v) => v.saida).map((v) => (new Date(v.saida) - new Date(v.entrada)) / 3_600_000)
    return {
      periodo: { de: inicio.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10) },
      acervo,
      emprestimos: {
        total: n.emprestimos.length,
        porMes: contar(n.emprestimos, (e) => mes(e.emprestadoEm)),
        porTipoLeitor: contar(n.emprestimos, (e) => e.conta?.tipo ?? e.leitorExt?.tipo ?? 'outro'),
        devolvidos: n.devolucoes.length, devolvidosComAtraso: n.devolucoes.filter((d) => new Date(d.devolvidoEm) > new Date(d.prazo)).length,
        maisEmprestadas: topo(n.emprestimos),
      },
      salas: {
        visitas: n.visitas.length,
        porSala: contar(n.visitas, (v) => v.sala?.nome ?? '—'),
        porTipoLeitor: contar(n.visitas, (v) => v.tipo),
        porDiaSemana: contar(n.visitas, (v) => new Date(v.entrada).getDay()),
        porHora: contar(n.visitas, (v) => new Date(v.entrada).getHours()),
        horasMedias: horas.length ? Math.round((horas.reduce((s, h) => s + h, 0) / horas.length) * 10) / 10 : null,
        consultas: n.consultas.length, maisConsultadas: topo(n.consultas),
      },
      novos: { leitores: n.leitoresNovos, obras: n.obrasNovas, exemplares: n.exemplaresNovos },
      tipos: TIPOS_LEITOR,
    }
  }
}
