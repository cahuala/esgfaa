import { Conflito, ErroValidacao, NaoEncontrado } from '../../dominio/comum/erros.js'
import { exemplarEmprestavel } from '../../dominio/biblioteca/obra.js'
import { REGRAS_EMPRESTIMO, prazoPara, verificarLeitor } from '../../dominio/biblioteca/emprestimo.js'
import { REGRAS_RESERVA, verificarReserva } from '../../dominio/biblioteca/reserva.js'

const dia = (d) => new Date(d).toLocaleDateString('pt-PT', { timeZone: 'Africa/Luanda' })

/*
  Circulação: empréstimos ao balcão (código do exemplar + leitor), devoluções, renovações
  (no balcão ou pelo próprio leitor no portal) e aviso a quem está em atraso. O leitor é uma conta do portal
  (estudante, docente) ou um leitor da biblioteca (pessoal da Escola, externo; os visitantes só lêem nas salas).
  Todos os dias: lembrete 2 dias antes do prazo e aviso a quem está em atraso (no portal e por e-mail).
*/
export class ServicoCirculacao {
  constructor({ biblioteca, leitura, contas, notificacoes, correio, auditoria, relogio, fichasPessoal = null }) {
    Object.assign(this, { biblioteca, leitura, contas, notificacoes, correio, auditoria, relogio, fichasPessoal })
  }

