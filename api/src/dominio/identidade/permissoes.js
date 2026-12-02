/*
  Controlo de acesso por papéis (RBAC).
  Cada permissão é "recurso.acao". Os papéis guardam a lista de permissões na base de dados
  e editam-se no painel; o papel "administrador" é de sistema e tem sempre tudo.
*/

const CONTEUDOS = ['noticias', 'artigos', 'eventos', 'cursos', 'pessoas', 'revistas', 'publicidade']

// catálogo usado pelo painel para desenhar a grelha de permissões
export const RECURSOS = [
  ...CONTEUDOS.map((r) => ({ id: r, acoes: ['ver', 'criar', 'editar', 'apagar', 'publicar'] })),
  { id: 'paginas', acoes: ['ver', 'editar'] },
  // aprovar: a equipa de comunicação revê os comentários dos visitantes antes de irem ao Comandante
  { id: 'comentarios', acoes: ['ver', 'apagar', 'aprovar'] },
  { id: 'contactos', acoes: ['ver', 'gerir'] },
  // conselho: Director de Ensino (juízo ampliativo, proposta, Conselho de Curso); homologar: Comandante
  { id: 'academico', acoes: ['ver', 'gerir', 'notas', 'conselho', 'homologar', 'distribuir'] },
  { id: 'pessoal', acoes: ['ver', 'registar'] },
  { id: 'biblioteca', acoes: ['ver', 'gerir'] },
  { id: 'integridade', acoes: ['ver', 'gerir'] },
  { id: 'estatisticas', acoes: ['ver'] },
  // aprovar: contas novas e mudanças de papel só valem com o Comandante
  { id: 'utilizadores', acoes: ['ver', 'criar', 'editar', 'aprovar'] },
  { id: 'papeis', acoes: ['ver', 'gerir'] },
  { id: 'atividades', acoes: ['ver'] },
  { id: 'seguranca', acoes: ['ver', 'gerir'] },
  // aprovar: só com isto um conteúdo do site (notícia, artigo, evento, página…) chega ao público — o Comandante
  { id: 'publicacoes', acoes: ['aprovar'] },
  // a revista (Sistema da Revista): gerir = configuração, secções e equipa; editar = secretaria e edição (receber,
  // encaminhar, montar os números); avaliar = avaliador científico (só o que lhe pedem, às cegas); decidir = director
  // (o texto só é aceite com o «sim» de todos os directores); traduzir e paginar = a produção
  { id: 'revista', acoes: ['ver', 'gerir', 'editar', 'avaliar', 'decidir', 'traduzir', 'paginar'] },
]

export const TODAS = RECURSOS.flatMap((r) => r.acoes.map((a) => `${r.id}.${a}`))

// permissões só do Comandante: nenhuma — o Administrador pode fazer tudo o que o Comandante faz (decisão da Escola,
// 30/11/2026: aprovar publicações e contas, homologar as classificações, aprovar a distribuição dos docentes)
export const SO_DO_COMANDANTE = []
export const DO_ADMINISTRADOR = TODAS.filter((p) => !SO_DO_COMANDANTE.includes(p))

const conteudo = (recursos, acoes) => recursos.flatMap((r) => acoes.map((a) => `${r}.${a}`))

// o Director de Ensino vê tudo do Ensino
// o Comandante pode fazer tudo no painel (vê, gere e aprova); o nome fica por compatibilidade
export const VER_TUDO_COMANDANTE = [...TODAS]
export const VER_ENSINO = ['academico.ver', 'academico.conselho', 'cursos.ver', 'integridade.ver', 'biblioteca.ver', 'pessoal.ver']
// o que estes papéis têm sempre (os já criados recebem o que falta ao arrancar)
// o Director de Ensino revê e aprova a lista dos docentes do ano (antes do Comandante)
export const MINIMOS = { comandante: VER_TUDO_COMANDANTE, director_ensino: [...VER_ENSINO, 'academico.distribuir'], gabinete_ensino: VER_ENSINO, area_cientifica: VER_ENSINO, director_curso: VER_ENSINO }

