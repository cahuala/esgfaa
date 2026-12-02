import { ErroValidacao } from '../../dominio/comum/erros.js'
import { AQUISICOES, ESTADOS_EXEMPLAR, IDIOMAS, TIPOS_OBRA, classeCdu, CLASSES_CDU } from '../../dominio/biblioteca/obra.js'

/*
  Os dados dos relatórios da biblioteca para imprimir (no formato dos documentos da Escola, com o brasão, a
  assinatura do Chefe da Biblioteca e, nos que precisam, o «Aprovado» do Comandante):
    inventario  — o acervo inteiro (cota, título, autores, exemplares e onde estão)
    estantes    — os exemplares por estante e prateleira (e os que ainda não têm lugar)
    atrasos     — os empréstimos em atraso (quem tem o livro e há quantos dias)
    emprestimos — os empréstimos do período
    aquisicoes  — as obras que entraram no período (compra, oferta, permuta…)
    abate       — os exemplares perdidos, danificados ou abatidos (proposta de abate ao Comandante)
    requisitadas — as obras mais requisitadas no período
    estatistica — o acervo por tipo, idioma, forma de aquisição e classe (CDU)
*/
export const RELATORIOS = {
  inventario: 'Inventário do acervo', estantes: 'Exemplares por estante e prateleira', atrasos: 'Empréstimos em atraso',
  emprestimos: 'Empréstimos do período', aquisicoes: 'Novas aquisições do período', abate: 'Proposta de abate de exemplares',
  requisitadas: 'Obras mais requisitadas', estatistica: 'Estatística do acervo',
}
const dia = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '')
const nomeLeitor = (e) => (e.conta ? { nome: e.conta.nome, posto: e.conta.dados?.posto ?? '', tipo: e.conta.tipo === 'docente' ? 'Docente' : 'Estudante' } : e.leitorExt ? { nome: e.leitorExt.nome, posto: '', tipo: e.leitorExt.instituicao || 'Leitor' } : { nome: '—', posto: '', tipo: '' })

export class ServicoRelatoriosBiblioteca {
  constructor({ prisma, biblioteca, relogio }) {
    Object.assign(this, { prisma, biblioteca, relogio })
  }

