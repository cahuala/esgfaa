import { Conflito, ErroValidacao, NaoEncontrado } from '../../dominio/comum/erros.js'
import {
  ACESSOS_DIGITAL, ESTADOS_EXEMPLAR, IDIOMAS, TIPOS_OBRA, dublinCore, exemplarEmprestavel, normalizarIsbn, ondeEsta, CLASSES_CDU, classeCdu, podeLerDigital, validarExemplar, validarObra, AQUISICOES,
} from '../../dominio/biblioteca/obra.js'

const semAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
// o tipo e o idioma escritos no Excel por extenso («Livro», «Tese», «Inglês»…) ou pela chave
const pelaChaveOuNome = (v, tabela, omissao) => {
  const t = semAcentos(v)
  if (!t) return omissao
  return Object.keys(tabela).find((k) => k === t || semAcentos(tabela[k]).startsWith(t) || t.startsWith(semAcentos(tabela[k]).split(' ')[0])) ?? omissao
}
import { REGRAS_EMPRESTIMO } from '../../dominio/biblioteca/emprestimo.js'

/*
  Catálogo da biblioteca: o bibliotecário regista obras, exemplares e versões digitais;
  estudantes e docentes pesquisam no portal, veem o que está disponível e leem o digital.
*/
export class ServicoCatalogo {
  constructor({ biblioteca, academico, privados, auditoria, relogio, originalidade }) {
    Object.assign(this, { biblioteca, academico, privados, auditoria, relogio, originalidade })
  }