export const PAPEIS_PADRAO = [
  {
    id: 'administrador',
    nome: 'Administrador',
    descricao: 'Acesso total, incluindo utilizadores, papéis, registo de actividades e as aprovações do Comandante.',
    sistema: 1,
    permissoes: DO_ADMINISTRADOR,
  },
  {
    id: 'editor_chefe',
    nome: 'Editor-chefe',
    descricao: 'Gere e publica todos os conteúdos, páginas, publicidade e comentários.',
    sistema: 0,
    permissoes: [
      ...conteudo(CONTEUDOS, ['ver', 'criar', 'editar', 'apagar', 'publicar']),
      'paginas.ver', 'paginas.editar', 'comentarios.ver', 'comentarios.apagar', 'comentarios.aprovar', 'contactos.ver', 'contactos.gerir', 'estatisticas.ver',
    ],
  },
  {
    id: 'redator',
    nome: 'Redactor',
    descricao: 'Escreve notícias, artigos e eventos como rascunho; um editor-chefe revê e publica.',
    sistema: 0,
    permissoes: [
      ...conteudo(['noticias', 'artigos', 'eventos'], ['ver', 'criar', 'editar']),
      'pessoas.ver', 'comentarios.ver',
    ],
  },
  {
    id: 'moderador',
    nome: 'Moderador',
    descricao: 'Revê os comentários dos visitantes (antes de irem ao Comandante) e remove os que não servem.',
    sistema: 0,
    permissoes: ['noticias.ver', 'artigos.ver', 'eventos.ver', 'comentarios.ver', 'comentarios.apagar', 'comentarios.aprovar'],
  },
  {
    id: 'secretaria',
    nome: 'Repartição de Administração Escolar',
    descricao: 'Turmas, matrículas e inscrições (de quem o Pessoal e Quadros registou), cadeiras, alocação de docentes, programas, pautas, horários, documentos e pedidos.',
    sistema: 0,
    permissoes: ['cursos.ver', 'academico.ver', 'academico.gerir', 'academico.notas', 'integridade.ver', 'integridade.gerir'],
  },
  {
    id: 'director_ensino',
    nome: 'Director de Ensino',
    descricao: 'Vê tudo o que é do Ensino; revê e aprova a lista dos docentes de cada ano lectivo (antes do Comandante); juízo ampliativo dos auditores, proposta das classificações finais e confirmação em Conselho de Curso.',
    sistema: 0,
    permissoes: [...VER_ENSINO, 'academico.distribuir'],
  },
  {
    id: 'gabinete_ensino',
    nome: 'Gabinete do Director de Ensino',
    descricao: 'O apoio do Director de Ensino (órgãos de apoio, secretaria de ensino, planeamento e coordenação): vê tudo o que é do Ensino, sem alterar.',
    sistema: 0,
    permissoes: VER_ENSINO,
  },
  {
    id: 'area_cientifica',
    nome: 'Área Científica',
    descricao: 'Os departamentos e as secções de estudos da Direcção de Ensino: vê os cursos, as turmas, as cadeiras, os programas, as pautas e a originalidade dos trabalhos, sem alterar.',
    sistema: 0,
    permissoes: VER_ENSINO,
  },
  {
    id: 'director_curso',
    nome: 'Director de Curso',
    descricao: 'Proposto pela Repartição de Administração Escolar para um curso e aprovado pelo Comandante: vê tudo o que é do Ensino (as turmas, as pautas e o Conselho de Curso do seu curso), sem alterar.',
    sistema: 0,
    permissoes: VER_ENSINO,
  },
  {
    id: 'comandante',
    nome: 'Comandante da ESG',
    descricao: 'Pode fazer tudo no painel: vê, gere e aprova (homologa as classificações finais, autoriza alterações de notas, aprova a distribuição dos docentes, o que se publica no site e as contas novas). O que ele próprio faz já fica aprovado.',
    sistema: 0,
    permissoes: VER_TUDO_COMANDANTE,
  },
  {
    id: 'pessoal_quadros',
    nome: 'Repartição de Pessoal e Quadros',
    descricao: 'Regista estudantes e docentes (dados pessoais, posto, NIP e conta do portal); não trata da vida académica.',
    sistema: 0,
    permissoes: ['pessoal.ver', 'pessoal.registar'],
  },
  {
    id: 'bibliotecario',
    nome: 'Bibliotecário',
    descricao: 'Catálogo da biblioteca (obras, exemplares, versões digitais), empréstimos, devoluções e atrasos.',
    sistema: 0,
    permissoes: ['biblioteca.ver', 'biblioteca.gerir'],
  },
  {
    id: 'ciberseguranca',
    nome: 'Responsável de Cibersegurança',
    descricao: 'Centro de segurança: tentativas de entrada, ataques e IP suspeitos, bloquear e desbloquear endereços; consulta o registo de actividades. Não edita conteúdos nem utilizadores.',
    sistema: 0,
    permissoes: ['seguranca.ver', 'seguranca.gerir', 'atividades.ver'],
  },
  // ---- a equipa da revista (Sistema da Revista)
  {
    id: 'director_revista',
    nome: 'Director da Revista',
    descricao: 'Decide sobre cada texto (aprovar, pedir correcções ou recusar): o Comandante da Escola e o Assessor da Cooperação Russa. Um texto só é aceite com o «sim» de todos os directores.',
    sistema: 0,
    permissoes: ['revista.ver', 'revista.decidir'],
  },
  {
    id: 'editor_revista',
    nome: 'Editor-chefe da Revista',
    descricao: 'Configura a revista (secções, equipa, e-mail), recebe e encaminha os textos, escolhe os avaliadores e envia à decisão dos directores.',
    sistema: 0,
    permissoes: ['revista.ver', 'revista.gerir', 'revista.editar'],
  },
  {
    id: 'secretaria_revista',
    nome: 'Secretaria Editorial',
    descricao: 'Recebe os textos (pelo sistema e por e-mail), confere, encaminha para avaliação e acompanha os prazos.',
    sistema: 0,
    permissoes: ['revista.ver', 'revista.editar'],
  },
  {
    id: 'avaliador_revista',
    nome: 'Avaliador científico',
    descricao: 'Avalia, às cegas, os textos que lhe pedem: dá o parecer (aceitar, correcções, recusar) e os comentários para o autor e para o editor.',
    sistema: 0,
    permissoes: ['revista.avaliar'],
  },
  {
    id: 'tradutor_revista',
    nome: 'Tradutor / Revisor da Revista',
    descricao: 'Traduz e revê os textos aceites, língua a língua.',
    sistema: 0,
    permissoes: ['revista.ver', 'revista.traduzir'],
  },
  {
    id: 'paginador_revista',
    nome: 'Paginador da Revista',
    descricao: 'Monta e pagina os números no formato de revista.',
    sistema: 0,
    permissoes: ['revista.ver', 'revista.paginar'],
  },
  {
    id: 'analista',
    nome: 'Analista',
    descricao: 'Consulta estatísticas de visitas e de publicidade, sem editar.',
    sistema: 0,
    permissoes: ['estatisticas.ver', 'publicidade.ver', 'noticias.ver', 'eventos.ver', 'artigos.ver'],
  },
]

