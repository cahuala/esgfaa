import { CATEGORIAS, categoriaDe } from '../../../aplicacao/delegacoes.js'

/*
  O que espera pela aprovação (a lista «Por aprovar» do painel) e as decisões — o mesmo no painel e no Sistema do
  Comandante (que decide aqui, em nome do Comandante, pelo pedido assinado).
*/
export function criarPorAprovar(servicos) {
  const avisosGerais = servicos.administracaoEscolar.avisos
  const inqueritos = servicos.qualidade.inqueritos
  const aprovacoesEnsino = servicos.administracaoEscolar.aprovacoes
  const delegacoes = servicos.delegacoes
  async function todos(c) {
    const site = c.actor.pode('publicacoes.aprovar') ? [...(await servicos.conteudos.paraAprovar(c)), ...(await servicos.paginas.paraAprovar(c))] : []
    const contas = c.actor.pode('utilizadores.aprovar') ? (await servicos.utilizadores.listar(c)).filter((u) => u.aprovacao).map((u) => ({
      colecao: 'utilizadores', id: String(u.id), titulo: u.nome, tipo: u.aprovacao.tipo === 'criar' ? 'conta' : 'papel', pedidoPor: u.aprovacao.pedidoPor, pedidoEm: u.aprovacao.pedidoEm,
      email: u.email, papel: u.aprovacao.papel, de: u.aprovacao.de ?? null,
    })) : []
    const lista = [...site, ...(await servicos.biblioteca.catalogo.paraAprovar(c)), ...(await servicos.biblioteca.agendamentos.paraAprovar(c)), ...(await avisosGerais.paraAprovar(c)), ...(await inqueritos.paraAprovar(c)), ...(await servicos.interacoes.paraAprovar(c)), ...contas, ...(await aprovacoesEnsino.paraAprovar(c))]
    return lista
  }
  // o que é de quem pede: o que o Comandante delegou sai da lista dele e entra na de quem recebeu a delegação
  async function listar(c) {
    const mapa = delegacoes ? await delegacoes.mapa() : {}
    const meu = (x) => { const k = categoriaDe(x.colecao); return !k || !mapa[k] || mapa[k] === c.actor.papel }
    const lista = (await todos(c)).filter(meu)
    const vistos = new Set(lista.map((x) => `${x.colecao}/${x.id}`))
    for (const k of delegacoes ? await delegacoes.doActor(c) : []) {
      const e = await delegacoes.elevar(c, k)
      for (const x of (await todos(e)).filter((y) => categoriaDe(y.colecao) === k)) {
        if (vistos.has(`${x.colecao}/${x.id}`)) continue
        vistos.add(`${x.colecao}/${x.id}`)
        lista.push({ ...x, porDelegacao: CATEGORIAS[k].nome })
      }
    }
    return lista.sort((a, b) => String(a.pedidoEm).localeCompare(String(b.pedidoEm)))
  }
  async function decidir(c0, colecao, id, body) {
    // quem recebeu a delegação decide com a autoridade do Comandante (só nesse tipo de decisão)
    const c = (delegacoes && (await delegacoes.elevar(c0, categoriaDe(colecao)))) || c0
    // só a distribuição dos docentes distingue «refazer» de «rejeitar»; nas outras é recusar
    const corpo = colecao === 'distribuicao_docente' || body.decisao === 'aprovar' ? body : { ...body, decisao: 'recusar' }
    const f = {
      paginas: () => servicos.paginas.decidir(c, id, corpo),
      biblioteca_obras: () => servicos.biblioteca.catalogo.decidir(c, id, corpo),
      visitas_biblioteca: () => servicos.biblioteca.agendamentos.decidirComandante(c, id, corpo),
      avisos_gerais: () => avisosGerais.decidir(c, id, corpo),
      inqueritos: () => inqueritos.decidir(c, id, corpo),
      utilizadores: () => servicos.utilizadores.decidir(c, id, corpo),
      comentarios: () => servicos.interacoes.decidir(c, id, corpo),
      distribuicao_docente: () => aprovacoesEnsino.decidirDistribuicao(c, id, corpo),
      // o Director de Ensino: aprovar (vai ao Comandante) ou devolver à Repartição
      distribuicao_director: () => aprovacoesEnsino.decidirDirector(c, id, { decisao: corpo.decisao === 'aprovar' ? 'aprovar' : 'devolver', motivo: corpo.motivo }),
      publicacao_notas: () => aprovacoesEnsino.decidirNotas(c, id, corpo),
      director_curso: () => aprovacoesEnsino.decidirDirectorCurso(c, id, corpo),
      certificados_curso: () => servicos.administracaoEscolar.conclusao.decidirCertificados(c, id, corpo),
      ano_letivo: () => servicos.administracaoEscolar.anosLetivos.decidir(c, id, corpo),
    }[colecao] ?? (() => servicos.conteudos.decidirPublicacao(c, colecao, id, corpo))
    return f()
  }
  return { listar, decidir }
}
