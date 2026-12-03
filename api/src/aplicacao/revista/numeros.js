import path from 'node:path'
import { Conflito, ErroValidacao, NaoEncontrado } from '../../dominio/comum/erros.js'
import { limparTexto } from '../../dominio/comum/texto.js'
import { LINGUAS_REVISTA, TIPOS_PECA, textoDoResumo } from './revista.js'
import { extrairDocx, extrairPdf } from './extrair.js'

/*
  A montagem dos números da revista:
    o texto para a revista — de cada texto aceite tira-se o texto do Word (com os subtítulos, as citações e as
      imagens) ou do PDF, revê-se e, para as outras línguas, o tradutor põe a tradução (o título, o resumo, o texto);
    o número — o número e o mês, o tema, a capa (a fotografia e a chamada), o editorial em cada língua e os textos
      aceites, pela ordem em que aparecem;
    a montagem — todos os dados de uma língua para o painel desenhar a revista paginada (como em papel) e imprimir
      o PDF; o sumário com as páginas guarda-se no fim, para o site.
*/
const EQUIPA = ['revista.gerir', 'revista.editar', 'revista.decidir', 'revista.traduzir', 'revista.paginar']
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const longo = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').slice(0, max)
const curto = (v, max) => limparTexto(String(v ?? '')).slice(0, max)
const lingua = (l) => {
  if (!LINGUAS_REVISTA.includes(l)) throw new ErroValidacao('Língua desconhecida.', { campo: 'lingua' })
  return l
}

export class ServicoNumerosRevista {
  constructor({ prisma, privados, auditoria, revista }) {
    Object.assign(this, { prisma, privados, auditoria, revista })
  }

