import { ErroValidacao, SemPermissao } from '../dominio/comum/erros.js'
import { Actor } from '../dominio/identidade/actor.js'

/*
  O que o Comandante decide e o que delega. Por cada tipo de decisão, o Comandante escolhe quem decide: ele próprio
  (por omissão) ou um papel (ex.: o Director de Ensino decide a publicação das notas; o Chefe da Biblioteca as
  visitas). O que delegou deixa de lhe aparecer em «Por aprovar» (e no Sistema do Comandante) e passa a aparecer a
  quem tem esse papel, que decide com a autoridade do Comandante só nesse tipo. As contas e os papéis do painel
  não se delegam. Fica em cada sistema (é lá que se decide); o Sistema do Comandante muda-as em todos.
*/
export const CATEGORIAS = {
  site: { nome: 'Publicações do site e comentários', permissao: 'publicacoes.aprovar', sistemas: ['site'] },
  portal: { nome: 'Avisos gerais e inquéritos do portal', permissao: 'publicacoes.aprovar', sistemas: ['escolar'] },
  biblioteca: { nome: 'Biblioteca: obras no portal e visitas', permissao: 'publicacoes.aprovar', sistemas: ['biblioteca'] },
  notas: { nome: 'Publicação de notas', permissao: 'academico.homologar', sistemas: ['escolar'] },
  distribuicao: { nome: 'Distribuição de docentes e directores de curso', permissao: 'academico.homologar', sistemas: ['escolar'] },
  certificados: { nome: 'Diplomas e certificados', permissao: 'academico.homologar', sistemas: ['escolar'] },
  ano_letivo: { nome: 'Fecho e reabertura do ano lectivo', permissao: 'academico.homologar', sistemas: ['escolar'] },
}
const DE_COLECAO = {
  paginas: 'site', comentarios: 'site', biblioteca_obras: 'biblioteca', visitas_biblioteca: 'biblioteca', avisos_gerais: 'portal', inqueritos: 'portal',
  publicacao_notas: 'notas', distribuicao_docente: 'distribuicao', director_curso: 'distribuicao', certificados_curso: 'certificados', ano_letivo: 'ano_letivo',
}
// as contas do painel e o primeiro passo do Director de Ensino nunca se delegam
const NUNCA = new Set(['utilizadores', 'distribuicao_director'])
// as outras colecções são publicações do site (notícias, eventos…)
export const categoriaDe = (colecao) => (NUNCA.has(colecao) ? null : DE_COLECAO[colecao] ?? 'site')
const NAO_RECEBEM = new Set(['administrador', 'comandante'])
const CHAVE = 'comandante-delegacoes'

export class ServicoDelegacoes {
  constructor({ paginas, papeis, auditoria, sistema = 'completo' }) {
    Object.assign(this, { paginas, papeis, auditoria, sistema })
  }

  categorias() {
    return Object.entries(CATEGORIAS).filter(([, c]) => this.sistema === 'completo' || c.sistemas.includes(this.sistema)).map(([id, c]) => ({ id, nome: c.nome }))
  }

  // { categoria: papel } (só as delegadas)
  async mapa() {
    const d = (await this.paginas.ler(CHAVE).catch(() => null)) ?? {}
    const validas = new Set(this.categorias().map((c) => c.id))
    return Object.fromEntries(Object.entries(d).filter(([k, v]) => validas.has(k) && typeof v === 'string' && v))
  }

  #exigirComandante(ctx) {
    if (ctx.actor.papel !== 'comandante') throw new SemPermissao('Só o Comandante escolhe o que delega.')
  }

  async ler(ctx) {
    this.#exigirComandante(ctx)
    const mapa = await this.mapa()
    const papeis = (await this.papeis.listar()).filter((p) => !NAO_RECEBEM.has(p.id)).map((p) => ({ id: p.id, nome: p.nome }))
    return { categorias: this.categorias().map((c) => ({ ...c, papel: mapa[c.id] ?? '' })), papeis }
  }

  async guardar(ctx, escolhas = {}) {
    this.#exigirComandante(ctx)
    const papeis = new Set((await this.papeis.listar()).map((p) => p.id))
    const validas = new Set(this.categorias().map((c) => c.id))
    const novo = {}
    for (const [k, v] of Object.entries(escolhas ?? {})) {
      if (!validas.has(k) || !v) continue
      if (!papeis.has(v) || NAO_RECEBEM.has(v)) throw new ErroValidacao(`Papel desconhecido: ${v}`, { campo: k })
      novo[k] = v
    }
    await this.paginas.guardar(CHAVE, novo, typeof ctx.actor.id === 'number' ? ctx.actor.id : null)
    await this.auditoria?.registar(ctx, { acao: 'delegar_decisoes', colecao: 'utilizadores', alvoTitulo: 'decisões delegadas pelo Comandante', detalhes: novo })
    return this.ler(ctx)
  }

  // as categorias que este papel decide por delegação (as que já decidia pela sua permissão não contam)
  async doActor(ctx) {
    const mapa = await this.mapa()
    return Object.entries(mapa).filter(([k, p]) => p === ctx.actor.papel && !ctx.actor.pode(CATEGORIAS[k].permissao)).map(([k]) => k)
  }

  // o contexto com a autoridade do Comandante só para esta categoria (se for delegada a este papel)
  async elevar(ctx, categoria) {
    if (!categoria) return null
    const mapa = await this.mapa()
    if (mapa[categoria] !== ctx.actor.papel) return null
    const a = ctx.actor
    return { ...ctx, actor: new Actor({ id: a.id, nome: a.nome, email: a.email, papel: a.papel, departamento: a.departamento, permissoes: [...a.permissoes, CATEGORIAS[categoria].permissao] }), porDelegacao: categoria }
  }
}