export const ADMINISTRADOR = 'administrador'

// guarda só permissões que existem (evita lixo enviado pelo painel) e garante que
// qualquer ação sobre um recurso inclui "ver" esse recurso
export function limparPermissoes(lista) {
  const validas = new Set((Array.isArray(lista) ? lista : []).filter((p) => TODAS.includes(p)))
  for (const p of [...validas]) {
    const ver = `${p.split('.')[0]}.ver`
    if (TODAS.includes(ver)) validas.add(ver)
  }
  return TODAS.filter((p) => validas.has(p))
}

/*
  Sistemas separados: cada instalação do painel só trata do que é seu (as contas e os papéis são os mesmos).
    site    — o Sistema de Gestão do Site: conteúdos, páginas, comentários, mensagens, publicidade, estatísticas;
    escolar — o Sistema de Gestão Escolar: o ensino, o registo de estudantes e docentes, a integridade;
    biblioteca — o Sistema de Biblioteca: o catálogo, os exemplares, os empréstimos e as reservas;
    ciberseguranca — o Sistema de Cibersegurança: só a segurança e a monitorização de todos os sistemas.
  O que fica em todos: utilizadores, papéis, actividades, segurança. Na instalação completa, tudo.
*/
const DO_SITE = new Set([...CONTEUDOS, 'paginas', 'comentarios', 'contactos', 'estatisticas', 'publicacoes'])
const DO_ESCOLAR = new Set(['academico', 'pessoal', 'integridade'])
const DA_BIBLIOTECA = new Set(['biblioteca'])
const DA_REVISTA = new Set(['revista'])
export function permissoesDoSistema(permissoes, sistema = 'completo') {
  // o Sistema da Revista: só a revista e a administração do sistema (contas, papéis, actividades, segurança)
  if (sistema === 'revista') return [...permissoes].filter((p) => ['revista', 'utilizadores', 'papeis', 'atividades', 'seguranca'].includes(p.split('.')[0]))
  // o Sistema do Comandante: só a administração do próprio sistema (o resto decide-se em cada sistema, pela ligação)
  if (sistema === 'comandante') return [...permissoes].filter((p) => ['utilizadores', 'papeis', 'atividades', 'seguranca'].includes(p.split('.')[0]))
  if (sistema === 'ciberseguranca') return [...permissoes].filter((p) => ['seguranca', 'utilizadores', 'papeis', 'atividades'].includes(p.split('.')[0]))
  if (!['site', 'escolar', 'biblioteca'].includes(sistema)) return [...permissoes]
  const fora = new Set([...(sistema === 'site' ? [] : DO_SITE), ...(sistema === 'escolar' ? [] : DO_ESCOLAR), ...(sistema === 'biblioteca' ? [] : DA_BIBLIOTECA), ...DA_REVISTA])
  // na Gestão Escolar, os cursos vêm do site (só se vêem: escolher o curso de uma turma); as pessoas registam-se só
  // no Sistema de Pessoal (a Gestão Escolar consulta as fichas, não regista ninguém)
  return [...permissoes].filter((p) => (!fora.has(p.split('.')[0]) || (sistema === 'escolar' && p === 'cursos.ver')) && !(sistema === 'escolar' && p === 'pessoal.registar'))
}
