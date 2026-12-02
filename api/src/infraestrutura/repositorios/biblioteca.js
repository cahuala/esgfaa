import { Emprestimo } from '../../dominio/biblioteca/emprestimo.js'
import { Reserva, chaveAberta } from '../../dominio/biblioteca/reserva.js'
import { Conflito } from '../../dominio/comum/erros.js'
import { eDuplicado } from '../bd/prisma.js'

const iso = (d) => (d ? d.toISOString() : null)
// o leitor de um empréstimo: a conta do portal ou o leitor da biblioteca (pessoal da Escola, externo)
const leitor = (c) => c && { id: c.id, nome: c.nome, numero: c.numero, tipo: c.tipo, email: c.email, origem: 'portal' }
const leitorExt = (l) => l && { id: l.id, nome: l.nome, numero: l.numero, tipo: l.tipo, email: l.email, contacto: l.contacto, origem: 'biblioteca' }

const paraEmprestimo = (e) => e && new Emprestimo({
  id: e.id, exemplarId: e.exemplarId, contaId: e.contaId, leitorId: e.leitorId ?? null, emprestadoEm: iso(e.emprestadoEm), prazo: iso(e.prazo), renovacoes: e.renovacoes,
  devolvidoEm: iso(e.devolvidoEm), registadoPor: e.registadoPor,
  ...(e.conta ? { leitor: leitor(e.conta) } : e.leitorExt ? { leitor: leitorExt(e.leitorExt) } : {}),
  ...(e.exemplar ? { exemplar: { id: e.exemplar.id, codigo: e.exemplar.codigo, obra: e.exemplar.obra && { id: e.exemplar.obra.id, titulo: e.exemplar.obra.titulo, autores: e.exemplar.obra.autores, cota: e.exemplar.obra.cota } } } : {}),
})

const paraObra = (o) => o && {
  id: o.id, tipo: o.tipo, titulo: o.titulo, subtitulo: o.subtitulo, autores: o.autores, ano: o.ano, editora: o.editora, edicao: o.edicao, isbn: o.isbn,
  cota: o.cota, assuntos: o.assuntos, idioma: o.idioma, resumo: o.resumo, ficheiroId: o.ficheiroId, acesso: o.acesso, capa: o.capa, aquisicao: o.aquisicao ?? '', doacaoId: o.doacaoId ?? null,
  portal: o.portal ?? 'local', portalPedidoPor: o.portalPedidoPor ?? '', portalPedidoEm: iso(o.portalPedidoEm), portalMotivo: o.portalMotivo ?? '',
  ficheiro: o.ficheiro ? { nome: o.ficheiro.nome, tamanho: o.ficheiro.tamanho, tipo: o.ficheiro.tipo } : null,
  criadoEm: iso(o.criadoEm), atualizadoEm: iso(o.atualizadoEm),
  ...(o.exemplares ? {
    exemplares: o.exemplares.map((x) => ({
      id: x.id, codigo: x.codigo, estado: x.estado, localizacao: x.localizacao, estanteId: x.estanteId ?? null, prateleira: x.prateleira ?? '',
      estante: x.estante ? { id: x.estante.id, codigo: x.estante.codigo, nome: x.estante.nome, local: x.estante.local } : null,
      emprestimo: x.emprestimos?.[0] ? paraEmprestimo(x.emprestimos[0]) : null,
      emConsulta: Boolean(x.consultas?.length), verificadoEm: iso(x.verificadoEm),
    })),
  } : {}),
}

const paraReserva = (r) => r && new Reserva({
  id: r.id, obraId: r.obraId, contaId: r.contaId, estado: r.estado, criadaEm: iso(r.criadaEm), prontaEm: iso(r.prontaEm), levantarAte: iso(r.levantarAte), fechadaEm: iso(r.fechadaEm),
  ...(r.conta ? { leitor: leitor(r.conta) } : {}),
  ...(r.obra ? { obra: { id: r.obra.id, titulo: r.obra.titulo, autores: r.obra.autores, cota: r.obra.cota, capa: r.obra.capa, tipo: r.obra.tipo } } : {}),
})

const ativoCom = { where: { devolvidoEm: null }, include: { conta: true, leitorExt: true }, take: 1 }
const emConsulta = { where: { fim: null }, take: 1 }
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// catálogo (obras e exemplares) e circulação (empréstimos)
export class RepositorioBiblioteca {
  constructor({ prisma }) {
    this.prisma = prisma
  }