  async #obra(id) {
    const o = await this.biblioteca.obra(id)
    if (!o) throw new NaoEncontrado('Obra não encontrada.')
    return o
  }

  // guarda o PDF enviado como ficheiro privado; devolve o id (ou apaga-o e recusa)
  async #digital(ficheiro) {
    if (ficheiro.tipo !== 'application/pdf' || !this.privados.confirmarTipo(ficheiro.caminho, ficheiro.tipo)) {
      this.privados.apagar(ficheiro.caminho)
      throw new ErroValidacao('A versão digital tem de ser um PDF.', { campo: 'ficheiro' })
    }
    const id = ficheiro.caminho.split(/[\\/]/).pop().split('.')[0]
    await this.academico.criarFicheiro({ id, caminho: this.privados.relativo(ficheiro.caminho), nome: ficheiro.nome, tipo: ficheiro.tipo, tamanho: ficheiro.tamanho })
    return id
  }

  // ---------- painel (biblioteca) ----------

  async resumo(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    return { ...(await this.biblioteca.resumo(this.relogio.agora())), tipos: TIPOS_OBRA, acessos: ACESSOS_DIGITAL, estados: ESTADOS_EXEMPLAR, idiomas: IDIOMAS, aquisicoes: AQUISICOES, regras: REGRAS_EMPRESTIMO }
  }

  async listar(ctx, filtros = {}) {
    ctx.actor.exigir('biblioteca.ver')
    return this.biblioteca.pesquisarObras(filtros)
  }

  async obra(ctx, id) {
    ctx.actor.exigir('biblioteca.ver')
    return this.#obra(id)
  }

  async criar(ctx, dados, ficheiro = null) {
    try {
      ctx.actor.exigir('biblioteca.gerir')
      const limpo = validarObra(dados)
      if (ficheiro) limpo.ficheiroId = await this.#digital(ficheiro)
      const o = await this.biblioteca.criarObra(limpo)
      if (o.ficheiroId) this.originalidade?.obraMudou(o)
      await this.auditoria.registar(ctx, { acao: 'criar_obra', colecao: 'biblioteca', alvoId: o.id, alvoTitulo: o.titulo })
      return o
    } catch (e) {
      if (ficheiro) this.privados.apagar(ficheiro.caminho)
      throw e
    }
  }

  async atualizar(ctx, id, { removerDigital, ...dados }, ficheiro = null) {
    let o
    try {
      ctx.actor.exigir('biblioteca.gerir')
      o = await this.#obra(id)
    } catch (e) {
      if (ficheiro) this.privados.apagar(ficheiro.caminho)
      throw e
    }
    const mudanca = validarObra(dados, o)
    if (ficheiro) mudanca.ficheiroId = await this.#digital(ficheiro)
    else if (removerDigital === true || removerDigital === 'true') mudanca.ficheiroId = null
    const g = await this.biblioteca.guardarObra(o.id, mudanca)
    if (mudanca.ficheiroId !== undefined || mudanca.titulo !== undefined) this.originalidade?.obraMudou(g)
    await this.auditoria.registar(ctx, { acao: 'editar_obra', colecao: 'biblioteca', alvoId: o.id, alvoTitulo: g.titulo })
    return g
  }

  async apagar(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const o = await this.#obra(id)
    if (await this.biblioteca.contarEmprestimosAtivosDaObra(o.id)) throw new Conflito('Há exemplares desta obra emprestados: registe primeiro a devolução.')
    await this.biblioteca.apagarObra(o.id)
    this.originalidade?.obraApagada(o.id)
    await this.auditoria.registar(ctx, { acao: 'apagar_obra', colecao: 'biblioteca', alvoId: o.id, alvoTitulo: o.titulo })
  }

  async adicionarExemplares(ctx, obraId, { quantidade = 1, ...dados }) {
    ctx.actor.exigir('biblioteca.gerir')
    const o = await this.#obra(obraId)
    const n = Number(quantidade)
    if (!Number.isInteger(n) || n < 1 || n > 50) throw new ErroValidacao('Quantidade: de 1 a 50 exemplares de cada vez.', { campo: 'quantidade' })
    if (dados.codigo && n > 1) throw new ErroValidacao('Com um código indicado, registe um exemplar de cada vez.', { campo: 'codigo' })
    for (let k = 0; k < n; k++) {
      const codigo = dados.codigo || (await this.biblioteca.proximoCodigo())
      await this.biblioteca.criarExemplar(o.id, validarExemplar({ ...dados, codigo }))
    }
    await this.auditoria.registar(ctx, { acao: 'adicionar_exemplares', colecao: 'biblioteca', alvoId: o.id, alvoTitulo: o.titulo, detalhes: { quantidade: n } })
    return this.#obra(o.id)
  }

  async editarExemplar(ctx, id, dados) {
    ctx.actor.exigir('biblioteca.gerir')
    const x = await this.biblioteca.exemplar(id)
    if (!x) throw new NaoEncontrado('Exemplar não encontrado.')
    const mudanca = validarExemplar(dados, x)
    if (x.emprestimos.length && mudanca.estado && !exemplarEmprestavel(mudanca) && mudanca.estado !== 'perdido') throw new Conflito('O exemplar está emprestado: registe primeiro a devolução.')
    await this.biblioteca.guardarExemplar(x.id, mudanca)
    return this.#obra(x.obraId)
  }

  async apagarExemplar(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const x = await this.biblioteca.exemplar(id)
    if (!x) throw new NaoEncontrado('Exemplar não encontrado.')
    if (x.emprestimos.length) throw new Conflito('O exemplar está emprestado: registe primeiro a devolução.')
    await this.biblioteca.apagarExemplar(x.id)
    await this.auditoria.registar(ctx, { acao: 'apagar_exemplar', colecao: 'biblioteca', alvoId: x.obraId, alvoTitulo: `${x.codigo} — ${x.obra.titulo}` })
    return this.#obra(x.obraId)
  }

  /*
    Importar o catálogo (do Excel): uma linha por obra — título, subtítulo, autores (separados por «;»), ano,
    editora, edição, ISBN, cota, assuntos, idioma, tipo, quantos exemplares e onde estão (ou os números de tombo,
    separados por «;»). A obra que já existe (o mesmo ISBN, ou o mesmo título, ano e primeiro autor) não se repete.
    simular: só diz o que faria.
  */
  async importar(ctx, { linhas = [], simular = true } = {}) {
    ctx.actor.exigir('biblioteca.gerir')
    if (!Array.isArray(linhas) || linhas.length > 20_000) throw new ErroValidacao('Envie até 20 000 linhas.', { campo: 'linhas' })
    const existentes = await this.biblioteca.listarObras()
    const chave = (o) => `${semAcentos(o.titulo)}|${o.ano ?? ''}|${semAcentos((o.autores ?? [])[0] ?? '')}`
    const porIsbn = new Set(existentes.map((o) => o.isbn).filter(Boolean))
    const porChave = new Set(existentes.map(chave))
    const r = { novas: 0, exemplares: 0, existentes: 0, erros: [] }
    for (const [i, x] of linhas.entries()) {
      try {
        const dados = validarObra({
          tipo: pelaChaveOuNome(x.tipo, TIPOS_OBRA, 'livro'), titulo: x.titulo, subtitulo: x.subtitulo ?? '', autores: x.autores ?? '', ano: x.ano || null,
          editora: x.editora ?? '', edicao: String(x.edicao ?? ''), isbn: x.isbn ? String(x.isbn) : null, cota: x.cota ?? '', assuntos: x.assuntos ?? '',
          idioma: pelaChaveOuNome(x.idioma, IDIOMAS, 'pt'), resumo: x.resumo ?? '',
        })
        if ((dados.isbn && porIsbn.has(dados.isbn)) || porChave.has(chave(dados))) { r.existentes++; continue }
        const codigos = String(x.codigos ?? '').split(/[;,\n]/).map((c) => c.trim().toUpperCase()).filter(Boolean)
        const n = codigos.length || Math.min(50, Math.max(0, Number(x.exemplares ?? 1) || 0))
        for (const c of codigos) validarExemplar({ codigo: c })
        if (!simular) {
          const o = await this.biblioteca.criarObra(dados)
          for (let k = 0; k < n; k++) await this.biblioteca.criarExemplar(o.id, validarExemplar({ codigo: codigos[k] || (await this.biblioteca.proximoCodigo()), localizacao: x.localizacao ?? '' }))
        }
        if (dados.isbn) porIsbn.add(dados.isbn)
        porChave.add(chave(dados))
        r.novas++
        r.exemplares += n
      } catch (e) {
        r.erros.push(`Linha ${i + 2}: ${e.message}`)
      }
    }
    if (!simular) await this.auditoria.registar(ctx, { acao: 'importar_catalogo', colecao: 'biblioteca', alvoTitulo: `${r.novas} obra(s), ${r.exemplares} exemplar(es)`, detalhes: { existentes: r.existentes, erros: r.erros.length } })
    return { ...r, simular }
  }

  /*
    Os dados de um livro pelo ISBN (Open Library): só se envia o ISBN. Sem internet no servidor, diz que não foi
    possível e preenche-se à mão.
  */
  async porIsbn(ctx, isbn) {
    ctx.actor.exigir('biblioteca.gerir')
    const n = normalizarIsbn(isbn)
    if (!n) throw new ErroValidacao('Indique o ISBN.', { campo: 'isbn' })
    let d
    try {
      const r = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${n}&format=json&jscmd=data`, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } })
      d = r.ok ? (await r.json())[`ISBN:${n}`] : null
    } catch {
      throw new Conflito('Não foi possível consultar o ISBN (o servidor não tem acesso à internet?). Preencha os dados à mão.')
    }
    if (!d) throw new NaoEncontrado('Não se encontrou este ISBN. Preencha os dados à mão.')
    const ano = Number(String(d.publish_date ?? '').match(/\d{4}/)?.[0]) || null
    return {
      isbn: n, titulo: d.title ?? '', subtitulo: d.subtitle ?? '', autores: (d.authors ?? []).map((a) => a.name).filter(Boolean),
      editora: (d.publishers ?? []).map((p) => p.name).filter(Boolean).join(', '), ano, assuntos: (d.subjects ?? []).slice(0, 8).map((x) => x.name ?? x).filter(Boolean),
      paginas: d.number_of_pages ?? null,
    }
  }

  async #ficheiro(o) {
    const f = o.ficheiroId && (await this.academico.ficheiro(o.ficheiroId))
    if (!f) throw new NaoEncontrado('Esta obra não tem versão digital.')
    return { caminho: this.privados.absoluto(f.caminho), nome: f.nome, tipo: f.tipo }
  }

  async digitalPainel(ctx, id) {
    ctx.actor.exigir('biblioteca.ver')
    return this.#ficheiro(await this.#obra(id))
  }

  // catálogo inteiro em Dublin Core (OAI-DC), para repositórios e catálogos coletivos
  async exportar(ctx) {
    ctx.actor.exigir('biblioteca.ver')
    const obras = await this.biblioteca.listarObras()
    return `<?xml version="1.0" encoding="UTF-8"?>\n<registos>\n${obras.map((o) => dublinCore(o)).join('\n')}\n</registos>\n`
  }

  // ---------- portal ----------

  // o que o leitor vê: sem quem tem o livro, só se está disponível e até quando
  #publica(o, conta) {
    const exemplares = o.exemplares.filter((x) => x.estado !== 'abatido' && x.estado !== 'perdido')
    const livres = exemplares.filter((x) => !x.emprestimo && exemplarEmprestavel(x)).length
    const proxima = exemplares.map((x) => x.emprestimo?.prazo).filter(Boolean).sort()[0] || null
    return {
      id: o.id, tipo: o.tipo, titulo: o.titulo, subtitulo: o.subtitulo, autores: o.autores, ano: o.ano, editora: o.editora, edicao: o.edicao, isbn: o.isbn,
      cota: o.cota, assuntos: o.assuntos, idioma: o.idioma, resumo: o.resumo, capa: o.capa, criadoEm: o.criadoEm,
      exemplares: exemplares.length, disponiveis: livres, devolucaoPrevista: livres ? null : proxima,
      // onde estão (na estante): a sala, a estante e a prateleira dos que estão disponíveis (ou de todos)
      localizacoes: [...new Set((exemplares.some((x) => !x.emprestimo) ? exemplares.filter((x) => !x.emprestimo) : exemplares).map(ondeEsta).filter(Boolean))],
      digital: o.ficheiroId ? { podeLer: podeLerDigital(o, conta), acesso: o.acesso, tamanho: o.ficheiro?.tamanho ?? null } : null,
    }
  }

  // ---------- o portal: só com a autorização do Comandante ----------

  // o bibliotecário pede para a obra aparecer no portal (ou retira-a); o Comandante aprova ou recusa em «Por aprovar»
  async pedirPortal(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const o = await this.#obra(id)
    if (o.portal === 'aprovado') throw new Conflito('Esta obra já está no portal.')
    if (o.portal === 'pedido') throw new Conflito('Já foi pedida: está à espera do Comandante.')
    const g = await this.biblioteca.guardarObra(o.id, { portal: 'pedido', portalPedidoPor: ctx.actor.nome || '', portalPedidoEm: this.relogio.agora(), portalMotivo: '' })
    await this.auditoria.registar(ctx, { acao: 'pedir_obra_portal', colecao: 'biblioteca', alvoId: o.id, alvoTitulo: o.titulo })
    return g
  }

  async retirarPortal(ctx, id) {
    ctx.actor.exigir('biblioteca.gerir')
    const o = await this.#obra(id)
    const g = await this.biblioteca.guardarObra(o.id, { portal: 'local' })
    await this.auditoria.registar(ctx, { acao: 'retirar_obra_portal', colecao: 'biblioteca', alvoId: o.id, alvoTitulo: o.titulo })
    return g
  }

  async paraAprovar(ctx) {
    if (!ctx.actor.pode('publicacoes.aprovar')) return []
    const l = await this.biblioteca.listarObras({ portal: 'pedido' })
    return l.map((o) => ({
      colecao: 'biblioteca_obras', id: String(o.id), titulo: o.titulo, pedidoPor: o.portalPedidoPor, pedidoEm: o.portalPedidoEm, ligacao: `/biblioteca/obras/${o.id}`,
      resumo: [o.autores.join('; '), TIPOS_OBRA[o.tipo], o.ano, o.exemplares?.length ? `${o.exemplares.length} exemplar(es)` : '', o.ficheiroId ? `versão digital (${ACESSOS_DIGITAL[o.acesso].toLowerCase()})` : ''].filter(Boolean).join(' · '),
    }))
  }

  async contarParaAprovar(ctx) {
    return ctx.actor.pode('publicacoes.aprovar') ? this.biblioteca.contarObrasNoPortal('pedido') : 0
  }

  async decidir(ctx, id, { decisao, motivo = '' }) {
    ctx.actor.exigir('publicacoes.aprovar')
    const o = await this.#obra(id)
    if (o.portal !== 'pedido') throw new Conflito('Esta obra já não está à espera de decisão.')
    const aprovar = decisao === 'aprovar'
    const g = await this.biblioteca.guardarObra(o.id, aprovar ? { portal: 'aprovado', portalMotivo: '' } : { portal: 'local', portalMotivo: String(motivo ?? '').slice(0, 500) })
    await this.auditoria.registar(ctx, { acao: aprovar ? 'aprovar_obra_portal' : 'recusar_obra_portal', colecao: 'biblioteca', alvoId: o.id, alvoTitulo: o.titulo, detalhes: aprovar ? undefined : { motivo } })
    return g
  }

  /*
    O catálogo público (no site, sem conta), como nas grandes bibliotecas: pesquisa, filtros por área (CDU), tipo,
    idioma, década e «disponível agora», com o número de obras em cada um, ordenação e páginas. Só as obras que o
    Comandante autorizou; sem quem as tem.
  */
  async catalogoPublico({ q = '', classe = '', tipo = '', idioma = '', decada = '', disponivel = false, ordem = 'titulo', pagina = 1 } = {}) {
    const todas = (await this.biblioteca.pesquisarObras({ q, soPortal: true, limite: 20_000 })).map((o) => this.#doSite(o))
    const filtrar = (excepto) => todas.filter((o) => (excepto === 'classe' || !classe || o.classe === classe) && (excepto === 'tipo' || !tipo || o.tipo === tipo)
      && (excepto === 'idioma' || !idioma || o.idioma === idioma) && (excepto === 'decada' || !decada || o.decada === decada) && (!disponivel || o.disponiveis > 0))
    const contar = (campo) => filtrar(campo).reduce((m, o) => { if (o[campo]) m[o[campo]] = (m[o[campo]] ?? 0) + 1; return m }, {})
    const ordenar = { titulo: (a, b) => a.titulo.localeCompare(b.titulo, 'pt'), autor: (a, b) => (a.autores[0] ?? '').localeCompare(b.autores[0] ?? '', 'pt'), ano: (a, b) => (b.ano ?? 0) - (a.ano ?? 0), novidades: (a, b) => b.criadoEm.localeCompare(a.criadoEm) }
    const l = filtrar().sort(ordenar[ordem] ?? ordenar.titulo)
    const porPagina = 24
    const p = Math.max(1, Math.min(Number(pagina) || 1, Math.ceil(l.length / porPagina) || 1))
    return {
      total: l.length, pagina: p, paginas: Math.ceil(l.length / porPagina) || 1, obras: l.slice((p - 1) * porPagina, p * porPagina),
      filtros: { classe: contar('classe'), tipo: contar('tipo'), idioma: contar('idioma'), decada: contar('decada') },
      nomes: { classes: CLASSES_CDU, tipos: TIPOS_OBRA, idiomas: IDIOMAS },
      acervo: { obras: todas.length, exemplares: todas.reduce((n, o) => n + o.exemplares, 0), novidades: [...todas].sort(ordenar.novidades).slice(0, 12) },
    }
  }

  async obraPublica(id) {
    return this.#doSite(await this.#doPortal(id), true)
  }

  #doSite(o, completo = false) {
    const p = this.#publica(o, null)
    return {
      id: p.id, tipo: p.tipo, titulo: p.titulo, subtitulo: p.subtitulo, autores: p.autores, ano: p.ano, editora: p.editora, edicao: p.edicao, isbn: p.isbn, cota: p.cota,
      assuntos: p.assuntos, idioma: p.idioma, capa: p.capa, criadoEm: p.criadoEm, exemplares: p.exemplares, disponiveis: p.disponiveis, digital: Boolean(o.ficheiroId),
      classe: classeCdu(o.cota), decada: o.ano ? `${Math.floor(o.ano / 10) * 10}` : '', ...(completo ? { resumo: p.resumo, localizacoes: p.localizacoes, devolucaoPrevista: p.devolucaoPrevista } : {}),
    }
  }

  async #doPortal(id) {
    const o = await this.#obra(id)
    if (o.portal !== 'aprovado') throw new NaoEncontrado('Obra não encontrada.')
    return o
  }

  async pesquisar(ctx, filtros = {}) {
    const l = await this.biblioteca.pesquisarObras({ ...filtros, soPortal: true, limite: 200 })
    return { tipos: TIPOS_OBRA, idiomas: IDIOMAS, regras: REGRAS_EMPRESTIMO[ctx.conta.tipo], obras: l.map((o) => this.#publica(o, ctx.conta)) }
  }

  async obraPortal(ctx, id) {
    const o = await this.#doPortal(id)
    const [reserva, ativos] = await Promise.all([this.biblioteca.reservaAbertaDe(ctx.conta.id, o.id), this.biblioteca.ativosDoLeitor(ctx.conta.id)])
    const comigo = ativos.find((e) => e.exemplar.obra.id === o.id)
    return {
      ...this.#publica(o, ctx.conta), tipos: TIPOS_OBRA, idiomas: IDIOMAS,
      minhaReserva: reserva ? { id: reserva.id, estado: reserva.estado, levantarAte: reserva.levantarAte } : null,
      comigo: comigo ? { prazo: comigo.prazo } : null,
    }
  }

  async digitalPortal(ctx, id) {
    const o = await this.#doPortal(id)
    if (!podeLerDigital(o, ctx.conta)) throw new NaoEncontrado('Esta obra não tem versão digital disponível para si.')
    return this.#ficheiro(o)
  }
}