  // ---------- o texto de cada artigo para a revista ----------
  async #texto(id) {
    const s = await this.prisma.revistaSubmissao.findUnique({ where: { id }, include: { ficheiros: { orderBy: { versao: 'desc' } }, seccao: true, noNumero: { include: { numero: { select: { id: true, numero: true } } } } } })
    if (!s) throw new NaoEncontrado('Texto não encontrado.')
    return s
  }

  async paginacao(ctx, id) {
    ctx.actor.exigir(...EQUIPA)
    const s = await this.#texto(id)
    return { id: s.id, lingua: s.lingua, titulo: s.titulo, resumo: textoDoResumo(s.resumo), estado: s.estado, paginacao: s.paginacao ?? {}, imagens: (s.imagens ?? []).map((i) => i.nome), numero: s.noNumero?.numero ?? null, temFicheiro: s.ficheiros.length > 0 }
  }

  // tirar o texto do ficheiro mais recente (a versão final) para a língua do texto; as imagens antigas saem
  async extrair(ctx, id) {
    ctx.actor.exigir('revista.editar', 'revista.paginar')
    const s = await this.#texto(id)
    const f = s.ficheiros[0]
    if (!f) throw new ErroValidacao('O texto não tem ficheiro.')
    const dados = this.privados.ler(f.caminho)
    let r
    try {
      if (f.tipo === DOCX || /\.docx$/i.test(f.nome)) r = extrairDocx(dados)
      else if (f.tipo === 'application/pdf') r = await extrairPdf(dados)
      else throw new Error('Os documentos .doc antigos não se lêem: peça a versão em .docx ou PDF, ou cole o texto à mão.')
    } catch (e) {
      throw new ErroValidacao(e.message || 'Não foi possível ler o ficheiro.')
    }
    for (const i of s.imagens ?? []) { try { this.privados.apagar(this.privados.absoluto(i.caminho)) } catch { /* já não existe */ } }
    const imagens = r.imagens.map((i) => ({ nome: i.nome, tipo: i.tipo, caminho: this.privados.guardar(i.dados, i.tipo).caminho }))
    const paginacao = { ...(s.paginacao ?? {}), [s.lingua]: { titulo: s.titulo, resumo: textoDoResumo(s.resumo), texto: longo(r.texto, 400_000) } }
    await this.prisma.revistaSubmissao.update({ where: { id }, data: { paginacao, imagens } })
    await this.auditoria.registar(ctx, { acao: 'extrair_texto_revista', colecao: 'revista', alvoId: id, alvoTitulo: `${s.codigo} — ${imagens.length} imagem(ns)` })
    return this.paginacao(ctx, id)
  }

  async guardarPaginacao(ctx, id, l, d) {
    ctx.actor.exigir('revista.editar', 'revista.paginar', 'revista.traduzir')
    const s = await this.#texto(id)
    const paginacao = { ...(s.paginacao ?? {}), [lingua(l)]: { titulo: curto(d.titulo, 300), resumo: longo(d.resumo, 4000), texto: longo(d.texto, 400_000) } }
    await this.prisma.revistaSubmissao.update({ where: { id }, data: { paginacao } })
    await this.auditoria.registar(ctx, { acao: 'paginacao_texto_revista', colecao: 'revista', alvoId: id, alvoTitulo: `${s.codigo} (${l})` })
    return this.paginacao(ctx, id)
  }

  async imagem(ctx, id, nome) {
    ctx.actor.exigir(...EQUIPA)
    const s = await this.#texto(id)
    const i = (s.imagens ?? []).find((x) => x.nome === nome)
    if (!i) throw new NaoEncontrado('Imagem não encontrada.')
    return { caminho: this.privados.absoluto(i.caminho), tipo: i.tipo, nome: i.nome }
  }

  // ---------- os números ----------
  async listar(ctx) {
    ctx.actor.exigir(...EQUIPA)
    const l = await this.prisma.revistaNumero.findMany({ orderBy: { numero: 'desc' }, include: { _count: { select: { itens: true } } } })
    return l.map(({ _count, capa, pdfs, ...n }) => ({ ...n, temCapa: Boolean(capa), textos: _count.itens, pdfs: Object.keys(pdfs ?? {}) }))
  }

  async numero(ctx, id) {
    const tiposPeca = (await this.revista?.tipos?.()) ?? TIPOS_PECA
    ctx.actor.exigir(...EQUIPA)
    const n = await this.prisma.revistaNumero.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: 'asc' }, include: { submissao: { include: { seccao: true } } } } } })
    if (!n) throw new NaoEncontrado('Número não encontrado.')
    const { capa, itens, pdfs, ...resto } = n
    return {
      ...resto, temCapa: Boolean(capa), pdfs: Object.keys(pdfs ?? {}),
      itens: itens.map(({ submissao: s }) => ({ id: s.id, codigo: s.codigo, titulo: s.titulo, tipo: s.tipo, tipoNome: tiposPeca[s.tipo] ?? s.tipo, lingua: s.lingua, autores: (s.autores ?? []).map((a) => a.nome), seccao: s.seccao ? { nome: s.seccao.nome, cor: s.seccao.cor } : null, linguas: Object.keys(s.paginacao ?? {}).filter((k) => s.paginacao[k]?.texto?.trim()) })),
    }
  }

  // os textos aceites que ainda não estão em nenhum número (para escolher)
  async disponiveis(ctx) {
    const tiposPeca = (await this.revista?.tipos?.()) ?? TIPOS_PECA
    ctx.actor.exigir(...EQUIPA)
    const l = await this.prisma.revistaSubmissao.findMany({ where: { estado: 'aceite', noNumero: null }, include: { seccao: true }, orderBy: { atualizadoEm: 'desc' } })
    return l.map((s) => ({ id: s.id, codigo: s.codigo, titulo: s.titulo, tipoNome: tiposPeca[s.tipo] ?? s.tipo, autores: (s.autores ?? []).map((a) => a.nome), seccao: s.seccao ? { nome: s.seccao.nome, cor: s.seccao.cor } : null, temTexto: Object.values(s.paginacao ?? {}).some((p) => p?.texto?.trim()) }))
  }

  async guardar(ctx, id, d) {
    ctx.actor.exigir('revista.paginar', 'revista.gerir')
    const atual = id ? await this.prisma.revistaNumero.findUnique({ where: { id } }) : null
    if (id && !atual) throw new NaoEncontrado('Número não encontrado.')
    const numero = Number(d.numero ?? atual?.numero)
    if (!Number.isInteger(numero) || numero < 1 || numero > 9999) throw new ErroValidacao('O número da revista (1, 2, 3…).', { campo: 'numero' })
    const data = String(d.data ?? atual?.data ?? '')
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(data)) throw new ErroValidacao('O mês da edição.', { campo: 'data' })
    const titulo = curto(d.titulo ?? atual?.titulo, 200)
    if (titulo.length < 3) throw new ErroValidacao('O tema do número.', { campo: 'titulo' })
    const editorial = {}
    for (const l of LINGUAS_REVISTA) {
      const e = d.editorial?.[l] ?? atual?.editorial?.[l]
      if (e && (e.titulo || e.texto)) editorial[l] = { titulo: curto(e.titulo, 200), texto: longo(e.texto, 20_000), assina: curto(e.assina, 300) }
    }
    const dados = { numero, data, titulo, capaTitulo: curto(d.capaTitulo ?? atual?.capaTitulo, 200), capaTexto: curto(d.capaTexto ?? atual?.capaTexto, 400), editorial }
    try {
      const n = atual ? await this.prisma.revistaNumero.update({ where: { id }, data: dados }) : await this.prisma.revistaNumero.create({ data: dados })
      await this.auditoria.registar(ctx, { acao: atual ? 'editar_numero_revista' : 'criar_numero_revista', colecao: 'revista', alvoId: n.id, alvoTitulo: `N.º ${numero} — ${titulo}` })
      return this.numero(ctx, n.id)
    } catch (e) {
      if (e?.code === 'P2002') throw new Conflito(`Já existe o número ${numero}.`)
      throw e
    }
  }

  async capa(ctx, id, ficheiro) {
    ctx.actor.exigir('revista.paginar', 'revista.gerir')
    const n = await this.prisma.revistaNumero.findUnique({ where: { id } })
    if (!n) { if (ficheiro?.caminho) this.privados.apagar(ficheiro.caminho); throw new NaoEncontrado('Número não encontrado.') }
    if (!ficheiro || !/^image\/(jpeg|png|webp)$/.test(ficheiro.tipo)) { if (ficheiro?.caminho) this.privados.apagar(ficheiro.caminho); throw new ErroValidacao('A capa é uma fotografia (JPG, PNG ou WebP), ao alto e com boa resolução.', { campo: 'ficheiro' }) }
    if (n.capa) { try { this.privados.apagar(this.privados.absoluto(n.capa)) } catch { /* já não existe */ } }
    await this.prisma.revistaNumero.update({ where: { id }, data: { capa: this.privados.relativo(ficheiro.caminho) } })
    return this.numero(ctx, id)
  }

  async ficheiroCapa(ctx, id) {
    ctx.actor.exigir(...EQUIPA)
    const n = await this.prisma.revistaNumero.findUnique({ where: { id } })
    if (!n?.capa) throw new NaoEncontrado('O número ainda não tem capa.')
    const ext = path.extname(n.capa).toLowerCase()
    return { caminho: this.privados.absoluto(n.capa), tipo: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg', nome: `capa-${n.numero}${ext}` }
  }

  // os textos do número, pela ordem (só aceites; um texto não pode estar em dois números)
  async definirTextos(ctx, id, ids) {
    ctx.actor.exigir('revista.paginar', 'revista.gerir')
    const n = await this.prisma.revistaNumero.findUnique({ where: { id } })
    if (!n) throw new NaoEncontrado('Número não encontrado.')
    const lista = [...new Set(ids.map(Number))]
    const ss = await this.prisma.revistaSubmissao.findMany({ where: { id: { in: lista } }, include: { noNumero: true } })
    for (const sid of lista) {
      const s = ss.find((x) => x.id === sid)
      if (!s) throw new ErroValidacao('Há um texto que não existe.')
      if (s.estado !== 'aceite') throw new ErroValidacao(`«${s.titulo}» ainda não foi aceite pelos directores.`)
      if (s.noNumero && s.noNumero.numeroId !== id) throw new Conflito(`«${s.titulo}» já está noutro número.`)
    }
    await this.prisma.$transaction([
      this.prisma.revistaNumeroItem.deleteMany({ where: { numeroId: id } }),
      this.prisma.revistaNumeroItem.createMany({ data: lista.map((submissaoId, ordem) => ({ numeroId: id, submissaoId, ordem })) }),
    ])
    await this.auditoria.registar(ctx, { acao: 'textos_numero_revista', colecao: 'revista', alvoId: id, alvoTitulo: `N.º ${n.numero}: ${lista.length} texto(s)` })
    return this.numero(ctx, id)
  }

  async apagar(ctx, id) {
    ctx.actor.exigir('revista.paginar', 'revista.gerir')
    const n = await this.prisma.revistaNumero.findUnique({ where: { id } })
    if (!n) throw new NaoEncontrado('Número não encontrado.')
    if (n.estado === 'fechado') throw new Conflito('O número está fechado (já publicado): não se apaga.')
    await this.prisma.revistaNumero.delete({ where: { id } })
    if (n.capa) { try { this.privados.apagar(this.privados.absoluto(n.capa)) } catch { /* já não existe */ } }
    for (const c of Object.values(n.pdfs ?? {})) { try { this.privados.apagar(this.privados.absoluto(c)) } catch { /* já não existe */ } }
    await this.auditoria.registar(ctx, { acao: 'apagar_numero_revista', colecao: 'revista', alvoId: id, alvoTitulo: `N.º ${n.numero}` })
  }

  /*
    Tudo o que o painel precisa para desenhar o número numa língua: a revista (o nome, o ISSN…), o número, as secções
    e os textos (na língua pedida; sem tradução, na língua original, marcados). As imagens e a capa pedem-se à parte.
  */
  async montagem(ctx, id, l) {
    const tiposPeca = (await this.revista?.tipos?.()) ?? TIPOS_PECA
    ctx.actor.exigir(...EQUIPA)
    lingua(l)
    const n = await this.prisma.revistaNumero.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: 'asc' }, include: { submissao: { include: { seccao: true } } } } } })
    if (!n) throw new NaoEncontrado('Número não encontrado.')
    const revista = await this.revista.infoPublica()
    const textos = n.itens.map(({ submissao: s }) => {
      const p = s.paginacao?.[l]?.texto?.trim() ? s.paginacao[l] : s.paginacao?.[s.lingua]
      return {
        id: s.id, tipo: s.tipo, tipoNome: tiposPeca[s.tipo] ?? s.tipo, lingua: p === s.paginacao?.[l] ? l : s.lingua, traduzido: Boolean(s.paginacao?.[l]?.texto?.trim()),
        titulo: p?.titulo || s.titulo, resumo: p?.resumo ?? textoDoResumo(s.resumo), texto: p?.texto ?? '', palavras: s.palavras,
        autores: (s.autores ?? []).map((a) => ({ nome: a.nome, instituicao: a.instituicao })), seccao: s.seccao ? { nome: s.seccao.nome?.[l] || s.seccao.nome?.pt, cor: s.seccao.cor } : null,
        imagens: (s.imagens ?? []).map((i) => i.nome),
      }
    })
    const { capa, itens, pdfs, ...numero } = n
    void itens; void pdfs
    return { lingua: l, revista, numero: { ...numero, temCapa: Boolean(capa), editorial: n.editorial?.[l] ?? n.editorial?.pt ?? null }, textos, semTexto: textos.filter((x) => !x.texto.trim()).map((x) => x.titulo) }
  }

  // depois de montado: o sumário com as páginas (para o site) e, se se pedir, o número fica fechado
  async guardarSumario(ctx, id, l, { linhas, fechar = false }) {
    ctx.actor.exigir('revista.paginar', 'revista.gerir')
    const n = await this.prisma.revistaNumero.findUnique({ where: { id } })
    if (!n) throw new NaoEncontrado('Número não encontrado.')
    const sumario = { ...(n.sumario ?? {}), [lingua(l)]: (linhas ?? []).slice(0, 200).map((x) => ({ titulo: curto(x.titulo, 300), autor: curto(x.autor, 300), pagina: Math.max(0, Math.min(999, Number(x.pagina) || 0)), seccao: curto(x.seccao, 100) })) }
    await this.prisma.revistaNumero.update({ where: { id }, data: { sumario, ...(fechar ? { estado: 'fechado' } : {}) } })
    if (fechar) await this.auditoria.registar(ctx, { acao: 'fechar_numero_revista', colecao: 'revista', alvoId: id, alvoTitulo: `N.º ${n.numero}` })
    return this.numero(ctx, id)
  }

  /*
    Publicar no site: o PDF impresso de uma língua (o que saiu de «Montar em papel»). Com o PDF, o número fecha-se e
    aparece no site (a capa, o sumário com as páginas e o PDF para ler e descarregar). Sem PDF (null), sai do site.
  */
  async guardarPdf(ctx, id, l, ficheiro) {
    ctx.actor.exigir('revista.paginar', 'revista.gerir')
    const apagarRecebido = () => { if (ficheiro?.caminho) this.privados.apagar(ficheiro.caminho) }
    const n = await this.prisma.revistaNumero.findUnique({ where: { id } })
    if (!n) { apagarRecebido(); throw new NaoEncontrado('Número não encontrado.') }
    try { lingua(l) } catch (e) { apagarRecebido(); throw e }
    if (ficheiro && (ficheiro.tipo !== 'application/pdf' || (this.privados.confirmarTipo && !this.privados.confirmarTipo(ficheiro.caminho, ficheiro.tipo)))) { apagarRecebido(); throw new ErroValidacao('Envie o PDF da revista (o que se guardou ao imprimir).', { campo: 'ficheiro' }) }
    const pdfs = { ...(n.pdfs ?? {}) }
    if (pdfs[l]) { try { this.privados.apagar(this.privados.absoluto(pdfs[l])) } catch { /* já não existe */ } }
    if (ficheiro) pdfs[l] = this.privados.relativo(ficheiro.caminho); else delete pdfs[l]
    await this.prisma.revistaNumero.update({ where: { id }, data: { pdfs, ...(ficheiro ? { estado: 'fechado' } : {}) } })
    await this.auditoria.registar(ctx, { acao: ficheiro ? 'publicar_numero_revista' : 'retirar_numero_revista', colecao: 'revista', alvoId: id, alvoTitulo: `N.º ${n.numero} (${l})` })
    return this.numero(ctx, id)
  }

  // ---------- para o site (sem sessão): só os números publicados ----------
  async publicados(l = 'pt') {
    const ling = LINGUAS_REVISTA.includes(l) ? l : 'pt'
    const lista = await this.prisma.revistaNumero.findMany({ where: { estado: 'fechado' }, orderBy: [{ data: 'desc' }, { numero: 'desc' }] })
    return lista.filter((n) => Object.keys(n.pdfs ?? {}).length).map((n) => {
      const pdfs = n.pdfs ?? {}
      const lp = pdfs[ling] ? ling : pdfs.pt ? 'pt' : Object.keys(pdfs)[0]
      const sumario = n.sumario?.[lp] ?? n.sumario?.pt ?? []
      return {
        id: n.id, slug: `n-${n.numero}-${n.data}`, numero: n.numero, data: `${n.data}-01`, titulo: n.titulo, resumo: n.capaTexto || n.editorial?.[lp]?.titulo || '',
        temCapa: Boolean(n.capa), lingua: lp, linguas: Object.keys(pdfs), sumario: sumario.map((x) => ({ titulo: x.titulo, autor: x.autor, pagina: x.pagina })),
      }
    })
  }

  async ficheiroPublico(id, tipo, l = 'pt') {
    const n = await this.prisma.revistaNumero.findUnique({ where: { id } })
    const pdfs = n?.pdfs ?? {}
    if (!n || n.estado !== 'fechado' || !Object.keys(pdfs).length) throw new NaoEncontrado('Número não publicado.')
    if (tipo === 'capa') {
      if (!n.capa) throw new NaoEncontrado('Sem capa.')
      const ext = path.extname(n.capa).toLowerCase()
      return { caminho: this.privados.absoluto(n.capa), tipo: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg', nome: `capa-${n.numero}${ext}` }
    }
    const lp = pdfs[l] ? l : pdfs.pt ? 'pt' : Object.keys(pdfs)[0]
    return { caminho: this.privados.absoluto(pdfs[lp]), tipo: 'application/pdf', nome: `Revista-ESG-N${n.numero}-${lp}.pdf` }
  }

  async reabrir(ctx, id) {
    ctx.actor.exigir('revista.gerir')
    await this.prisma.revistaNumero.update({ where: { id }, data: { estado: 'rascunho' } })
    return this.numero(ctx, id)
  }
}