  #duplicado(e) {
    if (!eDuplicado(e)) throw e
    const alvo = String(e.meta?.target || '')
    throw new Conflito(alvo.includes('isbn') ? 'Já existe uma obra com este ISBN.' : alvo.includes('codigo') ? 'Já existe um exemplar com este código.' : 'Registo repetido.')
  }

  // ---------- catálogo ----------

  // soPortal: só as que o Comandante autorizou para o portal; portal: as que estão nesse estado (ex.: «pedido»)
  // suporte: fisico (só na estante, sem versão digital) | digital; semLugar: com exemplares sem estante; estado: dos exemplares
  async listarObras({ tipo = '', soDigital = false, soPortal = false, portal = '', idioma = '', aquisicao = '', doacaoId = null, suporte = '', semLugar = false, estado = '', assunto = '' } = {}) {
    const l = await this.prisma.obra.findMany({
      where: {
        ...(tipo ? { tipo } : {}), ...(soDigital || suporte === 'digital' ? { ficheiroId: { not: null } } : {}), ...(suporte === 'fisico' ? { ficheiroId: null, exemplares: { some: {} } } : {}),
        ...(soPortal ? { portal: 'aprovado' } : portal ? { portal } : {}), ...(idioma ? { idioma } : {}), ...(aquisicao ? { aquisicao } : {}), ...(doacaoId ? { doacaoId: Number(doacaoId) } : {}),
        ...(semLugar ? { exemplares: { some: { estanteId: null, estado: { in: ['bom', 'danificado'] } } } } : {}), ...(estado ? { exemplares: { some: { estado } } } : {}),
        ...(assunto ? { assuntos: { array_contains: [assunto] } } : {}),
      },
      orderBy: [{ titulo: 'asc' }], take: 20_000,
      include: { ficheiro: true, exemplares: { orderBy: { codigo: 'asc' }, include: { emprestimos: ativoCom, consultas: emConsulta, estante: true } } },
    })
    return l.map(paraObra)
  }

  // pesquisa em título, autores, assuntos, editora, cota, resumo, ISBN e código do exemplar (sem distinguir maiúsculas nem acentos)
  async pesquisarObras({ q = '', limite = 500, ...filtros } = {}) {
    const base = await this.listarObras(filtros)
    const termo = sem(q.trim())
    if (!termo) return base.slice(0, limite)
    const tem = (s) => sem(s).includes(termo)
    const isbn = q.replace(/[\s-]/g, '')
    return base.filter((o) => tem(o.titulo) || tem(o.subtitulo) || tem(o.editora) || tem(o.cota) || tem(o.resumo) || o.autores.some(tem) || o.assuntos.some(tem)
      || (/^\d{4,}X?$/i.test(isbn) && o.isbn?.includes(isbn.toUpperCase())) || o.exemplares.some((x) => x.codigo === q.trim().toUpperCase())).slice(0, limite)
  }

  async obra(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraObra(await this.prisma.obra.findUnique({
      where: { id: n }, include: { ficheiro: true, exemplares: { orderBy: { codigo: 'asc' }, include: { emprestimos: ativoCom, consultas: emConsulta, estante: true } } },
    }))
  }

  async criarObra(dados) {
    try {
      return await this.obra((await this.prisma.obra.create({ data: dados })).id)
    } catch (e) {
      return this.#duplicado(e)
    }
  }

  async guardarObra(id, dados) {
    try {
      await this.prisma.obra.update({ where: { id }, data: dados })
    } catch (e) {
      this.#duplicado(e)
    }
    return this.obra(id)
  }

  apagarObra(id) {
    return this.prisma.obra.delete({ where: { id } })
  }

  contarObrasNoPortal(portal) {
    return this.prisma.obra.count({ where: { portal } })
  }

  async contarEmprestimosAtivosDaObra(obraId) {
    return this.prisma.emprestimo.count({ where: { devolvidoEm: null, exemplar: { obraId } } })
  }

  async exemplar(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return this.prisma.exemplar.findUnique({ where: { id: n }, include: { obra: true, emprestimos: { where: { devolvidoEm: null }, take: 1 } } })
  }

  exemplarPorCodigo(codigo) {
    return this.prisma.exemplar.findUnique({ where: { codigo: String(codigo).trim().toUpperCase() }, include: { obra: true, emprestimos: { where: { devolvidoEm: null }, take: 1 }, consultas: emConsulta } })
  }

  async criarExemplar(obraId, dados) {
    try {
      return await this.prisma.exemplar.create({ data: { obraId, ...dados } })
    } catch (e) {
      return this.#duplicado(e)
    }
  }

  async guardarExemplar(id, dados) {
    try {
      return await this.prisma.exemplar.update({ where: { id }, data: dados })
    } catch (e) {
      return this.#duplicado(e)
    }
  }

  apagarExemplar(id) {
    return this.prisma.exemplar.delete({ where: { id } })
  }

  // próximo código livre com um prefixo (BIB-000123)
  async proximoCodigo(prefixo = 'BIB-') {
    const l = await this.prisma.exemplar.findMany({ where: { codigo: { startsWith: prefixo } }, select: { codigo: true } })
    const n = l.map((x) => Number(x.codigo.slice(prefixo.length))).filter(Number.isInteger)
    return `${prefixo}${String((n.length ? Math.max(...n) : 0) + 1).padStart(6, '0')}`
  }

  // ---------- circulação ----------

  async emprestimo(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraEmprestimo(await this.prisma.emprestimo.findUnique({ where: { id: n }, include: { conta: true, leitorExt: true, exemplar: { include: { obra: true } } } }))
  }

  // os empréstimos de um leitor: a conta do portal (contaId) ou, com { externo: true }, o leitor da biblioteca
  async ativosDoLeitor(id, { externo = false } = {}) {
    const l = await this.prisma.emprestimo.findMany({ where: { ...(externo ? { leitorId: id } : { contaId: id }), devolvidoEm: null }, orderBy: { prazo: 'asc' }, include: { exemplar: { include: { obra: true } } } })
    return l.map(paraEmprestimo)
  }

  async doLeitor(id, { limite = 100, externo = false } = {}) {
    const l = await this.prisma.emprestimo.findMany({ where: externo ? { leitorId: id } : { contaId: id }, orderBy: [{ devolvidoEm: { sort: 'desc', nulls: 'first' } }, { emprestadoEm: 'desc' }], take: limite, include: { exemplar: { include: { obra: true } } } })
    return l.map(paraEmprestimo)
  }

  async listarEmprestimos({ ativos = true, ate = null, limite = 1000 } = {}) {
    const l = await this.prisma.emprestimo.findMany({
      where: { ...(ativos ? { devolvidoEm: null } : {}), ...(ate ? { prazo: { lt: ate } } : {}) },
      orderBy: ativos ? { prazo: 'asc' } : { emprestadoEm: 'desc' }, take: limite,
      include: { conta: true, leitorExt: true, exemplar: { include: { obra: true } } },
    })
    return l.map(paraEmprestimo)
  }

  async emprestar({ exemplarId, contaId = null, leitorId = null, emprestadoEm, prazo, registadoPor }) {
    try {
      const e = await this.prisma.emprestimo.create({ data: { exemplarId, contaId, leitorId, emprestadoEm, prazo, registadoPor, exemplarAtivo: exemplarId } })
      return this.emprestimo(e.id)
    } catch (e) {
      if (eDuplicado(e)) throw new Conflito('Este exemplar já está emprestado.')
      throw e
    }
  }

  async devolver(id, quando) {
    // só muda se ainda estiver ativo (duas devoluções ao mesmo tempo não se pisam)
    const { count } = await this.prisma.emprestimo.updateMany({ where: { id, devolvidoEm: null }, data: { devolvidoEm: quando, exemplarAtivo: null } })
    if (!count) throw new Conflito('Este empréstimo já foi devolvido.')
    return this.emprestimo(id)
  }

  async renovar(id, { prazo, renovacoes }) {
    const { count } = await this.prisma.emprestimo.updateMany({ where: { id, devolvidoEm: null, renovacoes: renovacoes - 1 }, data: { prazo, renovacoes } })
    if (!count) throw new Conflito('O empréstimo mudou entretanto. Actualize a página.')
    return this.emprestimo(id)
  }

  // ---------- reservas ----------

  async reserva(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraReserva(await this.prisma.reserva.findUnique({ where: { id: n }, include: { conta: true, obra: true } }))
  }

  async reservasAbertasDoLeitor(contaId) {
    return (await this.prisma.reserva.findMany({ where: { contaId, estado: { in: ['pendente', 'pronta'] } }, orderBy: { criadaEm: 'asc' }, include: { obra: true } })).map(paraReserva)
  }

  async reservasDoLeitor(contaId, { limite = 30 } = {}) {
    return (await this.prisma.reserva.findMany({ where: { contaId }, orderBy: { criadaEm: 'desc' }, take: limite, include: { obra: true } })).map(paraReserva)
  }

  async reservasAbertas() {
    return (await this.prisma.reserva.findMany({ where: { estado: { in: ['pendente', 'pronta'] } }, orderBy: { criadaEm: 'asc' }, include: { obra: true, conta: true } })).map(paraReserva)
  }

  async reservaAbertaDe(contaId, obraId) {
    return paraReserva(await this.prisma.reserva.findUnique({ where: { aberta: chaveAberta(contaId, obraId) } }))
  }

  async reservar(contaId, obraId, quando) {
    try {
      return paraReserva(await this.prisma.reserva.create({ data: { contaId, obraId, criadaEm: quando, aberta: chaveAberta(contaId, obraId) }, include: { obra: true } }))
    } catch (e) {
      if (eDuplicado(e)) throw new Conflito('Já reservou esta obra.')
      throw e
    }
  }

  async mudarReserva(r, dados) {
    // só muda se o estado ainda for o que se leu (dois pedidos ao mesmo tempo não se pisam)
    const { count } = await this.prisma.reserva.updateMany({ where: { id: r.id, estado: r.estado }, data: dados })
    if (!count) throw new Conflito('A reserva mudou entretanto. Actualize a página.')
    return this.reserva(r.id)
  }

  async contarReservasAbertas(obraId) {
    return this.prisma.reserva.count({ where: { obraId, estado: { in: ['pendente', 'pronta'] } } })
  }

  async resumo(agora) {
    const [obras, exemplares, ativos, atrasados, digitais, reservas] = await Promise.all([
      this.prisma.obra.count(), this.prisma.exemplar.count(), this.prisma.emprestimo.count({ where: { devolvidoEm: null } }),
      this.prisma.emprestimo.count({ where: { devolvidoEm: null, prazo: { lt: agora } } }), this.prisma.obra.count({ where: { ficheiroId: { not: null } } }),
      this.prisma.reserva.count({ where: { estado: { in: ['pendente', 'pronta'] } } }),
    ])
    // mais números para o painel (cada um abre a lista correspondente)
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1)
    const [fisicas, semLugar, perdidos, danificados, abatidos, ofertas, doacoes, porTipo, porIdioma, porAquisicao, emprestimosMes, leitores, novasMes] = await Promise.all([
      this.prisma.obra.count({ where: { ficheiroId: null, exemplares: { some: {} } } }),
      this.prisma.exemplar.count({ where: { estanteId: null, estado: { in: ['bom', 'danificado'] } } }),
      this.prisma.exemplar.count({ where: { estado: 'perdido' } }), this.prisma.exemplar.count({ where: { estado: 'danificado' } }), this.prisma.exemplar.count({ where: { estado: 'abatido' } }),
      this.prisma.obra.count({ where: { aquisicao: 'oferta' } }), this.prisma.doacaoBiblioteca.count().catch(() => 0),
      this.prisma.obra.groupBy({ by: ['tipo'], _count: true }), this.prisma.obra.groupBy({ by: ['idioma'], _count: true }), this.prisma.obra.groupBy({ by: ['aquisicao'], _count: true }),
      this.prisma.emprestimo.count({ where: { emprestadoEm: { gte: inicioMes } } }),
      this.prisma.leitorBiblioteca.count(),
      this.prisma.obra.count({ where: { criadoEm: { gte: inicioMes } } }),
    ])
    const contar = (l, k) => Object.fromEntries(l.map((x) => [x[k] || '', x._count]))
    return {
      obras, exemplares, ativos, atrasados, digitais, reservas, fisicas, semLugar, perdidos, danificados, abatidos, ofertas, doacoes, emprestimosMes, leitores, novasMes,
      porTipo: contar(porTipo, 'tipo'), porIdioma: contar(porIdioma, 'idioma'), porAquisicao: contar(porAquisicao, 'aquisicao'),
    }
  }
}
