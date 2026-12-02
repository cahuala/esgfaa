/*
  O que espera pela aprovação (a lista «Por aprovar» do painel) e as decisões — o mesmo no painel e no Sistema do
  Comandante (que decide aqui, em nome do Comandante, pelo pedido assinado).
*/
export function criarPorAprovar(servicos) {
  const avisosGerais = servicos.administracaoEscolar.avisos
  const inqueritos = servicos.qualidade.inqueritos
  const aprovacoesEnsino = servicos.administracaoEscolar.aprovacoes
  async function listar(c) {
    const site = c.actor.pode('publicacoes.aprovar') ? [...(await servicos.conteudos.paraAprovar(c)), ...(await servicos.paginas.paraAprovar(c))] : []
    const contas = c.actor.pode('utilizadores.aprovar') ? (await servicos.utilizadores.listar(c)).filter((u) => u.aprovacao).map((u) => ({
      colecao: 'utilizadores', id: String(u.id), titulo: u.nome, tipo: u.aprovacao.tipo === 'criar' ? 'conta' : 'papel', pedidoPor: u.aprovacao.pedidoPor, pedidoEm: u.aprovacao.pedidoEm,
      email: u.email, papel: u.aprovacao.papel, de: u.aprovacao.de ?? null,
    })) : []
    const lista = [...site, ...(await servicos.biblioteca.catalogo.paraAprovar(c)), ...(await servicos.biblioteca.agendamentos.paraAprovar(c)), ...(await avisosGerais.paraAprovar(c)), ...(await inqueritos.paraAprovar(c)), ...(await servicos.interacoes.paraAprovar(c)), ...contas, ...(await aprovacoesEnsino.paraAprovar(c))]
    return lista.sort((a, b) => String(a.pedidoEm).localeCompare(String(b.pedidoEm)))
  }
  function decidir(c, colecao, id, body) {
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