  // o leitor de um empréstimo: { externo: true } é um leitor da biblioteca
  async #leitorPara({ contaId, leitorId }) {
    if (leitorId) {
      const l = await this.leitura?.leitor(leitorId)
      if (!l) throw new NaoEncontrado('Leitor não encontrado.')
      return { ...l, externo: true }
    }
    const c = contaId && (await this.contas.porId(contaId))
    if (!c) throw new NaoEncontrado('Leitor não encontrado.')
    return c
  }

  #comEstado(e, agora = this.relogio.agora(), tipoLeitor = e.leitor?.tipo) {
    return { ...e, ativo: e.ativo, emAtraso: e.emAtraso(agora), diasAtraso: e.diasAtraso(agora), podeRenovar: e.podeRenovar(agora, tipoLeitor) }
  }

  async #emprestimo(id) {
    const e = await this.biblioteca.emprestimo(id)
    if (!e) throw new NaoEncontrado('Empréstimo não encontrado.')
    return e
  }

  // ---------- balcão (painel) ----------

  async listar(ctx, { estado = 'ativos' } = {}) {
    ctx.actor.exigir('biblioteca.ver')
    const agora = this.relogio.agora()
    const l = estado === 'historico'
      ? await this.biblioteca.listarEmprestimos({ ativos: false, limite: 500 })
      : await this.biblioteca.listarEmprestimos({ ativos: true, ate: estado === 'atrasados' ? agora : null })
    return l.map((e) => this.#comEstado(e, agora))
  }

  // leitores (contas do portal) para escolher ao balcão, com o que têm emprestado
  async leitores(ctx, { q = '' } = {}) {
    ctx.actor.exigir('biblioteca.gerir')
    if (q.trim().length < 2) return []
    const termo = q.trim()
    // o cartão de leitor lido (L-000123) vai direito ao leitor da biblioteca
    const [contas, externos] = await Promise.all([this.contas.listar({ q: termo }), this.leitura ? this.leitura.listarLeitores({ q: termo, limite: 15 }) : []])
    const agora = this.relogio.agora()
    const linha = async (c, externo) => {
      const ativos = await this.biblioteca.ativosDoLeitor(c.id, { externo })
      return { id: c.id, externo, nome: c.nome, numero: c.numero, tipo: c.tipo, ativo: c.ativo, instituicao: c.instituicao ?? '', emprestados: ativos.length, atrasados: ativos.filter((e) => e.emAtraso(agora)).length, maximo: REGRAS_EMPRESTIMO[c.tipo]?.maximo }
    }
    return Promise.all([...contas.slice(0, 15).map((c) => linha(c, false)), ...externos.map((c) => linha(c, true))])
  }

  async leitor(ctx, id, { externo = false } = {}) {
    ctx.actor.exigir('biblioteca.ver')
    const c = await this.#leitorPara(externo ? { leitorId: id } : { contaId: id })
    const agora = this.relogio.agora()
    // a ficha do pessoal da Escola, dos estudantes e dos docentes consulta-se ao vivo no Sistema de Pessoal (não se guarda aqui)
    const pessoaId = externo && /^pessoal-\d+$/.test(c.refPessoal ?? '') ? Number(c.refPessoal.slice(8)) : null
    const consulta = !this.fichasPessoal ? null : pessoaId ? await this.fichasPessoal.porPessoas([pessoaId]) : !externo ? await this.fichasPessoal.porContas([c.id]) : null
    const fichaPessoal = consulta ? { ligada: consulta.ligada, erro: consulta.erro, dados: consulta.dados[pessoaId ?? c.id] ?? null } : null
    return {
      id: c.id, externo, nome: c.nome, numero: c.numero, tipo: c.tipo, email: c.email, contacto: c.contacto ?? '', instituicao: c.instituicao ?? '', posto: c.posto ?? c.dados?.posto ?? '',
      doPessoal: Boolean(pessoaId) || !externo, ativo: c.ativo, fichaPessoal,
      emprestimos: (await this.biblioteca.doLeitor(c.id, { externo })).map((e) => this.#comEstado(e, agora, c.tipo)),
    }
  }

  // a ficha do pessoal da Escola, igual à do Sistema de Pessoal (os separadores autorizados), consultada ao vivo
  async fichaDoPessoal(ctx, leitorId) {
    ctx.actor.exigir('biblioteca.ver')
    const l = await this.leitura?.leitor(leitorId)
    if (!l?.refPessoal) throw new NaoEncontrado('Este leitor não vem do Sistema de Pessoal.')
    if (!this.fichasPessoal?.ligada) throw new Conflito('Esta instalação não está ligada ao Sistema de Pessoal (PESSOAL_API_URL).')
    let ficha
    try { ficha = await this.fichasPessoal.ficha(l.refPessoal.slice(8)) } catch (e) { throw new Conflito(`O Sistema de Pessoal não respondeu: ${e.message}`) }
    const agora = this.relogio.agora()
    const emprestimos = (await this.biblioteca.doLeitor(l.id, { externo: true })).map((e) => this.#comEstado(e, agora, l.tipo))
    return { leitor: { id: l.id, numero: l.numero, ativo: l.ativo }, ficha, emprestimos }
  }

  async fotoDoPessoal(ctx, leitorId) {
    ctx.actor.exigir('biblioteca.ver')
    const l = await this.leitura?.leitor(leitorId)
    if (!l?.refPessoal || !this.fichasPessoal?.ligada) return null
    return this.fichasPessoal.foto(l.refPessoal.slice(8)).catch(() => null)
  }

  async emprestar(ctx, { codigo, contaId, leitorId }) {
    ctx.actor.exigir('biblioteca.gerir')
    if (!String(codigo || '').trim()) throw new ErroValidacao('Indique o código do exemplar.', { campo: 'codigo' })
    const x = await this.biblioteca.exemplarPorCodigo(codigo)
    if (!x) throw new NaoEncontrado(`Não há nenhum exemplar com o código ${String(codigo).trim().toUpperCase()}.`)
    if (!exemplarEmprestavel(x)) throw new Conflito(`O exemplar ${x.codigo} está marcado como ${x.estado}: não se empresta.`)
    if (x.emprestimos.length) throw new Conflito(`O exemplar ${x.codigo} já está emprestado.`)
    if (x.consultas?.length) throw new Conflito(`O exemplar ${x.codigo} está a ser lido numa sala de leitura: registe primeiro que voltou à estante.`)
    const conta = await this.#leitorPara({ contaId, leitorId })
    const externo = Boolean(conta.externo)
    const agora = this.relogio.agora()
    verificarLeitor(conta, await this.biblioteca.ativosDoLeitor(conta.id, { externo }), agora)
    const e = await this.biblioteca.emprestar({ exemplarId: x.id, ...(externo ? { leitorId: conta.id } : { contaId: conta.id }), emprestadoEm: agora, prazo: prazoPara(conta.tipo, agora), registadoPor: ctx.actor.nome || '' })
    // se o leitor tinha reservado esta obra, a reserva fica atendida
    const reserva = !externo && (await this.biblioteca.reservaAbertaDe(conta.id, x.obraId))
    if (reserva) await this.biblioteca.mudarReserva(reserva, reserva.fechar('atendida', agora))
    await this.auditoria.registar(ctx, { acao: 'emprestar_livro', colecao: 'biblioteca', alvoId: e.id, alvoTitulo: `${x.obra.titulo} → ${conta.nome}` })
    if (!externo) await this.notificacoes?.notificar([conta.id], { tipo: 'biblioteca', titulo: `Empréstimo: ${x.obra.titulo}`, texto: `Devolva até ${dia(e.prazo)}. Pode renovar no portal.`, ligacao: '/biblioteca/emprestimos' })
    return this.#comEstado(e, agora)
  }

  // devolução pelo código do exemplar (ou pelo id do empréstimo)
  async devolver(ctx, { codigo, id }) {
    ctx.actor.exigir('biblioteca.gerir')
    let emprestimoId = id
    if (!emprestimoId) {
      const x = codigo && (await this.biblioteca.exemplarPorCodigo(codigo))
      if (!x) throw new NaoEncontrado(`Não há nenhum exemplar com o código ${String(codigo || '').trim().toUpperCase()}.`)
      if (!x.emprestimos.length) throw new Conflito(`O exemplar ${x.codigo} não está emprestado.`)
      emprestimoId = x.emprestimos[0].id
    }
    const e = await this.#emprestimo(emprestimoId)
    const agora = this.relogio.agora()
    const atraso = e.diasAtraso(agora)
    const g = await this.biblioteca.devolver(e.id, agora)
    await this.auditoria.registar(ctx, { acao: 'devolver_livro', colecao: 'biblioteca', alvoId: e.id, alvoTitulo: `${e.exemplar.obra.titulo} ← ${e.leitor.nome}`, detalhes: atraso ? { diasAtraso: atraso } : undefined })
    return { ...this.#comEstado(g, agora), diasAtrasoNaDevolucao: atraso }
  }

  async renovar(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const e = await this.#emprestimo(id)
    const agora = this.relogio.agora()
    return this.#comEstado(await this.biblioteca.renovar(e.id, e.renovar(agora, e.leitor.tipo)), agora)
  }

  // avisa no portal (e por e-mail, se o leitor quiser) quem está em atraso
  async avisarAtrasados(ctx) {
    ctx.actor.exigir('biblioteca.gerir')
    const agora = this.relogio.agora()
    const l = await this.biblioteca.listarEmprestimos({ ativos: true, ate: agora })
    // os leitores da biblioteca (sem portal) vêem-se na lista dos atrasados, com o contacto
    const porLeitor = Map.groupBy(l.filter((e) => e.contaId), (e) => e.contaId)
    for (const [contaId, es] of porLeitor) {
      await this.notificacoes?.notificar([contaId], {
        tipo: 'biblioteca', titulo: `Biblioteca: ${es.length} livro(s) fora do prazo`,
        texto: `${es.map((e) => e.exemplar.obra.titulo).join('; ')}. Devolva na biblioteca o mais depressa possível.`, ligacao: '/biblioteca/emprestimos',
      })
    }
    await this.auditoria.registar(ctx, { acao: 'avisar_atrasos_biblioteca', colecao: 'biblioteca', alvoTitulo: `${porLeitor.size} leitor(es)` })
    return { leitores: porLeitor.size, emprestimos: l.length, semPortal: new Set(l.filter((e) => !e.contaId).map((e) => e.leitorId)).size }
  }

  /*
    Todos os dias (tarefa do servidor): lembra quem tem de devolver daqui a 2 dias e avisa quem está em atraso — no
    portal e por e-mail (se a conta o quiser). Os leitores da biblioteca sem portal ficam na lista dos atrasados.
  */
  async lembrarDevolucoes() {
    const agora = this.relogio.agora()
    const daqui2 = new Date(agora.getTime() + 2 * 86_400_000)
    const ativos = (await this.biblioteca.listarEmprestimos({ ativos: true })).filter((e) => e.contaId)
    const atrasados = ativos.filter((e) => e.emAtraso(agora))
    const perto = ativos.filter((e) => !e.emAtraso(agora) && new Date(e.prazo) <= daqui2)
    for (const [contaId, es] of Map.groupBy(perto, (e) => e.contaId)) {
      await this.notificacoes?.notificar([contaId], { tipo: 'biblioteca', titulo: `Biblioteca: devolver até ${dia(es[0].prazo)}`, texto: `${es.map((e) => e.exemplar.obra.titulo).join('; ')}. Pode renovar no portal.`, ligacao: '/biblioteca/emprestimos' })
    }
    for (const [contaId, es] of Map.groupBy(atrasados, (e) => e.contaId)) {
      await this.notificacoes?.notificar([contaId], { tipo: 'biblioteca', titulo: `Biblioteca: ${es.length} livro(s) fora do prazo`, texto: `${es.map((e) => e.exemplar.obra.titulo).join('; ')}. Devolva na biblioteca o mais depressa possível.`, ligacao: '/biblioteca/emprestimos' })
    }
    return { lembretes: perto.length, atrasados: atrasados.length }
  }

  // reservas por atender (as prontas primeiro), com o que há na estante
  async reservas(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const agora = this.relogio.agora()
    const l = await this.biblioteca.reservasAbertas()
    const obras = new Map()
    for (const r of l) if (!obras.has(r.obraId)) obras.set(r.obraId, await this.biblioteca.obra(r.obraId))
    return l.map((r) => {
      const o = obras.get(r.obraId)
      const livres = o.exemplares.filter((x) => !x.emprestimo && exemplarEmprestavel(x))
      return { ...r, expirada: r.expirada(agora), naEstante: livres.map((x) => ({ codigo: x.codigo, localizacao: x.localizacao })) }
    }).sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'pronta' ? -1 : 1))
  }

  async #reserva(id) {
    const r = await this.biblioteca.reserva(id)
    if (!r) throw new NaoEncontrado('Reserva não encontrada.')
    return r
  }

  // o livro foi separado: o leitor é avisado e tem uns dias para o levantar
  async prepararReserva(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const r = await this.#reserva(id)
    const g = await this.biblioteca.mudarReserva(r, r.preparar(this.relogio.agora()))
    await this.notificacoes?.notificar([r.contaId], {
      tipo: 'biblioteca', titulo: `Pronto a levantar: ${r.obra.titulo}`, texto: `Separámos o livro para si. Levante-o no balcão da biblioteca até ${dia(g.levantarAte)}.`, ligacao: '/biblioteca/emprestimos',
    })
    await this.auditoria.registar(ctx, { acao: 'preparar_reserva', colecao: 'biblioteca', alvoId: r.id, alvoTitulo: `${r.obra.titulo} → ${r.leitor.nome}` })
    return g
  }

  async cancelarReserva(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const r = await this.#reserva(id)
    const g = await this.biblioteca.mudarReserva(r, r.fechar('cancelada', this.relogio.agora()))
    await this.notificacoes?.notificar([r.contaId], { tipo: 'biblioteca', titulo: `Reserva cancelada: ${r.obra.titulo}`, texto: 'A biblioteca cancelou a sua reserva. Pode voltar a reservar no portal.', ligacao: '/biblioteca/emprestimos' })
    return g
  }

  // ---------- portal (o próprio leitor) ----------

  async reservar(ctx, obraId) {
    const obra = await this.biblioteca.obra(obraId)
    if (!obra || obra.portal !== 'aprovado') throw new NaoEncontrado('Obra não encontrada.')
    const [abertas, ativos] = await Promise.all([this.biblioteca.reservasAbertasDoLeitor(ctx.conta.id), this.biblioteca.ativosDoLeitor(ctx.conta.id)])
    verificarReserva({ abertas, obra, emprestadaAoLeitor: ativos.some((e) => e.exemplar.obra.id === obra.id) })
    await this.biblioteca.reservar(ctx.conta.id, obra.id, this.relogio.agora())
    return this.meus(ctx)
  }

  async cancelarMinhaReserva(ctx, id) {
    const r = await this.biblioteca.reserva(id)
    if (!r || r.contaId !== ctx.conta.id) throw new NaoEncontrado('Reserva não encontrada.')
    await this.biblioteca.mudarReserva(r, r.fechar('cancelada', this.relogio.agora()))
    return this.meus(ctx)
  }


  async meus(ctx) {
    const agora = this.relogio.agora()
    const l = (await this.biblioteca.doLeitor(ctx.conta.id, { limite: 50 })).map((e) => this.#comEstado(e, agora, ctx.conta.tipo))
    const reservas = (await this.biblioteca.reservasAbertasDoLeitor(ctx.conta.id)).map((r) => ({ ...r, expirada: r.expirada(agora) }))
    return {
      regras: { ...REGRAS_EMPRESTIMO[ctx.conta.tipo], renovacoes: REGRAS_EMPRESTIMO.renovacoes, reservas: REGRAS_RESERVA.maximo, diasLevantar: REGRAS_RESERVA.diasLevantar },
      ativos: l.filter((e) => e.ativo), historico: l.filter((e) => !e.ativo), reservas,
    }
  }

  async renovarMeu(ctx, id) {
    const e = await this.biblioteca.emprestimo(id)
    if (!e || e.contaId !== ctx.conta.id) throw new NaoEncontrado('Empréstimo não encontrado.')
    await this.biblioteca.renovar(e.id, e.renovar(this.relogio.agora(), ctx.conta.tipo))
    return this.meus(ctx)
  }
}
