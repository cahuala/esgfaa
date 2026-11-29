import { COLECOES } from '../dominio/conteudos/colecoes.js'
import { comparador, termosDe } from '../dominio/comum/procura.js'

/*
  A pesquisa em todo o sistema (o campo no cabeçalho do painel, em todos os sistemas): uma só caixa encontra, em
  cada área que a conta pode ver, o que bate com o que se escreveu — estudantes e docentes, turmas e cadeiras
  (Gestão Escolar), obras e leitores (Biblioteca), notícias, artigos, eventos, cursos e pessoas (Site) e contas
  (administração). Sem acentos, cada palavra tem de aparecer, perdoa uma letra errada. Cada área só entra se a conta
  tiver a permissão de a ver: a pesquisa nunca mostra o que o ecrã da área não mostraria.
*/
const COLECOES_SITE = ['noticias', 'artigos', 'eventos', 'revistas', 'cursos', 'pessoas']

export class ServicoProcuraGeral {
  constructor({ turmas, biblioteca, leituraBiblioteca, conteudos, utilizadores }) {
    Object.assign(this, { turmas, biblioteca, leituraBiblioteca, conteudos, utilizadores })
  }

  async procurar(ctx, q, anoLetivo) {
    const termos = termosDe(q)
    const r = { pessoas: [], turmas: [], cadeiras: [], obras: [], leitores: [], conteudos: [], contas: [] }
    if (!termos.length) return r
    const bate = comparador(termos)
    const pode = (p) => ctx.actor.pode(p)
    const tarefas = []

    if (pode('academico.ver') && this.turmas) {
      tarefas.push(this.turmas.procurar(ctx, q, anoLetivo).then((a) => Object.assign(r, a)))
    }
    if (pode('biblioteca.ver') && this.biblioteca) {
      tarefas.push(this.biblioteca.listarObras().then((obras) => {
        r.obras = obras.filter((o) => bate([o.titulo, o.subtitulo, ...(o.autores ?? []), o.cota, o.isbn, o.editora, ...(o.assuntos ?? [])].filter(Boolean).join(' ')))
          .slice(0, 8).map((o) => ({ id: o.id, titulo: o.titulo, autores: (o.autores ?? []).slice(0, 2).join(', '), cota: o.cota ?? '', ano: o.ano ?? null }))
      }))
      if (this.leituraBiblioteca) {
        tarefas.push(this.leituraBiblioteca.listarLeitores({ limite: 2000 }).then((ls) => {
          r.leitores = ls.filter((l) => bate([l.nome, l.numero, l.documento, l.nip, l.instituicao].filter(Boolean).join(' ')))
            .slice(0, 6).map((l) => ({ id: l.id, nome: l.nome, numero: l.numero, tipo: l.tipo, instituicao: l.instituicao ?? '' }))
        }))
      }
    }
    for (const colecao of COLECOES_SITE) {
      if (!pode(`${colecao}.ver`) || !this.conteudos) continue
      const def = COLECOES[colecao]
      tarefas.push(this.conteudos.listar(colecao).then((itens) => {
        for (const it of itens) {
          const d = it.dados ?? {}
          const titulo = d[def.titulo] ?? ''
          if (titulo && bate([titulo, d.resumo, d.sigla].filter(Boolean).join(' '))) r.conteudos.push({ colecao, chave: String(d[def.chave] ?? it.id), titulo, estado: it.estado })
        }
      }))
    }
    if (pode('utilizadores.ver') && this.utilizadores) {
      tarefas.push(this.utilizadores.listar().then((us) => {
        r.contas = us.filter((u) => bate(`${u.nome} ${u.email}`)).slice(0, 6).map((u) => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel }))
      }))
    }
    await Promise.all(tarefas.map((t) => t.catch(() => null)))
    r.conteudos = r.conteudos.slice(0, 10)
    return r
  }
}
