import { Conflito } from '../../dominio/comum/erros.js'
import { eDuplicado } from '../bd/prisma.js'

/*
  O resto da biblioteca: os leitores sem conta no portal (pessoal da Escola, externos, visitantes), as salas de
  leitura com quem lá está (entrada e saída) e os livros lidos lá dentro (consultas), as sugestões de aquisição, o
  inventário e os números para os relatórios.
*/
const iso = (d) => (d ? d.toISOString() : null)
const paraLeitor = (l) => l && {
  id: l.id, numero: l.numero, tipo: l.tipo, nome: l.nome, documento: l.documento, nip: l.nip, instituicao: l.instituicao, contacto: l.contacto,
  email: l.email, validoAte: iso(l.validoAte), ativo: l.ativo, observacoes: l.observacoes, criadoEm: iso(l.criadoEm),
  refPessoal: l.refPessoal ?? null, posto: l.posto ?? '',
}
const paraSala = (s) => s && { id: s.id, nome: s.nome, lugares: s.lugares, descricao: s.descricao, ativa: s.ativa, ordem: s.ordem, ocupadosPortal: s.ocupados ?? 0, horario: s.horario ?? null }
const paraEstante = (e) => e && { id: e.id, codigo: e.codigo, nome: e.nome, local: e.local, prateleiras: e.prateleiras, assuntos: e.assuntos, ordem: e.ordem, exemplares: e._count?.exemplares ?? undefined }
const paraVisita = (v) => v && {
  id: v.id, salaId: v.salaId, sala: v.sala?.nome, contaId: v.contaId, leitorId: v.leitorId, nome: v.nome, documento: v.documento, tipo: v.tipo,
  motivo: v.motivo, lugar: v.lugar, entrada: iso(v.entrada), saida: iso(v.saida), registadoPor: v.registadoPor,
  consultas: (v.consultas ?? []).map((c) => ({ id: c.id, inicio: iso(c.inicio), fim: iso(c.fim), exemplar: c.exemplar && { id: c.exemplar.id, codigo: c.exemplar.codigo, titulo: c.exemplar.obra?.titulo, autores: c.exemplar.obra?.autores ?? [], cota: c.exemplar.obra?.cota } })),
}
const paraSugestao = (s) => s && {
  id: s.id, contaId: s.contaId, nome: s.nome || s.conta?.nome || '', tipoLeitor: s.conta?.tipo ?? null, titulo: s.titulo, autores: s.autores, isbn: s.isbn, motivo: s.motivo,
  estado: s.estado, resposta: s.resposta, criadaEm: iso(s.criadaEm), respondidaEm: iso(s.respondidaEm),
}
const comConsultas = { consultas: { orderBy: { inicio: 'asc' }, include: { exemplar: { include: { obra: true } } } }, sala: true }

export class RepositorioBibliotecaLeitura {
  constructor({ prisma }) {
    this.prisma = prisma
  }

  // ---------- leitores da biblioteca ----------

  async listarLeitores({ q = '', tipo = '', limite = 500 } = {}) {
    const termo = q.trim()
    const l = await this.prisma.leitorBiblioteca.findMany({
      where: {
        ...(tipo ? { tipo } : {}),
        ...(termo ? { OR: [{ nome: { contains: termo, mode: 'insensitive' } }, { numero: { contains: termo, mode: 'insensitive' } }, { documento: { contains: termo, mode: 'insensitive' } }, { nip: { contains: termo } }, { instituicao: { contains: termo, mode: 'insensitive' } }] } : {}),
      },
      orderBy: { nome: 'asc' }, take: limite,
    })
    return l.map(paraLeitor)
  }

  async leitor(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraLeitor(await this.prisma.leitorBiblioteca.findUnique({ where: { id: n } }))
  }

  async leitorPorNumero(numero) {
    return paraLeitor(await this.prisma.leitorBiblioteca.findUnique({ where: { numero: String(numero).trim().toUpperCase() } }))
  }

  async leitorPorDocumento({ documento = '', nip = '' }) {
    const or = [...(documento ? [{ documento: { equals: documento, mode: 'insensitive' } }] : []), ...(nip ? [{ nip }] : [])]
    if (!or.length) return null
    return paraLeitor(await this.prisma.leitorBiblioteca.findFirst({ where: { OR: or } }))
  }

  // o pessoal da Escola ligado ao Sistema de Pessoal (pessoal-<id>)
  async leitoresDoPessoal() {
    return (await this.prisma.leitorBiblioteca.findMany({ where: { refPessoal: { not: null } } })).map(paraLeitor)
  }

