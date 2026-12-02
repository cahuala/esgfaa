import { ErroValidacao, NaoEncontrado } from '../../dominio/comum/erros.js'
import { limparTexto } from '../../dominio/comum/texto.js'
import { normalizarIsbn, validarExemplar, validarObra } from '../../dominio/biblioteca/obra.js'

/*
  As ofertas de acervo à Escola (doações): regista-se quem oferece, a data e o ofício; depois cataloga-se
  automaticamente — os ISBN (lidos com o leitor de códigos de barras ou escritos) procuram-se no catálogo
  internacional (Open Library) e as linhas de uma tabela (título, autor, ano…) entram como estão. A obra que já
  existe na biblioteca recebe mais exemplares; a nova cria-se marcada como «oferta» desta doação. Os exemplares
  ficam com o código seguinte e, se se indicar, na estante e prateleira. Primeiro simula-se, depois grava-se.
*/
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const chave = (o) => `${sem(o.titulo)}|${sem((o.autores ?? [])[0] ?? '')}`

export class ServicoDoacoesBiblioteca {
  constructor({ prisma, biblioteca, catalogo, auditoria, relogio, fichasPessoal = null }) {
    Object.assign(this, { prisma, biblioteca, catalogo, auditoria, relogio, fichasPessoal })
  }

  async listar(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const l = await this.prisma.doacaoBiblioteca.findMany({ orderBy: [{ data: 'desc' }, { id: 'desc' }] })
    const obras = await this.prisma.obra.groupBy({ by: ['doacaoId'], where: { doacaoId: { not: null } }, _count: true })
    const exemplares = await Promise.all(l.map((d) => this.prisma.exemplar.count({ where: { obra: { doacaoId: d.id } } })))
    const n = new Map(obras.map((x) => [x.doacaoId, x._count]))
    return l.map((d, i) => ({ ...d, data: d.data.toISOString().slice(0, 10), obras: n.get(d.id) ?? 0, exemplares: exemplares[i] }))
  }

  async doacao(ctx, id) {
    ctx.actor.exigir('biblioteca.ver')
    const d = await this.prisma.doacaoBiblioteca.findUnique({ where: { id } })
    if (!d) throw new NaoEncontrado('Oferta não encontrada.')
    const obras = await this.biblioteca.listarObras({ doacaoId: id })
    return { ...d, data: d.data.toISOString().slice(0, 10), obras }
  }