  #periodo({ de, ate }) {
    const agora = this.relogio.agora()
    const inicio = /^\d{4}-\d{2}-\d{2}$/.test(de ?? '') ? new Date(`${de}T00:00:00Z`) : new Date(Date.UTC(agora.getUTCFullYear(), 0, 1))
    const fim = /^\d{4}-\d{2}-\d{2}$/.test(ate ?? '') ? new Date(`${ate}T23:59:59Z`) : agora
    return { inicio, fim, de: dia(inicio), ate: dia(fim) }
  }

  async relatorio(ctx, tipo, filtros = {}) {
    ctx.actor.exigir('biblioteca.ver')
    if (!RELATORIOS[tipo]) throw new ErroValidacao('Relatório desconhecido.', { campo: 'tipo' })
    const p = this.#periodo(filtros)
    const base = { tipo, titulo: RELATORIOS[tipo], de: p.de, ate: p.ate, geradoEm: this.relogio.agora().toISOString(), nomes: { tipos: TIPOS_OBRA, idiomas: IDIOMAS, aquisicoes: AQUISICOES, estados: ESTADOS_EXEMPLAR, classes: CLASSES_CDU } }
    const incluirEmp = { conta: { select: { nome: true, tipo: true, dados: true } }, leitorExt: { select: { nome: true, instituicao: true } }, exemplar: { include: { obra: { select: { id: true, titulo: true, autores: true, cota: true } } } } }
    if (tipo === 'inventario' || tipo === 'estantes') {
      const obras = await this.biblioteca.listarObras()
      const linhas = obras.map((o) => ({
        id: o.id, cota: o.cota, titulo: o.subtitulo ? `${o.titulo}: ${o.subtitulo}` : o.titulo, autores: o.autores.join('; '), editora: o.editora, ano: o.ano, tipo: o.tipo, aquisicao: o.aquisicao,
        digital: Boolean(o.ficheiroId), exemplares: o.exemplares.filter((x) => x.estado !== 'abatido').map((x) => ({ codigo: x.codigo, estado: x.estado, estante: x.estante?.codigo ?? '', prateleira: x.prateleira ?? '', emprestado: Boolean(x.emprestimo) })),
      })).sort((a, b) => String(a.cota).localeCompare(String(b.cota)) || a.titulo.localeCompare(b.titulo))
      return { ...base, linhas }
    }
    if (tipo === 'atrasos') {
      const l = await this.prisma.emprestimo.findMany({ where: { devolvidoEm: null, prazo: { lt: this.relogio.agora() } }, include: incluirEmp, orderBy: { prazo: 'asc' } })
      const agora = this.relogio.agora().getTime()
      return { ...base, linhas: l.map((e) => ({ ...nomeLeitor(e), titulo: e.exemplar.obra.titulo, codigo: e.exemplar.codigo, emprestadoEm: dia(e.emprestadoEm), prazo: dia(e.prazo), dias: Math.floor((agora - e.prazo.getTime()) / 86_400_000) })) }
    }
    if (tipo === 'emprestimos') {
      const l = await this.prisma.emprestimo.findMany({ where: { emprestadoEm: { gte: p.inicio, lte: p.fim } }, include: incluirEmp, orderBy: { emprestadoEm: 'asc' } })
      return { ...base, linhas: l.map((e) => ({ ...nomeLeitor(e), titulo: e.exemplar.obra.titulo, codigo: e.exemplar.codigo, emprestadoEm: dia(e.emprestadoEm), prazo: dia(e.prazo), devolvidoEm: dia(e.devolvidoEm) })) }
    }
    if (tipo === 'aquisicoes') {
      const l = await this.prisma.obra.findMany({ where: { criadoEm: { gte: p.inicio, lte: p.fim } }, include: { exemplares: { select: { id: true } } }, orderBy: { criadoEm: 'asc' } })
      const doacoes = new Map((await this.prisma.doacaoBiblioteca.findMany({ select: { id: true, doador: true } })).map((d) => [d.id, d.doador]))
      return { ...base, linhas: l.map((o) => ({ titulo: o.titulo, autores: (o.autores ?? []).join('; '), editora: o.editora, ano: o.ano, isbn: o.isbn ?? '', aquisicao: o.aquisicao, doador: o.doacaoId ? doacoes.get(o.doacaoId) ?? '' : '', exemplares: o.exemplares.length, entrada: dia(o.criadoEm) })) }
    }
    if (tipo === 'abate') {
      const l = await this.prisma.exemplar.findMany({ where: { estado: { in: ['perdido', 'danificado', 'abatido'] } }, include: { obra: { select: { titulo: true, autores: true, cota: true } } }, orderBy: [{ estado: 'asc' }, { codigo: 'asc' }] })
      return { ...base, linhas: l.map((x) => ({ codigo: x.codigo, estado: x.estado, titulo: x.obra.titulo, autores: (x.obra.autores ?? []).join('; '), cota: x.obra.cota })) }
    }
    if (tipo === 'requisitadas') {
      const l = await this.prisma.emprestimo.findMany({ where: { emprestadoEm: { gte: p.inicio, lte: p.fim } }, select: { exemplar: { select: { obra: { select: { id: true, titulo: true, autores: true, cota: true } } } } } })
      const conta = new Map()
      for (const e of l) { const o = e.exemplar.obra; const x = conta.get(o.id) ?? { titulo: o.titulo, autores: (o.autores ?? []).join('; '), cota: o.cota, vezes: 0 }; x.vezes += 1; conta.set(o.id, x) }
      return { ...base, linhas: [...conta.values()].sort((a, b) => b.vezes - a.vezes || a.titulo.localeCompare(b.titulo)).slice(0, 100) }
    }
    // estatistica
    const obras = await this.biblioteca.listarObras()
    const somar = (f) => { const m = {}; for (const o of obras) { const k = f(o) || ''; m[k] = m[k] ?? { obras: 0, exemplares: 0 }; m[k].obras += 1; m[k].exemplares += o.exemplares.filter((x) => x.estado !== 'abatido').length } return m }
    return { ...base, porTipo: somar((o) => o.tipo), porIdioma: somar((o) => o.idioma), porAquisicao: somar((o) => o.aquisicao), porClasse: somar((o) => classeCdu(o.cota)), total: { obras: obras.length, exemplares: obras.reduce((s, o) => s + o.exemplares.filter((x) => x.estado !== 'abatido').length, 0), digitais: obras.filter((o) => o.ficheiroId).length } }
  }
}