  async leitorPorRef(ref) {
    return paraLeitor(await this.prisma.leitorBiblioteca.findUnique({ where: { refPessoal: String(ref) } }))
  }

  // um leitor do efectivo registado à mão antes (pelo NIP), ainda sem ligação ao Pessoal
  async efectivoSemLigacao(nip) {
    if (!nip) return null
    return paraLeitor(await this.prisma.leitorBiblioteca.findFirst({ where: { tipo: 'efectivo', nip, refPessoal: null } }))
  }

  // próximo n.º de cartão livre (L-000123)
  async #proximoNumero() {
    const l = await this.prisma.leitorBiblioteca.findMany({ where: { numero: { startsWith: 'L-' } }, select: { numero: true } })
    const n = l.map((x) => Number(x.numero.slice(2))).filter(Number.isInteger)
    return `L-${String((n.length ? Math.max(...n) : 0) + 1).padStart(6, '0')}`
  }

  async criarLeitor(dados) {
    for (let i = 0; i < 3; i++) {
      try {
        return paraLeitor(await this.prisma.leitorBiblioteca.create({ data: { ...dados, numero: await this.#proximoNumero() } }))
      } catch (e) {
        if (!eDuplicado(e)) throw e
      }
    }
    throw new Conflito('Não foi possível dar um número de cartão. Tente outra vez.')
  }

  async guardarLeitor(id, dados) {
    return paraLeitor(await this.prisma.leitorBiblioteca.update({ where: { id }, data: dados }))
  }

  // ---------- salas de leitura ----------

  async salas({ todas = false } = {}) {
    return (await this.prisma.salaLeitura.findMany({ where: todas ? {} : { ativa: true }, orderBy: [{ ordem: 'asc' }, { nome: 'asc' }] })).map(paraSala)
  }

  async sala(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraSala(await this.prisma.salaLeitura.findUnique({ where: { id: n } }))
  }

  async criarSala(dados) {
    return paraSala(await this.prisma.salaLeitura.create({ data: dados }))
  }

  async guardarSala(id, dados) {
    return paraSala(await this.prisma.salaLeitura.update({ where: { id }, data: dados }))
  }

  // quantos estão na sala agora: o número vai para o portal (sem nomes)
  async recontar(salaId) {
    const n = await this.prisma.visitaBiblioteca.count({ where: { salaId, saida: null } })
    await this.prisma.salaLeitura.update({ where: { id: salaId }, data: { ocupados: n } })
    return n
  }

  // ---------- a planta: estantes ----------

  async estantes() {
    return (await this.prisma.estanteBiblioteca.findMany({ orderBy: [{ ordem: 'asc' }, { codigo: 'asc' }], include: { _count: { select: { exemplares: true } } } })).map(paraEstante)
  }

  async estante(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraEstante(await this.prisma.estanteBiblioteca.findUnique({ where: { id: n }, include: { _count: { select: { exemplares: true } } } }))
  }

  // os exemplares arrumados numa estante (com o título da obra), pela prateleira e pelo n.º de tombo
  async exemplaresDaEstante(estanteId) {
    const l = await this.prisma.exemplar.findMany({ where: { estanteId }, include: { obra: { select: { id: true, titulo: true, autores: true, cota: true } } }, orderBy: [{ prateleira: 'asc' }, { codigo: 'asc' }] })
    return l.map((x) => ({ id: x.id, codigo: x.codigo, estado: x.estado, prateleira: x.prateleira, obra: x.obra }))
  }

  // o exemplar pelo n.º de tombo (o código lido na lombada ou no código de barras)
  async exemplarPorCodigo(codigo) {
    return this.prisma.exemplar.findFirst({ where: { codigo: { equals: String(codigo).trim(), mode: 'insensitive' } }, include: { obra: { select: { id: true, titulo: true } }, estante: { select: { codigo: true } } } })
  }

  // os exemplares de uma obra (por título ou autor) para escolher o que se arruma
  async procurarExemplares(q) {
    const termo = { contains: String(q).trim(), mode: 'insensitive' }
    const l = await this.prisma.exemplar.findMany({
      where: { OR: [{ codigo: termo }, { obra: { titulo: termo } }, { obra: { cota: termo } }] },
      include: { obra: { select: { id: true, titulo: true, cota: true } }, estante: { select: { codigo: true } } }, orderBy: [{ obraId: 'asc' }, { codigo: 'asc' }], take: 40,
    })
    return l.map((x) => ({ id: x.id, codigo: x.codigo, estado: x.estado, prateleira: x.prateleira, estante: x.estante?.codigo ?? '', obra: x.obra }))
  }

  async arrumar(exemplarId, estanteId, prateleira) {
    await this.prisma.exemplar.update({ where: { id: exemplarId }, data: { estanteId, prateleira } })
  }

  async guardarEstante(id, dados) {
    try {
      return paraEstante(id ? await this.prisma.estanteBiblioteca.update({ where: { id }, data: dados }) : await this.prisma.estanteBiblioteca.create({ data: dados }))
    } catch (e) {
      if (eDuplicado(e)) throw new Conflito(`Já existe a estante ${dados.codigo}.`)
      throw e
    }
  }

  apagarEstante(id) {
    return this.prisma.estanteBiblioteca.delete({ where: { id } })
  }

  // ---------- configuração (o horário) ----------

  async config(chave) {
    return (await this.prisma.configuracaoBiblioteca.findUnique({ where: { chave } }))?.valor ?? null
  }

  guardarConfig(chave, valor) {
    return this.prisma.configuracaoBiblioteca.upsert({ where: { chave }, create: { chave, valor }, update: { valor } })
  }

  // ---------- entradas e saídas ----------

  async presentes() {
    return (await this.prisma.visitaBiblioteca.findMany({ where: { saida: null }, orderBy: { entrada: 'asc' }, include: comConsultas })).map(paraVisita)
  }

  async visita(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraVisita(await this.prisma.visitaBiblioteca.findUnique({ where: { id: n }, include: comConsultas }))
  }

  // quem já está numa sala (para não entrar duas vezes)
  async presenteDe({ contaId = null, leitorId = null, documento = '' }) {
    const or = [...(contaId ? [{ contaId }] : []), ...(leitorId ? [{ leitorId }] : []), ...(documento ? [{ documento: { equals: documento, mode: 'insensitive' } }] : [])]
    if (!or.length) return null
    return paraVisita(await this.prisma.visitaBiblioteca.findFirst({ where: { saida: null, OR: or }, include: comConsultas }))
  }

  async entrar(dados) {
    return this.visita((await this.prisma.visitaBiblioteca.create({ data: dados })).id)
  }

  // a saída fecha também as consultas que ficaram abertas (os livros voltam à estante)
  async sair(id, quando) {
    await this.prisma.$transaction([
      this.prisma.consultaLocal.updateMany({ where: { visitaId: id, fim: null }, data: { fim: quando, exemplarAtivo: null } }),
      this.prisma.visitaBiblioteca.updateMany({ where: { id, saida: null }, data: { saida: quando } }),
    ])
    return this.visita(id)
  }

  async visitasEntre(de, ate, { limite = 2000 } = {}) {
    return (await this.prisma.visitaBiblioteca.findMany({ where: { entrada: { gte: de, lt: ate } }, orderBy: { entrada: 'desc' }, take: limite, include: comConsultas })).map(paraVisita)
  }

  // ---------- consultas na sala ----------

  async consultar({ exemplarId, visitaId, inicio }) {
    try {
      await this.prisma.consultaLocal.create({ data: { exemplarId, visitaId, inicio, exemplarAtivo: exemplarId } })
    } catch (e) {
      if (eDuplicado(e)) throw new Conflito('Este exemplar já está a ser lido numa sala.')
      throw e
    }
    return this.visita(visitaId)
  }

  async consultaAtivaDoExemplar(exemplarId) {
    return this.prisma.consultaLocal.findUnique({ where: { exemplarAtivo: exemplarId }, include: { visita: true } })
  }

  async fecharConsulta(id, quando) {
    const { count } = await this.prisma.consultaLocal.updateMany({ where: { id, fim: null }, data: { fim: quando, exemplarAtivo: null } })
    if (!count) throw new Conflito('Este livro já voltou à estante.')
  }

  // ---------- sugestões de aquisição ----------

  async sugestoes({ estado = '' } = {}) {
    return (await this.prisma.sugestaoBiblioteca.findMany({ where: estado ? { estado } : {}, orderBy: { criadaEm: 'desc' }, take: 500, include: { conta: true } })).map(paraSugestao)
  }

  async sugestoesDe(contaId) {
    return (await this.prisma.sugestaoBiblioteca.findMany({ where: { contaId }, orderBy: { criadaEm: 'desc' }, take: 50 })).map(paraSugestao)
  }

  async sugestao(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return paraSugestao(await this.prisma.sugestaoBiblioteca.findUnique({ where: { id: n }, include: { conta: true } }))
  }

  async sugerir(dados) {
    return paraSugestao(await this.prisma.sugestaoBiblioteca.create({ data: dados }))
  }

  async responderSugestao(id, dados) {
    return paraSugestao(await this.prisma.sugestaoBiblioteca.update({ where: { id }, data: dados, include: { conta: true } }))
  }

  // ---------- inventário ----------

  async inventarioAberto() {
    return this.prisma.inventarioBiblioteca.findFirst({ where: { fim: null }, orderBy: { inicio: 'desc' } })
  }

  async inventarios() {
    return this.prisma.inventarioBiblioteca.findMany({ orderBy: { inicio: 'desc' }, take: 20 })
  }

  abrirInventario(dados) {
    return this.prisma.inventarioBiblioteca.create({ data: dados })
  }

  fecharInventario(id, dados) {
    return this.prisma.inventarioBiblioteca.update({ where: { id }, data: dados })
  }

  verificarExemplar(id, quando) {
    return this.prisma.exemplar.update({ where: { id }, data: { verificadoEm: quando } })
  }

  // os exemplares do acervo (não abatidos) com o que se sabe deles: emprestado, em consulta, visto desde
  async exemplaresDoInventario() {
    return this.prisma.exemplar.findMany({
      where: { estado: { notIn: ['abatido'] } }, orderBy: { codigo: 'asc' },
      select: { id: true, codigo: true, estado: true, localizacao: true, verificadoEm: true, obra: { select: { id: true, titulo: true, cota: true } }, emprestimos: { where: { devolvidoEm: null }, select: { id: true }, take: 1 }, consultas: { where: { fim: null }, select: { id: true }, take: 1 } },
    })
  }

  marcarPerdidos(ids) {
    return this.prisma.exemplar.updateMany({ where: { id: { in: ids } }, data: { estado: 'perdido' } })
  }

  // ---------- relatórios ----------

  async numeros(de, ate) {
    const p = this.prisma
    const [emprestimos, devolucoes, visitas, consultas, leitoresNovos, obrasNovas, exemplaresNovos] = await Promise.all([
      p.emprestimo.findMany({ where: { emprestadoEm: { gte: de, lt: ate } }, select: { emprestadoEm: true, contaId: true, leitorId: true, conta: { select: { tipo: true } }, leitorExt: { select: { tipo: true } }, exemplar: { select: { obra: { select: { id: true, titulo: true, autores: true, tipo: true } } } } } }),
      p.emprestimo.findMany({ where: { devolvidoEm: { gte: de, lt: ate } }, select: { devolvidoEm: true, prazo: true } }),
      p.visitaBiblioteca.findMany({ where: { entrada: { gte: de, lt: ate } }, select: { entrada: true, saida: true, tipo: true, salaId: true, sala: { select: { nome: true } } } }),
      p.consultaLocal.findMany({ where: { inicio: { gte: de, lt: ate } }, select: { exemplar: { select: { obra: { select: { id: true, titulo: true, autores: true } } } } } }),
      p.leitorBiblioteca.count({ where: { criadoEm: { gte: de, lt: ate } } }),
      p.obra.count({ where: { criadoEm: { gte: de, lt: ate } } }),
      p.exemplar.count({ where: { criadoEm: { gte: de, lt: ate } } }),
    ])
    return { emprestimos, devolucoes, visitas, consultas, leitoresNovos, obrasNovas, exemplaresNovos }
  }

  async acervo() {
    const p = this.prisma
    const [obras, exemplares, porTipo, porEstado, leitores, salas] = await Promise.all([
      p.obra.count(), p.exemplar.count(),
      p.obra.groupBy({ by: ['tipo'], _count: { _all: true } }),
      p.exemplar.groupBy({ by: ['estado'], _count: { _all: true } }),
      p.leitorBiblioteca.groupBy({ by: ['tipo'], where: { ativo: true }, _count: { _all: true } }),
      p.salaLeitura.findMany({ where: { ativa: true }, select: { lugares: true } }),
    ])
    return {
      obras, exemplares,
      porTipo: Object.fromEntries(porTipo.map((x) => [x.tipo, x._count._all])),
      porEstado: Object.fromEntries(porEstado.map((x) => [x.estado, x._count._all])),
      leitores: Object.fromEntries(leitores.map((x) => [x.tipo, x._count._all])),
      lugares: salas.reduce((s, x) => s + x.lugares, 0),
    }
  }
}