  async guardar(ctx, id, x) {
    ctx.actor.exigir('biblioteca.gerir')
    const doador = limparTexto(x.doador ?? '').slice(0, 200)
    if (doador.length < 3) throw new ErroValidacao('Indique quem oferece (a instituição ou a pessoa).', { campo: 'doador' })
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(x.data ?? '')) ? new Date(`${x.data}T12:00:00Z`) : this.relogio.agora()
    const dados = {
      doador, data, tipoDoador: x.tipoDoador === 'particular' ? 'particular' : 'instituicao', contacto: limparTexto(x.contacto ?? '').slice(0, 200),
      documento: limparTexto(x.documento ?? '').slice(0, 200), observacoes: limparTexto(x.observacoes ?? '').slice(0, 2000),
    }
    const d = id ? await this.prisma.doacaoBiblioteca.update({ where: { id }, data: dados }) : await this.prisma.doacaoBiblioteca.create({ data: { ...dados, criadaPor: ctx.actor.nome ?? '' } })
    await this.auditoria.registar(ctx, { acao: id ? 'editar_oferta_biblioteca' : 'registar_oferta_biblioteca', colecao: 'biblioteca', alvoId: d.id, alvoTitulo: doador })
    return this.doacao(ctx, d.id)
  }

  /*
    entradas: [{ isbn?, titulo?, autores?, ano?, editora?, quantidade? }] (as linhas de uma tabela, ou só ISBN).
    Devolve o que se faz com cada uma (nova obra, mais exemplares, erro) e os totais; com simular, não grava.
  */
  async catalogar(ctx, id, { entradas = [], estanteId = null, prateleira = '', simular = true }) {
    ctx.actor.exigir('biblioteca.gerir')
    const d = await this.prisma.doacaoBiblioteca.findUnique({ where: { id } })
    if (!d) throw new NaoEncontrado('Oferta não encontrada.')
    if (!Array.isArray(entradas) || !entradas.length || entradas.length > 2000) throw new ErroValidacao('Envie de 1 a 2000 livros (ISBN ou linhas da tabela).', { campo: 'entradas' })
    const existentes = await this.biblioteca.listarObras()
    const porIsbn = new Map(existentes.filter((o) => o.isbn).map((o) => [o.isbn, o]))
    const porChave = new Map(existentes.map((o) => [chave(o), o]))
    const linhas = []
    const r = { novas: 0, acrescentadas: 0, exemplares: 0, erros: 0, porCompletar: 0 }
    // o mesmo ISBN lido duas vezes = dois exemplares
    const juntas = new Map()
    for (const e of entradas) {
      const isbn = e.isbn ? normalizarIsbn(String(e.isbn)) : null
      const k = isbn || `${sem(e.titulo)}|${sem(Array.isArray(e.autores) ? e.autores[0] : String(e.autores ?? '').split(/[;,]/)[0])}`
      const q = Math.min(50, Math.max(1, Number(e.quantidade ?? 1) || 1))
      if (juntas.has(k)) juntas.get(k).quantidade += q
      else juntas.set(k, { ...e, isbn, quantidade: q })
    }
    for (const e of juntas.values()) {
      let porCompletar = false
      try {
        let dados = { titulo: e.titulo, autores: e.autores ?? '', ano: e.ano || null, editora: e.editora ?? '', isbn: e.isbn, assuntos: e.assuntos ?? '', tipo: 'livro', idioma: e.idioma || 'pt' }
        // só o ISBN: os dados vêm do catálogo internacional
        if (e.isbn && !String(e.titulo ?? '').trim()) {
          try {
            const achado = await this.catalogo.porIsbn(ctx, e.isbn)
            dados = { ...dados, titulo: achado.titulo, subtitulo: achado.subtitulo, autores: achado.autores, editora: achado.editora, ano: achado.ano, assuntos: achado.assuntos }
          } catch {
            // sem internet ou ISBN desconhecido: o livro entra na mesma, para completar à mão depois
            dados = { ...dados, titulo: `Livro com o ISBN ${e.isbn} (por completar)` }
            porCompletar = true
          }
        }
        const v = validarObra({ ...dados, aquisicao: 'oferta', doacaoId: id })
        const ja = (v.isbn && porIsbn.get(v.isbn)) || porChave.get(chave(v))
        if (!simular) {
          const obra = ja ?? await this.biblioteca.criarObra(v)
          for (let k = 0; k < e.quantidade; k++) {
            await this.biblioteca.criarExemplar(obra.id, validarExemplar({ codigo: await this.biblioteca.proximoCodigo(), localizacao: '', ...(estanteId ? { estanteId: Number(estanteId), prateleira: String(prateleira ?? '') } : {}) }))
          }
          if (!ja) { if (v.isbn) porIsbn.set(v.isbn, obra); porChave.set(chave(v), obra) }
        } else if (!ja) { if (v.isbn) porIsbn.set(v.isbn, { id: 0 }); porChave.set(chave(v), { id: 0 }) }
        if (ja) r.acrescentadas++; else r.novas++
        r.exemplares += e.quantidade
        if (porCompletar && !ja) r.porCompletar++
        linhas.push({ isbn: v.isbn ?? '', titulo: v.titulo, autores: v.autores, quantidade: e.quantidade, acao: ja ? 'exemplares' : 'nova', porCompletar })
      } catch (erro) {
        r.erros++
        linhas.push({ isbn: e.isbn ?? '', titulo: e.titulo ?? '', quantidade: e.quantidade, acao: 'erro', erro: erro.message })
      }
    }
    if (!simular) await this.auditoria.registar(ctx, { acao: 'catalogar_oferta_biblioteca', colecao: 'biblioteca', alvoId: id, alvoTitulo: `${d.doador}: ${r.novas} obra(s) nova(s), ${r.exemplares} exemplar(es)` })
    return { ...r, simular, linhas }
  }

  /*
    Quem assina os documentos da biblioteca, vindo do Sistema de Pessoal (o efectivo, com o cargo de cada um): o
    Chefe da Biblioteca (em baixo) e o Comandante da Escola (no «Aprovado» dos que precisam dele). Sem a ligação,
    sai só o cargo (assina-se à mão).
  */
  async assinantes(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const vazio = { chefe: { cargo: 'O Chefe da Biblioteca', nome: '', posto: '' }, comandante: { cargo: 'O Comandante da Escola Superior de Guerra', nome: '', posto: '' }, ligada: false }
    if (!this.fichasPessoal?.ligada) return vazio
    try {
      const l = (await this.fichasPessoal.efectivo()).efectivo ?? []
      const chefe = l.find((e) => /chefe.*biblioteca|bibliotec.*chefe/i.test(e.cargo ?? '')) ?? l.find((e) => /biblioteca/i.test(e.cargo ?? ''))
      const cmd = l.find((e) => e.comandante)
      const pessoa = (e, cargo) => (e ? { cargo, nome: e.nome, posto: e.posto || (e.tipo === 'civil' ? '' : ''), cargoNoPessoal: e.cargo ?? '' } : { cargo, nome: '', posto: '' })
      return { chefe: pessoa(chefe, vazio.chefe.cargo), comandante: pessoa(cmd, vazio.comandante.cargo), ligada: true }
    } catch {
      return vazio
    }
  }
}
