# Referência da API da Gestão Escolar, Site, Biblioteca e Portal (`api/`)

> Gerado por `node scripts/documentar-api.mjs` a partir do código (não editar à mão). 509 rotas.

Um só código (`api/`) serve vários sistemas separados, conforme `SISTEMA` (escolar, site, biblioteca, ciberseguranca, online): cada um só monta as rotas que lhe pertencem (ver `api/src/interfaces/http/app.js`). Respostas em JSON; erros como `{ "erro": "mensagem", "codigo": "..." }` com o estado HTTP certo (400 validação, 401 sem sessão, 403 sem permissão, 404, 409 conflito, 429 limite). As entradas são validadas com zod (`api/src/interfaces/http/esquemas.js`); a coluna «Validação» diz que esquema valida os parâmetros (`params`), a consulta (`query`) e o corpo (`body`).

## Público (site e biblioteca no site)

Sem sessão. Conteúdos do site, contactos, comentários e gostos, a biblioteca no site (catálogo aprovado pelo Comandante e marcação de visitas). Os formulários pedem a prova anti-robô (desafio de trabalho, sem serviços externos). Limite de pedidos por IP.

Ficheiro: [`api/src/interfaces/http/rotas/publico.js`](../../api/src/interfaces/http/rotas/publico.js) · 20 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/publico/calendario/:token` | params: esquema na rota | `ensino.calendario.ical` | calendário assinado (iCal): o endereço secreto substitui a sessão |
| `GET` | `/api/publico/certificados/:codigo` | params: esquema na rota | `ensino.progresso.verificarCertificado` | verificação pública de um certificado do portal pelo código |
| `GET` | `/api/publico/conteudo` |  | `paginas.todas` | todo o conteúdo do site num só pedido (o site é pequeno e assim abre mais depressa) |
| `GET` | `/api/publico/videos-curtos` |  | `conteudos.todosPublicados` | destaques e actividades realizadas (eventos já passados; notícias em destaque, recentes ou com vídeo), para o Portal |
| `GET` | `/api/publico/interacoes/:colecao/:id` | params: pItem, query: consultaVisitante | `interacoes.resumo` |  |
| `POST` | `/api/publico/interacoes/:colecao/:id/visualizacao` | params: pItem, body: corpoVisitante | `interacoes.registarVisualizacao` |  |
| `POST` | `/api/publico/interacoes/:colecao/:id/gosto` | params: pItem, body: corpoVisitante | `interacoes.alternarGosto` |  |
| `GET` | `/api/publico/eventos` |  |  | avisos instantâneos: um comentário aprovado aparece logo a quem está a ler a notícia |
| `GET` | `/api/publico/biblioteca/desafio` |  |  |  |
| `GET` | `/api/publico/biblioteca/espaco` |  | `biblioteca.leitura.espacoPortal` |  |
| `GET` | `/api/publico/biblioteca/catalogo` | query: esquema na rota | `biblioteca.catalogo.catalogoPublico` | o catálogo público (só as obras autorizadas pelo Comandante; sem quem as tem) e o calendário do mês |
| `GET` | `/api/publico/biblioteca/catalogo/:id` | params: esquema na rota | `biblioteca.catalogo.obraPublica` |  |
| `GET` | `/api/publico/biblioteca/mes` | query: esquema na rota | `ag.mes` |  |
| `GET` | `/api/publico/biblioteca/disponibilidade` | query: esquema na rota | `ag.disponibilidade` |  |
| `POST` | `/api/publico/biblioteca/agendamentos` | body: esquema na rota | `ag.agendar` |  |
| `GET` | `/api/publico/biblioteca/agendamentos/:codigo` | params: pCodigo | `ag.consultar` |  |
| `POST` | `/api/publico/biblioteca/agendamentos/:codigo/cancelar` | params: pCodigo | `ag.cancelar` |  |
| `POST` | `/api/publico/visita` | body: visita | `estatisticas.registarVisita` |  |
| `POST` | `/api/publico/publicidade/:id/impressao` | params: pBanner | `estatisticas.contarBanner` |  |
| `POST` | `/api/publico/publicidade/:id/clique` | params: pBanner | `estatisticas.contarBanner` |  |

## Painel de administração

Sessão do painel em cookie HttpOnly (`/api/admin/entrar`), só a partir das redes internas configuradas (`PAINEL_REDES`). Cada serviço confirma a permissão do papel (`actor.exigir("recurso.acao")`): as regras estão no servidor, não no menu. Os papéis que a exigem só passam do perfil depois de ligar a verificação em dois passos.

Ficheiro: [`api/src/interfaces/http/rotas/admin.js`](../../api/src/interfaces/http/rotas/admin.js) · 71 rotas.

#### Sessão

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/desafio` |  |  |  |
| `GET` | `/api/admin/eventos` |  |  | avisos instantâneos: contadores e listas do painel atualizam-se sem recarregar |
| `GET` | `/api/admin/eu` |  | `sessao.eu` |  |
| `GET` | `/api/admin/eu/privacidade` |  | `privacidade.avisoUtilizador` |  |
| `POST` | `/api/admin/eu/privacidade` |  | `privacidade.aceitarUtilizador` |  |
| `GET` | `/api/admin/privacidade/pedidos` |  | `privacidade.listarPedidos` |  |
| `PUT` | `/api/admin/privacidade/pedidos/:id` | params: pId, body: respostaPedidoDados | `privacidade.responder` |  |
| `POST` | `/api/admin/traduzir` | body: traduzirTextos | `traducaoDados.traduzir` |  |
| `POST` | `/api/admin/sair` |  | `sessao.sair` |  |
| `PUT` | `/api/admin/eu/senha` | body: mudarSenha | `sessao.mudarSenha` |  |
| `GET` | `/api/admin/eu/2fa` |  | `df.estado` |  |
| `POST` | `/api/admin/eu/2fa/iniciar` |  | `df.iniciar` |  |
| `POST` | `/api/admin/eu/2fa/confirmar` | body: codigo2fa | `df.confirmar` |  |
| `POST` | `/api/admin/eu/2fa/codigos` | body: codigo2fa | `df.novosCodigos` |  |
| `POST` | `/api/admin/eu/2fa/desligar` | body: desligar2fa | `sessao.utilizadores.porId` |  |
| `POST` | `/api/admin/utilizadores/:id/2fa/repor` | params: pNumero | `df.repor` |  |

#### Painel e estatísticas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/painel` |  | `estatisticas.painel` |  |
| `GET` | `/api/admin/procurar` | query: esquema na rota | `procuraGeral.procurar` | a pesquisa em todo o sistema: cada área só entra se a conta a puder ver |

#### À espera do Comandante: o site, os avisos e inquéritos do portal, as contas do painel

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/publicacoes` |  | `conteudos.paraAprovar` |  |
| `GET` | `/api/admin/publicacoes/contagem` |  | `conteudos.contarParaAprovar` |  |
| `POST` | `/api/admin/publicacoes/:colecao/:id/decisao` | params: esquema na rota, body: decisaoPublicacao | `decidir` |  |
| `GET` | `/api/admin/estatisticas` | query: dias | `estatisticas.relatorio` |  |

#### Coleções

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/colecoes/:colecao` | params: pColecao | `conteudos.listar` |  |
| `GET` | `/api/admin/colecoes/:colecao/:id` | params: pItem | `conteudos.ler` |  |
| `POST` | `/api/admin/colecoes/:colecao` | params: pColecao, body: corpoConteudo | `conteudos.criar` |  |
| `PUT` | `/api/admin/colecoes/:colecao/:id` | params: pItem, body: corpoConteudo | `conteudos.editar` |  |
| `DELETE` | `/api/admin/colecoes/:colecao/:id` | params: pItem | `conteudos.apagar` |  |
| `PUT` | `/api/admin/ordem/:colecao` | params: pColecao, body: ordem | `conteudos.reordenar` |  |

#### Páginas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/paginas/:chave` | params: pPagina | `paginas.ler` |  |
| `PUT` | `/api/admin/paginas/:chave` | params: pPagina, body: pagina | `paginas.guardar` |  |

#### O meu perfil (fotografia, nome, telefone, cargo)

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `PUT` | `/api/admin/eu/ano-trabalho` | body: esquema na rota | `sessao.mudarAnoTrabalho` |  |
| `PUT` | `/api/admin/eu/perfil` | body: esquema na rota | `sessao.atualizarPerfil` |  |
| `POST` | `/api/admin/eu/foto` |  | `sessao.mudarFoto` |  |
| `DELETE` | `/api/admin/eu/foto` |  | `sessao.mudarFoto` |  |

#### Centro de segurança

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/seguranca` |  | `seguranca.painel` |  |
| `GET` | `/api/admin/seguranca/passagens` |  |  | a passagem da Cibersegurança: o que passou entre os sistemas e o que foi recusado |
| `GET` | `/api/admin/copias` |  | `copiasSeguranca.listar` |  |
| `POST` | `/api/admin/copias` |  | `copiasSeguranca.fazer` |  |
| `POST` | `/api/admin/copias/carregar` |  | `copiasSeguranca.carregar` |  |
| `POST` | `/api/admin/copias/:nome/restaurar` | params: nomeCopia, body: esquema na rota | `copiasSeguranca.restaurar` |  |
| `GET` | `/api/admin/copias/:nome` | params: nomeCopia | `copiasSeguranca.ficheiro` |  |
| `GET` | `/api/admin/monitorizacao` |  | `monitorizacao.painel` |  |
| `PUT` | `/api/admin/monitorizacao/sistemas` | body: esquema na rota | `monitorizacao.guardarLista` |  |
| `POST` | `/api/admin/seguranca/bloqueios` | body: esquema na rota | `seguranca.bloquear` |  |
| `PUT` | `/api/admin/seguranca/protecao` | body: esquema na rota | `seguranca.mudarProtecao` |  |
| `POST` | `/api/admin/seguranca/simular` |  | `seguranca.simularAtaque` |  |
| `DELETE` | `/api/admin/seguranca/bloqueios/:ip` | params: esquema na rota | `seguranca.desbloquear` |  |

#### Ferramentas externas (LTI 1.3)

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/academico/lti` |  | `lti.listar` |  |
| `POST` | `/api/admin/academico/lti` | body: ferramentaLti | `lti.criar` |  |
| `PUT` | `/api/admin/academico/lti/:id` | params: pNumero, body: ferramentaLti | `lti.atualizar` |  |
| `DELETE` | `/api/admin/academico/lti/:id` | params: pNumero | `lti.apagar` |  |

#### Mensagens do formulário de contacto

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/contactos` |  | `contactos.listar` |  |
| `GET` | `/api/admin/contactos/novas` |  | `contactos.contarNovas` |  |
| `GET` | `/api/admin/contactos/:id` | params: pNumero | `contactos.abrir` |  |
| `PATCH` | `/api/admin/contactos/:id` | params: pNumero, body: atualizarContacto | `contactos.atualizar` |  |
| `DELETE` | `/api/admin/contactos/:id` | params: pNumero | `contactos.apagar` |  |

#### Comentários

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/comentarios` |  | `interacoes.listarComentarios` |  |
| `GET` | `/api/admin/comentarios/contagem` |  | `interacoes.contarPorRever` |  |
| `POST` | `/api/admin/comentarios/:id/revisao` | params: pNumero, body: decisaoPublicacao | `interacoes.rever` | 1.º passo da aprovação: a equipa de comunicação (aprovado, vai ao Comandante) |
| `DELETE` | `/api/admin/comentarios/:id` | params: pNumero | `interacoes.apagarComentario` |  |

#### Papéis

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/papeis` |  | `papeis.listar` |  |
| `POST` | `/api/admin/papeis` | body: papel | `papeis.criar` |  |
| `PUT` | `/api/admin/papeis/:id` | params: pId, body: papel | `papeis.editar` |  |
| `DELETE` | `/api/admin/papeis/:id` | params: pId | `papeis.apagar` |  |

#### Utilizadores

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/utilizadores` |  | `utilizadores.listar` |  |
| `POST` | `/api/admin/utilizadores` | body: novoUtilizador | `utilizadores.criar` |  |
| `PUT` | `/api/admin/utilizadores/:id/permissoes` | params: pNumero, body: esquema na rota | `utilizadores.definirPermissoes` | o Comandante escolhe o que a conta pode fazer (null = as do papel); vale logo |
| `PUT` | `/api/admin/utilizadores/:id` | params: pNumero, body: editarUtilizador | `utilizadores.editar` |  |

#### Atividades

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/atividades` | query: filtrosAtividades | `auditoria.listar` |  |
| `GET` | `/api/admin/acontecimentos` | query: esquema na rota | `auditoria.acontecimentos` |  |
| `POST` | `/api/admin/exportacao` | body: exportacao | `auditoria.registar` | quem exportou que tabela (Excel ou PDF), com quantas linhas e com que filtro |

## Académico (Repartição de Administração Escolar)

Dentro do painel. Anos lectivos, cursos, planos, turmas, cadeiras, matrículas, notas e pautas, homologação, documentos académicos, diplomas, horários, salas.

Ficheiro: [`api/src/interfaces/http/rotas/secretaria.js`](../../api/src/interfaces/http/rotas/secretaria.js) · 132 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/academico/anos-letivos` |  | `anos.listar` |  |
| `POST` | `/api/admin/academico/anos-letivos` | body: datasAno.extend | `anos.criar` |  |
| `PUT` | `/api/admin/academico/anos-letivos/:id` | params: pAno, body: datasAno | `anos.editar` |  |
| `POST` | `/api/admin/academico/anos-letivos/:id/atual` | params: pAno | `anos.tornarAtual` |  |
| `DELETE` | `/api/admin/academico/anos-letivos/:id` | params: pAno | `anos.apagar` |  |
| `POST` | `/api/admin/academico/anos-letivos/:id/fechar` | params: pAno, body: esquema na rota | `anos.fechar` | fechar o ano lectivo; reabrir só por ordem do Comandante (a Administração Escolar pede, ele aprova) |
| `POST` | `/api/admin/academico/anos-letivos/:id/reabrir` | params: pAno, body: esquema na rota | `anos.pedirReabertura` |  |
| `GET` | `/api/admin/academico/pendentes` | query: esquema na rota | `ctl.pendentes` |  |
| `GET` | `/api/admin/academico/provas-escritas` | query: filtroEstado | `ctl.paraImprimir` |  |
| `PUT` | `/api/admin/academico/provas-escritas/:id` | params: pId, body: esquema na rota | `ctl.marcarImpresso` |  |
| `GET` | `/api/admin/academico/alteracoes-notas` | query: filtroEstado | `ctl.pedidosParaDecidir` |  |
| `POST` | `/api/admin/academico/alteracoes-notas` | body: alteracaoNotaPainel | `ctl.pedirNoPainel` |  |
| `POST` | `/api/admin/academico/alteracoes-notas/decidir` | body: decisaoAlteracaoNota | `ctl.decidir` |  |
| `GET` | `/api/admin/academico/docentes-verificacao` |  | `ctl.docentes` |  |
| `POST` | `/api/admin/academico/docentes-verificacao` | body: verificarDocentes | `ctl.verificarDocentes` |  |
| `GET` | `/api/admin/academico/contas/origem` |  | `p.registo.origem` |  |
| `GET` | `/api/admin/academico/contas` | query: filtrosContas | `p.registo.listarContas` |  |
| `GET` | `/api/admin/academico/contas/:id/ficha` | params: pId | `p.registo.ficha` | a ficha de um estudante ou docente (dados do Pessoal, turmas e cadeiras) |
| `GET` | `/api/admin/academico/contas/:id/foto` | params: pId | `p.registo.fotoDaConta` | ficheiro |
| `POST` | `/api/admin/academico/contas` | body: conta | `p.registo.criarConta` |  |
| `PUT` | `/api/admin/academico/contas/:id` | params: pId, body: conta | `p.registo.editarConta` |  |
| `POST` | `/api/admin/academico/alocacao/fichas-acesso` | body: esquema na rota | `a.cadeiras.aprovacoes.fichasDosDocentes` |  |
| `POST` | `/api/admin/academico/turmas/:id/fichas-acesso` | params: pId | `p.registo.fichasDaTurma` |  |
| `POST` | `/api/admin/academico/contas/:id/repor-senha` | params: pId | `p.registo.reporSenha` |  |
| `GET` | `/api/admin/academico/turmas` |  | `a.turmas.listarTurmas` |  |
| `POST` | `/api/admin/academico/turmas` | body: turma | `a.turmas.criarTurma` |  |
| `GET` | `/api/admin/academico/turmas/:id` | params: pId, query: esquema na rota | `a.turmas.turma` |  |
| `GET` | `/api/admin/academico/turmas/:id/horario-mensal` | params: pId, query: esquema na rota | `a.horarioMensal.doMes` | horário mensal da turma: os dias úteis × os tempos, com a cadeira (e a sessão) ou um texto em cada célula |
| `PUT` | `/api/admin/academico/turmas/:id/horario-mensal` | params: pId, body: esquema na rota | `a.horarioMensal.guardar` |  |
| `GET` | `/api/admin/academico/directores-curso` |  | `a.turmas.directoresDeCurso` | lista do curso (todas as turmas de um curso num ano lectivo), pela ordem hierárquica o Director de cada curso (designado pela Administração Escolar) |
| `PUT` | `/api/admin/academico/cursos/:curso/director` | params: esquema na rota, body: esquema na rota | `a.turmas.definirDirectorDeCurso` |  |
| `GET` | `/api/admin/academico/cursos/:curso/lista` | params: esquema na rota, query: esquema na rota | `a.turmas.listaDoCurso` |  |
| `PUT` | `/api/admin/academico/turmas/:id` | params: pId, body: turma | `a.turmas.editarTurma` |  |
| `POST` | `/api/admin/academico/turmas/:id/matriculas` | params: pId, body: matricula | `a.turmas.matricular` |  |
| `POST` | `/api/admin/academico/contas/importar` | body: importarPessoas | `p.registo.importar` |  |
| `POST` | `/api/admin/academico/turmas/:id/matricular` | params: pId, body: matricularVarios | `a.turmas.matricularVarios` |  |
| `POST` | `/api/admin/academico/turmas/:id/importar` | params: pId, body: importarEstudantes | `a.turmas.importarEstudantes` |  |
| `POST` | `/api/admin/academico/turmas/:id/transicao` | params: pId, body: transicao | `a.turmas.transicao` |  |
| `PUT` | `/api/admin/academico/matriculas/:id` | params: pId, body: matricula | `a.turmas.alterarMatricula` |  |
| `POST` | `/api/admin/academico/turmas/:id/cadeiras` | params: pId, body: cadeira | `a.cadeiras.criarCadeira` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id` | params: pId, body: cadeira | `a.cadeiras.editarCadeira` |  |
| `DELETE` | `/api/admin/academico/cadeiras/:id` | params: pId | `a.cadeiras.apagarCadeira` |  |
| `GET` | `/api/admin/academico/cadeiras/:id` | params: pId | `a.cadeiras.cadeira` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id/programa` | params: pId, body: programa | `a.cadeiras.programa` | ficheiro |
| `PUT` | `/api/admin/academico/cadeiras/:id/docentes` | params: pId, body: alocacao | `a.cadeiras.alocarDocentes` |  |
| `GET` | `/api/admin/academico/origens-copia` |  | `a.cadeiras.origensDeCopia` |  |
| `POST` | `/api/admin/academico/cadeiras/:id/copiar` | params: pId, body: copiarCadeira | `a.cadeiras.copiarParaCadeira` |  |
| `POST` | `/api/admin/academico/turmas/:id/copiar` | params: pId, body: copiarTurma | `a.cadeiras.copiarTurma` |  |
| `GET` | `/api/admin/academico/turmas/:id/avaliacao` | params: pId | `q.avaliacoesDaTurma` |  |
| `POST` | `/api/admin/academico/turmas/:id/avaliacao` | params: pId, body: lancarAvaliacao | `q.lancarAvaliacao` |  |
| `GET` | `/api/admin/academico/inqueritos/:id` | params: pId | `q.resultadosAdmin` |  |
| `DELETE` | `/api/admin/academico/inqueritos/:id` | params: pId | `q.apagarAvaliacao` |  |
| `GET` | `/api/admin/academico/indicadores` | query: filtroIndicadores | `indicadores.indicadores` |  |
| `GET` | `/api/admin/academico/indicadores/alertas` | query: filtroIndicadores | `indicadores.alertas` |  |
| `GET` | `/api/admin/academico/antigos-alunos` |  | `a.documentos.antigosAlunos` |  |
| `GET` | `/api/admin/academico/indicadores/evolucao` |  | `indicadores.evolucao` |  |
| `GET` | `/api/admin/academico/cadeiras/:id/inscricoes` | params: pId | `a.inscricoes.daCadeira` |  |
| `POST` | `/api/admin/academico/cadeiras/:id/inscricoes` | params: pId, body: inscricao | `a.inscricoes.inscrever` |  |
| `DELETE` | `/api/admin/academico/inscricoes/:id` | params: pId | `a.inscricoes.anular` |  |
| `GET` | `/api/admin/academico/turmas/:id/finalistas` | params: pId | `a.conclusao.finalistas` | conclusão do curso e documentos para imprimir |
| `PUT` | `/api/admin/academico/turmas/:id/tfc/:estudanteId` | params: esquema na rota, body: tfc | `a.conclusao.lancarTfc` |  |
| `GET` | `/api/admin/academico/documentos-academicos` |  | `a.conclusao.documentosAcademicos` |  |
| `PUT` | `/api/admin/academico/documentos-academicos` | body: documentosAcademicos | `a.conclusao.guardarDocumentosAcademicos` |  |
| `GET` | `/api/admin/academico/turmas/:id/certificados` | params: pId | `a.conclusao.certificadosDaTurma` | os diplomas e certificados da turma de uma só vez (a situação de cada estudante; enviar vários ao Comandante) |
| `POST` | `/api/admin/academico/turmas/:id/certificados` | params: pId, body: esquema na rota | `a.conclusao.pedirCertificados` |  |
| `POST` | `/api/admin/academico/turmas/:id/certificados/:estudanteId` | params: esquema na rota, body: esquema na rota | `a.conclusao.emitirCertificado` |  |
| `GET` | `/api/admin/academico/estudantes/:id/historico` | params: pId | `a.conclusao.historico` |  |
| `GET` | `/api/admin/academico/estrutura` | query: esquema na rota | `a.turmas.estruturaDoEnsino` | documentos do ano lectivo: dados estatísticos, dados por ramos, resumo, entrega dos diplomas, lista para os diplomas estrutura do ensino: os cursos com o Director e os departamentos com as suas cadeiras (e quem lá trabalha) |
| `PUT` | `/api/admin/academico/cadeiras/:id/departamento` | params: pId, body: esquema na rota | `a.turmas.departamentoDaCadeira` |  |
| `GET` | `/api/admin/academico/documentos-do-ano` | query: esquema na rota | `a.documentos.documentosDoAno` |  |
| `POST` | `/api/admin/academico/arquivo/arrancar` | body: esquema na rota | `a.arquivo.arrancar` | pauta final do curso: UC por bloco, médias, média final e classificação (PDF e Excel com as fórmulas) o arquivo da Administração Escolar: as pautas assinadas dos anos anteriores (simular primeiro) |
| `GET` | `/api/admin/academico/arquivo/docentes-horarios` |  | `a.docentesHorarios.sugestoes` |  |
| `POST` | `/api/admin/academico/arquivo/docentes-horarios` | body: esquema na rota | `a.docentesHorarios.confirmar` |  |
| `POST` | `/api/admin/academico/arquivo/importar` | body: esquema na rota | `a.arquivo.importar` |  |
| `GET` | `/api/admin/academico/turmas/:id/pauta-final` | params: pId | `a.documentos.pautaFinal` |  |
| `GET` | `/api/admin/academico/turmas/:id/pauta-geral` | params: pId | `a.documentos.pautaDaTurma` |  |
| `GET` | `/api/admin/academico/cadeiras/:id/folha-presencas` | params: pId | `a.documentos.folhaPresencas` |  |
| `GET` | `/api/admin/academico/cadeiras/:id/lista-prova` | params: pId | `a.documentos.listaProva` |  |
| `GET` | `/api/admin/academico/satisfacao` |  | `iq.listar` |  |
| `POST` | `/api/admin/academico/satisfacao` | body: inqueritoInstitucional | `iq.criar` |  |
| `PUT` | `/api/admin/academico/satisfacao/:id` | params: pId, body: inqueritoInstitucional | `iq.atualizar` |  |
| `POST` | `/api/admin/academico/satisfacao/:id/lancar` | params: pId | `iq.lancar` |  |
| `GET` | `/api/admin/academico/satisfacao/:id/resultados` | params: pId | `iq.resultados` |  |
| `DELETE` | `/api/admin/academico/satisfacao/:id` | params: pId | `iq.apagar` |  |
| `GET` | `/api/admin/academico/alocacao` |  | `a.cadeiras.alocacao` |  |
| `GET` | `/api/admin/academico/distribuicao` | query: anoLetivo | `a.aprovacoes.listaDoAno` |  |
| `POST` | `/api/admin/academico/distribuicao` | body: anoLetivo | `a.aprovacoes.enviarDistribuicao` |  |
| `GET` | `/api/admin/academico/cadeiras/:id/pauta` | params: pId | `a.pautas.pauta` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id/pauta` | params: pId, body: pauta | `a.pautas.gravarPauta` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id/pauta/composicao` | params: pId, body: composicao | `a.pautas.definirComposicao` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id/pauta/publicacao` | params: pId, body: publicacaoNotas | `a.pautas.publicarNotas` |  |
| `GET` | `/api/admin/academico/planos-curso` |  | `pc.listar` |  |
| `POST` | `/api/admin/academico/planos-curso` | body: planoCurso | `pc.guardar` |  |
| `PUT` | `/api/admin/academico/planos-curso/:id` | params: pId, body: planoCurso | `pc.guardar` |  |
| `PUT` | `/api/admin/academico/planos-curso/:id/documento` | params: pId, body: programa | `pc.documento` | ficheiro |
| `DELETE` | `/api/admin/academico/planos-curso/:id` | params: pId | `pc.apagar` |  |
| `GET` | `/api/admin/academico/turmas/:id/plano-curso` | params: pId | `pc.daTurma` |  |
| `POST` | `/api/admin/academico/turmas/:id/plano-curso/copiar` | params: pId | `pc.copiarAnterior` |  |
| `POST` | `/api/admin/academico/turmas/:id/plano-curso` | params: pId, body: modeloPlano | `pc.carregarModelo` |  |
| `GET` | `/api/admin/academico/turmas/:id/pauta-plano` | params: pId | `pc.pautaGeral` |  |
| `GET` | `/api/admin/academico/turmas/:id/conselho` | params: pId | `cc.estado` |  |
| `PUT` | `/api/admin/academico/turmas/:id/conselho/juizo/:estudanteId` | params: pEst, body: juizo | `cc.guardarJuizo` |  |
| `PUT` | `/api/admin/academico/turmas/:id/conselho/ajuste/:estudanteId` | params: pEst, body: ajusteCurso | `cc.guardarAjuste` |  |
| `GET` | `/api/admin/academico/turmas/:id/revisoes` | params: pId | `cc.revisoes` |  |
| `PUT` | `/api/admin/academico/turmas/:id/revisoes` | params: pId, body: decidirRevisao | `cc.decidirRevisao` |  |
| `POST` | `/api/admin/academico/turmas/:id/conselho/propor` | params: pId | `cc.propor` |  |
| `POST` | `/api/admin/academico/turmas/:id/conselho/confirmar` | params: pId, body: confirmarConselho | `cc.confirmar` |  |
| `POST` | `/api/admin/academico/turmas/:id/conselho/homologar` | params: pId, body: homologarCurso | `cc.homologar` |  |
| `POST` | `/api/admin/academico/turmas/:id/conselho/reabrir` | params: pId, body: reabrirCurso | `cc.reabrir` |  |
| `POST` | `/api/admin/academico/cadeiras/:id/provas` | params: pId, body: provaUc | `pc.criarProva` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id/provas/:prova` | params: pProva, body: provaUc | `pc.editarProva` |  |
| `DELETE` | `/api/admin/academico/cadeiras/:id/provas/:prova` | params: pProva | `pc.apagarProva` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id/provas/:prova/notas` | params: pProva, body: notasProva | `pc.notasProva` |  |
| `PUT` | `/api/admin/academico/cadeiras/:id/provas/:prova/publicacao` | params: pProva, body: publicarProva | `pc.publicarProva` |  |
| `POST` | `/api/admin/academico/cadeiras/:id/horarios` | params: pId, body: horario | `a.cadeiras.criarHorario` |  |
| `POST` | `/api/admin/academico/turmas/:id/horario/gerar` | params: pId, body: esquema na rota | `a.cadeiras.gerarHorario` |  |
| `DELETE` | `/api/admin/academico/horarios/:id` | params: pId | `a.cadeiras.apagarHorario` |  |
| `GET` | `/api/admin/academico/pedidos/tipos` |  | `a.pedidos.tiposPedido` |  |
| `POST` | `/api/admin/academico/pedidos` | body: pedidoNovo.extend | `a.pedidos.criarPedido` |  |
| `GET` | `/api/admin/academico/pedidos` | query: filtroEstado | `a.pedidos.listarPedidos` |  |
| `PUT` | `/api/admin/academico/pedidos/:id` | params: pId, body: tratarPedido | `a.pedidos.tratarPedido` | ficheiro |
| `GET` | `/api/admin/academico/ficheiros/:id` | params: pFicheiro | `a.pedidos.ficheiro` | ficheiro |
| `GET` | `/api/admin/academico/eventos` |  | `a.calendario.listarEventos` |  |
| `GET` | `/api/admin/academico/cadeiras/:id/eventos` | params: pId | `a.calendario.eventosDaCadeira` |  |
| `POST` | `/api/admin/academico/eventos` | body: evento | `a.calendario.criarEvento` |  |
| `DELETE` | `/api/admin/academico/eventos/:id` | params: pId | `a.calendario.apagarEvento` |  |
| `GET` | `/api/admin/academico/prazos-notas` |  | `a.prazosNotas.listar` | prazos de lançamento das notas (o docente só lança dentro deles) |
| `POST` | `/api/admin/academico/prazos-notas` | body: prazoNotas | `a.prazosNotas.criar` |  |
| `DELETE` | `/api/admin/academico/prazos-notas/:id` | params: pId | `a.prazosNotas.apagar` |  |
| `GET` | `/api/admin/academico/avisos` |  | `a.avisos.listarAvisos` |  |
| `POST` | `/api/admin/academico/avisos` | body: avisoGeral | `a.avisos.criarAviso` |  |
| `DELETE` | `/api/admin/academico/avisos/:id` | params: pId | `a.avisos.apagarAviso` |  |

## Biblioteca (painel do bibliotecário)

Dentro do painel, permissões `biblioteca.ver` e `biblioteca.gerir`. Catálogo, exemplares, empréstimos, reservas, leitores, salas de leitura, sugestões, inventário, relatórios, horário, planta e visitas.

Ficheiro: [`api/src/interfaces/http/rotas/biblioteca.js`](../../api/src/interfaces/http/rotas/biblioteca.js) · 56 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/biblioteca` |  | `catalogo.resumo` |  |
| `GET` | `/api/admin/biblioteca/obras` | query: filtrosObras | `catalogo.listar` |  |
| `POST` | `/api/admin/biblioteca/obras` | body: obra | `catalogo.criar` | ficheiro |
| `GET` | `/api/admin/biblioteca/obras/:id` | params: pId | `catalogo.obra` |  |
| `PUT` | `/api/admin/biblioteca/obras/:id` | params: pId, body: obra | `catalogo.atualizar` | ficheiro |
| `DELETE` | `/api/admin/biblioteca/obras/:id` | params: pId | `catalogo.apagar` |  |
| `GET` | `/api/admin/biblioteca/obras/:id/digital` | params: pId | `catalogo.digitalPainel` | ficheiro |
| `POST` | `/api/admin/biblioteca/obras/:id/exemplares` | params: pId, body: exemplares | `catalogo.adicionarExemplares` |  |
| `PUT` | `/api/admin/biblioteca/exemplares/:id` | params: pId, body: exemplar | `catalogo.editarExemplar` |  |
| `DELETE` | `/api/admin/biblioteca/exemplares/:id` | params: pId | `catalogo.apagarExemplar` |  |
| `GET` | `/api/admin/biblioteca/exportar` |  | `catalogo.exportar` |  |
| `GET` | `/api/admin/biblioteca/emprestimos` | query: filtrosEmprestimos | `circulacao.listar` |  |
| `POST` | `/api/admin/biblioteca/emprestimos` | body: emprestar | `circulacao.emprestar` |  |
| `POST` | `/api/admin/biblioteca/devolucoes` | body: devolver | `circulacao.devolver` |  |
| `POST` | `/api/admin/biblioteca/emprestimos/:id/renovar` | params: pId | `circulacao.renovar` |  |
| `POST` | `/api/admin/biblioteca/avisar-atrasos` |  | `circulacao.avisarAtrasados` |  |
| `GET` | `/api/admin/biblioteca/reservas` |  | `circulacao.reservas` |  |
| `POST` | `/api/admin/biblioteca/reservas/:id/preparar` | params: pId | `circulacao.prepararReserva` |  |
| `POST` | `/api/admin/biblioteca/reservas/:id/cancelar` | params: pId | `circulacao.cancelarReserva` |  |
| `GET` | `/api/admin/biblioteca/leitores` | query: procurarLeitor | `circulacao.leitores` |  |
| `GET` | `/api/admin/biblioteca/leitores/:id` | params: pId, query: esquema na rota | `circulacao.leitor` |  |
| `POST` | `/api/admin/biblioteca/importar` | body: esquema na rota | `catalogo.importar` |  |
| `POST` | `/api/admin/biblioteca/obras/:id/portal` | params: pId | `catalogo.pedirPortal` |  |
| `DELETE` | `/api/admin/biblioteca/obras/:id/portal` | params: pId | `catalogo.retirarPortal` |  |
| `GET` | `/api/admin/biblioteca/isbn/:isbn` | params: esquema na rota | `catalogo.porIsbn` |  |
| `GET` | `/api/admin/biblioteca/leitores-biblioteca/:id/ficha` | params: pId | `circulacao.fichaDoPessoal` | a ficha do pessoal da Escola (igual à do Sistema de Pessoal, sem o sensível) e a fotografia: consultadas ao vivo |
| `GET` | `/api/admin/biblioteca/leitores-biblioteca/:id/foto` | params: pId | `circulacao.fotoDoPessoal` |  |
| `GET` | `/api/admin/biblioteca/leitores-biblioteca` | query: esquema na rota | `leitura.leitores` |  |
| `POST` | `/api/admin/biblioteca/leitores-biblioteca` | body: leitorB | `leitura.criarLeitor` |  |
| `PUT` | `/api/admin/biblioteca/leitores-biblioteca/:id` | params: pId, body: leitorB | `leitura.editarLeitor` |  |
| `POST` | `/api/admin/biblioteca/leitores-biblioteca/importar` | body: esquema na rota | `leitura.importarLeitores` |  |
| `GET` | `/api/admin/biblioteca/horario` |  | `leitura.horario` | o horário (configurado pelo bibliotecário) e a planta (estantes e prateleiras) |
| `PUT` | `/api/admin/biblioteca/horario` | body: horario | `leitura.guardarHorario` |  |
| `GET` | `/api/admin/biblioteca/estantes` |  | `leitura.estantes` |  |
| `POST` | `/api/admin/biblioteca/estantes` | body: estante | `leitura.guardarEstante` |  |
| `PUT` | `/api/admin/biblioteca/estantes/:id` | params: pId, body: estante | `leitura.guardarEstante` |  |
| `DELETE` | `/api/admin/biblioteca/estantes/:id` | params: pId | `leitura.apagarEstante` |  |
| `GET` | `/api/admin/biblioteca/salas` |  | `leitura.salas` |  |
| `POST` | `/api/admin/biblioteca/salas` | body: sala | `leitura.criarSala` |  |
| `PUT` | `/api/admin/biblioteca/salas/:id` | params: pId, body: sala | `leitura.editarSala` |  |
| `POST` | `/api/admin/biblioteca/entradas` | body: esquema na rota | `leitura.entrar` |  |
| `POST` | `/api/admin/biblioteca/entradas/:id/saida` | params: pId | `leitura.sair` |  |
| `POST` | `/api/admin/biblioteca/entradas/:id/consultas` | params: pId, body: esquema na rota | `leitura.consultar` |  |
| `POST` | `/api/admin/biblioteca/consultas/devolver` | body: esquema na rota | `leitura.devolverConsulta` |  |
| `GET` | `/api/admin/biblioteca/visitas` | query: esquema na rota | `leitura.visitas` |  |
| `GET` | `/api/admin/biblioteca/agendamentos` | query: esquema na rota | `ag.listar` |  |
| `POST` | `/api/admin/biblioteca/agendamentos/:id/encaminhar` | params: pId, body: esquema na rota | `ag.encaminhar` |  |
| `POST` | `/api/admin/biblioteca/agendamentos/:id/faltou` | params: pId | `ag.faltou` |  |
| `POST` | `/api/admin/biblioteca/agendamentos/:id/chegou` | params: pId, body: esquema na rota | `ag.chegou` |  |
| `GET` | `/api/admin/biblioteca/sugestoes` | query: esquema na rota | `leitura.sugestoes` | sugestões de compra, inventário e relatórios |
| `PUT` | `/api/admin/biblioteca/sugestoes/:id` | params: pId, body: esquema na rota | `leitura.responderSugestao` |  |
| `GET` | `/api/admin/biblioteca/inventario` |  | `leitura.inventario` |  |
| `POST` | `/api/admin/biblioteca/inventario` | body: esquema na rota | `leitura.iniciarInventario` |  |
| `POST` | `/api/admin/biblioteca/inventario/verificar` | body: esquema na rota | `leitura.verificar` |  |
| `POST` | `/api/admin/biblioteca/inventario/terminar` | body: esquema na rota | `leitura.terminarInventario` |  |
| `GET` | `/api/admin/biblioteca/relatorio` | query: esquema na rota | `leitura.relatorio` |  |

## Integridade académica

Dentro do painel, permissões `integridade.ver` e `integridade.gerir`.

Ficheiro: [`api/src/interfaces/http/rotas/integridade.js`](../../api/src/interfaces/http/rotas/integridade.js) · 7 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/admin/integridade` |  | `o.resumo` |  |
| `GET` | `/api/admin/integridade/analises/:id` | params: pId | `o.relatorioPainel` |  |
| `POST` | `/api/admin/integridade/verificar` | body: verificarDocumento | `o.verificarPainel` | ficheiro |
| `GET` | `/api/admin/integridade/repositorio` |  | `o.repositorio` |  |
| `POST` | `/api/admin/integridade/repositorio` | body: verificarDocumento | `o.adicionarReferencia` | ficheiro |
| `DELETE` | `/api/admin/integridade/documentos/:id` | params: pId | `o.apagarDocumento` |  |
| `POST` | `/api/admin/integridade/reindexar` |  | `o.reindexar` |  |

## Traduções

Dentro do painel. Textos da interface e tradução automática (LibreTranslate local).

Ficheiro: [`api/src/interfaces/http/rotas/traducoes.js`](../../api/src/interfaces/http/rotas/traducoes.js) · 9 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/admin/traducoes/completar` |  | `t.traduzirTudo` |  |
| `GET` | `/api/admin/traducoes/dados` | query: esquema na rota | `d.listarRevisao` |  |
| `PUT` | `/api/admin/traducoes/dados/:lingua/:chave` | params: pTexto, body: esquema na rota | `d.corrigir` |  |
| `DELETE` | `/api/admin/traducoes/dados/:lingua/:chave` | params: pTexto | `d.apagarRevisao` |  |
| `GET` | `/api/admin/traducoes/:colecao` | params: esquema na rota | `t.estadosDaColecao` |  |
| `GET` | `/api/admin/traducoes/:colecao/:id` | params: alvoTraducao | `t.estado` |  |
| `POST` | `/api/admin/traducoes/:colecao/:id/:lingua/ia` | params: alvoTraducaoLingua | `t.traduzirIA` |  |
| `PUT` | `/api/admin/traducoes/:colecao/:id/:lingua` | params: alvoTraducaoLingua, body: traducao | `t.guardar` |  |
| `DELETE` | `/api/admin/traducoes/:colecao/:id/:lingua` | params: alvoTraducaoLingua | `t.apagar` |  |

## Portal académico (estudantes e docentes)

Sessão do portal em cookie HttpOnly. O que cada um vê é decidido no servidor pela matrícula (estudante) ou pela docência da cadeira (regente, assistente).

Ficheiro: [`api/src/interfaces/http/rotas/portal.js`](../../api/src/interfaces/http/rotas/portal.js) · 197 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal/desafio` |  |  |  |
| `POST` | `/api/portal/traduzir` | body: traduzirTextos | `traducaoDados.traduzir` |  |
| `GET` | `/api/portal/eu` |  | `sessaoPortal.eu` |  |
| `GET` | `/api/portal/assinantes` |  | `administracaoEscolar.conclusao.assinantes` | quem assina hoje os documentos (cargo, nome e posto), para os Excel que se exportam no portal (ex.: a pauta) |
| `GET` | `/api/portal/eu/foto` |  | `pessoal.registo.fotoDaConta` | ficheiro |
| `POST` | `/api/portal/sair` |  | `sessaoPortal.sair` |  |
| `PUT` | `/api/portal/eu/senha` | body: mudarSenha | `sessaoPortal.mudarSenha` |  |
| `GET` | `/api/portal/eventos` |  |  | avisos instantâneos só para esta conta (notificações e mensagens novas) |
| `GET` | `/api/portal/eu/privacidade` |  | `privacidade.avisoConta` | protecção de dados pessoais (Lei n.º 22/11): aviso, os meus dados e pedidos |
| `POST` | `/api/portal/eu/privacidade` |  | `privacidade.aceitarConta` |  |
| `GET` | `/api/portal/eu/dados` |  | `privacidade.meusDados` |  |
| `GET` | `/api/portal/eu/pedidos-dados` |  | `privacidade.meusPedidos` |  |
| `POST` | `/api/portal/eu/pedidos-dados` | body: pedidoDados | `privacidade.pedir` |  |

#### Comum

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal/inicio` |  | `e.painel.inicio` |  |
| `GET` | `/api/portal/cadeiras` |  | `e.painel.cadeiras` |  |
| `GET` | `/api/portal/cadeiras/:id` | params: pId | `e.painel.cadeira` |  |
| `GET` | `/api/portal/horario` |  | `e.estudante.horario` |  |
| `GET` | `/api/portal/ficheiros/:id` | params: pFicheiro | `e.ficheiros.ficheiro` | ficheiro |

#### Originalidade (docentes)

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal/integridade` |  | `o.minhas` |  |
| `POST` | `/api/portal/integridade` | body: verificarDocumento | `o.verificarPortal` | ficheiro |
| `GET` | `/api/portal/integridade/:id` | params: pId | `o.relatorioPortal` |  |
| `GET` | `/api/portal/trabalhos/:id/integridade` | params: pId | `o.doTrabalho` |  |
| `POST` | `/api/portal/entregas/:id/integridade` | params: pId | `o.reanalisarEntrega` |  |

#### Biblioteca

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal/biblioteca` | query: filtrosObras | `b.catalogo.pesquisar` |  |
| `GET` | `/api/portal/biblioteca/obras/:id` | params: pId | `b.catalogo.obraPortal` |  |
| `GET` | `/api/portal/biblioteca/obras/:id/digital` | params: pId | `b.catalogo.digitalPortal` | os livros da biblioteca leem-se no portal: o servidor não os envia como descarga · ficheiro |
| `GET` | `/api/portal/biblioteca/emprestimos` |  | `b.circulacao.meus` |  |
| `POST` | `/api/portal/biblioteca/obras/:id/reserva` | params: pId | `b.circulacao.reservar` |  |
| `DELETE` | `/api/portal/biblioteca/reservas/:id` | params: pId | `b.circulacao.cancelarMinhaReserva` |  |
| `POST` | `/api/portal/biblioteca/emprestimos/:id/renovar` | params: pId | `b.circulacao.renovarMeu` |  |
| `GET` | `/api/portal/biblioteca/espaco` |  | `biblioteca.leitura.espacoPortal` | a biblioteca agora: o horário, se está aberta e os lugares livres nas salas de leitura |
| `GET` | `/api/portal/biblioteca/sugestoes` |  | `biblioteca.leitura.minhasSugestoes` | sugestões de compra à biblioteca (e a resposta) |
| `POST` | `/api/portal/biblioteca/sugestoes` | body: esquema na rota | `biblioteca.leitura.sugerir` |  |

#### Estudante

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal/notas` |  | `e.estudante.notas` |  |
| `GET` | `/api/portal/percurso` |  | `e.estudante.percurso` |  |
| `GET` | `/api/portal/presencas` |  | `e.estudante.presencas` |  |
| `GET` | `/api/portal/avisos` |  | `e.estudante.avisosGerais` |  |
| `GET` | `/api/portal/pedidos` |  | `e.estudante.pedidos` |  |
| `POST` | `/api/portal/pedidos` | body: pedidoNovo | `e.estudante.criarPedido` |  |
| `POST` | `/api/portal/trabalhos/:id/entrega` | params: pId, body: entrega | `e.trabalhos.entregar` |  |

#### Docente

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/portal/cadeiras/:id/materiais` | params: pId, body: material | `e.materiais.criarMaterial` |  |
| `PUT` | `/api/portal/materiais/:id` | params: pId, body: material | `e.materiais.editarMaterial` |  |
| `DELETE` | `/api/portal/materiais/:id` | params: pId | `e.materiais.apagarMaterial` |  |
| `GET` | `/api/portal/cadeiras/:id/provas-escritas` | params: pId | `ctl.enunciadosDaCadeira` |  |
| `POST` | `/api/portal/cadeiras/:id/provas-escritas` | params: pId, body: provaEscrita | `ctl.enviarEnunciado` | ficheiro |
| `DELETE` | `/api/portal/provas-escritas/:id` | params: pId | `ctl.apagarEnunciado` |  |
| `PUT` | `/api/portal/cadeiras/:id/programa` | params: pId, body: programa | `ctl.programaDocente` | ficheiro |
| `GET` | `/api/portal/cadeiras/:id/alteracoes-notas` | params: pId | `ctl.pedidosDaCadeira` |  |
| `POST` | `/api/portal/cadeiras/:id/alteracoes-notas` | params: pId, body: pedidoAlteracaoNota | `ctl.pedirAlteracao` |  |
| `GET` | `/api/portal/videos-curtos` |  | `e.videosCurtos.meus` | vídeos curtos (como os estados do WhatsApp): o vídeo no campo "ficheiro" e a capa em "ficheiros" |
| `GET` | `/api/portal/cadeiras/:id/videos-curtos` | params: pId | `e.videosCurtos.daCadeira` |  |
| `POST` | `/api/portal/cadeiras/:id/videos-curtos` | params: pId, body: videoCurto | `e.videosCurtos.publicar` |  |
| `DELETE` | `/api/portal/videos-curtos/:id` | params: pId | `e.videosCurtos.apagar` |  |
| `POST` | `/api/portal/cadeiras/:id/avisos` | params: pId, body: avisoCadeira | `e.materiais.criarAviso` |  |
| `DELETE` | `/api/portal/avisos/:id` | params: pId | `e.materiais.apagarAviso` |  |
| `GET` | `/api/portal/cadeiras/:id/pauta` | params: pId | `e.pautaDocente.pauta` |  |
| `PUT` | `/api/portal/cadeiras/:id/pauta` | params: pId, body: pauta | `e.pautaDocente.gravarPauta` |  |
| `PUT` | `/api/portal/cadeiras/:id/pauta/composicao` | params: pId, body: composicao | `e.pautaDocente.definirComposicao` |  |
| `PUT` | `/api/portal/cadeiras/:id/pauta/publicacao` | params: pId, body: publicacaoNotas | `e.pautaDocente.publicarNotas` |  |
| `POST` | `/api/portal/cadeiras/:id/provas` | params: pId, body: provaUc | `e.pautaDocente.criarProva` |  |
| `PUT` | `/api/portal/cadeiras/:id/provas/:prova` | params: pProva, body: provaUc | `e.pautaDocente.editarProva` |  |
| `DELETE` | `/api/portal/cadeiras/:id/provas/:prova` | params: pProva | `e.pautaDocente.apagarProva` |  |
| `PUT` | `/api/portal/cadeiras/:id/provas/:prova/notas` | params: pProva, body: notasProva | `e.pautaDocente.notasProva` |  |
| `PUT` | `/api/portal/cadeiras/:id/provas/:prova/publicacao` | params: pProva, body: publicarProva | `e.pautaDocente.publicarProva` |  |
| `POST` | `/api/portal/cadeiras/:id/provas/:prova/revisao` | params: pProva, body: pedirRevisao | `e.pautaDocente.pedirRevisao` |  |
| `POST` | `/api/portal/cadeiras/:id/provas/:prova/recuperacao` | params: pProva | `e.pautaDocente.pedirRecuperacao` |  |
| `POST` | `/api/portal/cadeiras/:id/trabalhos` | params: pId, body: trabalho | `e.trabalhos.criarTrabalho` | ficheiro |
| `DELETE` | `/api/portal/trabalhos/:id` | params: pId | `e.trabalhos.apagarTrabalho` |  |
| `GET` | `/api/portal/trabalhos/:id/entregas` | params: pId | `e.trabalhos.entregas` |  |
| `PUT` | `/api/portal/entregas/:id` | params: pId, body: correcao | `e.trabalhos.corrigir` | ficheiro |
| `PUT` | `/api/portal/trabalhos/:id` | params: pId, body: trabalho | `e.trabalhos.editarTrabalho` |  |
| `POST` | `/api/portal/trabalhos/:id/libertar-notas` | params: pId | `e.trabalhos.libertarNotas` |  |
| `PUT` | `/api/portal/trabalhos/:id/prorrogacao` | params: pId, body: prorrogacao | `e.trabalhos.prorrogar` |  |
| `GET` | `/api/portal/cadeiras/:id/aulas` | params: pId | `e.presencas.aulas` |  |
| `POST` | `/api/portal/cadeiras/:id/aulas` | params: pId, body: aula | `e.presencas.registarAula` |  |
| `PUT` | `/api/portal/aulas/:id` | params: pId, body: aula | `e.presencas.atualizarAula` |  |
| `DELETE` | `/api/portal/aulas/:id` | params: pId | `e.presencas.apagarAula` |  |
| `POST` | `/api/portal/aulas/:id/codigo` | params: pId | `e.presencas.codigoPresenca` | presenças rápidas: o código da aula (docente) e a presença marcada com ele (estudante) |
| `POST` | `/api/portal/presencas/codigo` | body: esquema na rota | `e.presencas.marcarPorCodigo` |  |

#### Notificações e mensagens

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal/notificacoes` | query: paginaNotificacoes | `n.listar` |  |
| `PUT` | `/api/portal/notificacoes/lidas` | body: lerNotificacoes | `n.marcarLidas` |  |
| `GET` | `/api/portal/eu/avisos` |  | `n.resumo` |  |
| `GET` | `/api/portal/push/chave` |  |  | avisos no telemóvel: a chave pública do servidor e a subscrição deste aparelho |
| `POST` | `/api/portal/push/subscricao` | body: subscricaoPush | `n.subscrever` |  |
| `DELETE` | `/api/portal/push/subscricao` | body: cancelarPush | `n.cancelarSubscricao` |  |
| `GET` | `/api/portal/eu/preferencias` |  | `n.preferencias` |  |
| `PUT` | `/api/portal/eu/preferencias` | body: preferencias | `n.definirPreferencias` |  |
| `GET` | `/api/portal/contactos` |  | `n.contactos` |  |
| `GET` | `/api/portal/mensagens` |  | `n.conversas` |  |
| `GET` | `/api/portal/mensagens/:id` | params: pId | `n.conversa` |  |
| `POST` | `/api/portal/mensagens/:id` | params: pId, body: mensagem | `n.enviar` |  |

#### Capítulos e participantes

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/portal/cadeiras/:id/secoes` | params: pId, body: secao | `e.organizacao.criarSecao` |  |
| `POST` | `/api/portal/cadeiras/:id/secoes/do-programa` | params: pId | `e.organizacao.capitulosDoPrograma` |  |
| `PUT` | `/api/portal/cadeiras/:id/secoes/ordem` | params: pId, body: ordemSecoes | `e.organizacao.ordenarSecoes` |  |
| `PUT` | `/api/portal/secoes/:id` | params: pId, body: secao | `e.organizacao.atualizarSecao` |  |
| `DELETE` | `/api/portal/secoes/:id` | params: pId | `e.organizacao.apagarSecao` |  |
| `POST` | `/api/portal/cadeiras/:id/vistas` | params: pId, body: vista | `rg.vista` |  |
| `GET` | `/api/portal/cadeiras/:id/relatorios/participacao` | params: pId | `rg.participacao` |  |
| `GET` | `/api/portal/cadeiras/:id/relatorios/registos` | params: pId, query: filtroRegistos | `rg.lista` |  |
| `POST` | `/api/portal/cadeiras/:id/workshops` | params: pId, body: workshop | `ws.criar` |  |
| `GET` | `/api/portal/workshops/:id` | params: pId | `ws.ver` |  |
| `PUT` | `/api/portal/workshops/:id` | params: pId, body: workshop | `ws.atualizar` |  |
| `DELETE` | `/api/portal/workshops/:id` | params: pId | `ws.apagar` |  |
| `POST` | `/api/portal/workshops/:id/submissao` | params: pId, body: submissaoWorkshop | `ws.submeter` | ficheiro |
| `PUT` | `/api/portal/avaliacoes-pares/:id` | params: pId, body: avaliacaoPar | `ws.avaliar` |  |
| `PUT` | `/api/portal/submissoes-workshop/:id` | params: pId, body: notaWorkshop | `ws.notaFinal` |  |
| `GET` | `/api/portal/cadeiras/:id/glossario` | params: pId, query: pesquisaForum | `cb.termos` |  |
| `POST` | `/api/portal/cadeiras/:id/glossario` | params: pId, body: termo | `cb.criarTermo` |  |
| `PUT` | `/api/portal/glossario/:id` | params: pId, body: termo | `cb.atualizarTermo` |  |
| `DELETE` | `/api/portal/glossario/:id` | params: pId | `cb.apagarTermo` |  |
| `GET` | `/api/portal/cadeiras/:id/wiki` | params: pId | `cb.paginas` |  |
| `POST` | `/api/portal/cadeiras/:id/wiki` | params: pId, body: paginaWiki | `cb.criarPagina` |  |
| `GET` | `/api/portal/wiki/:id` | params: pId, query: versaoWiki | `cb.pagina` |  |
| `PUT` | `/api/portal/wiki/:id` | params: pId, body: paginaWiki | `cb.editarPagina` |  |
| `POST` | `/api/portal/wiki/:id/restaurar` | params: pId, body: restaurarWiki | `cb.restaurar` |  |
| `DELETE` | `/api/portal/wiki/:id` | params: pId | `cb.apagarPagina` |  |
| `GET` | `/api/portal/pesquisa` | query: pesquisaForum | `pesquisa.pesquisar` |  |
| `GET` | `/api/portal/inqueritos-escola` |  | `iq.doPortal` |  |
| `GET` | `/api/portal/inqueritos-escola/:id` | params: pId | `iq.ver` |  |
| `POST` | `/api/portal/inqueritos-escola/:id/respostas` | params: pId, body: respostasInquerito | `iq.responder` |  |
| `GET` | `/api/portal/eu/calendario-ical` |  | `e.calendario.tokenCalendario` | assinatura do calendário (iCal) |
| `POST` | `/api/portal/eu/calendario-ical` |  | `e.calendario.tokenCalendario` |  |
| `GET` | `/api/portal/cadeiras/:id/grupos` | params: pId | `g.listar` |  |
| `POST` | `/api/portal/cadeiras/:id/grupos` | params: pId, body: grupo | `g.criar` |  |
| `POST` | `/api/portal/cadeiras/:id/grupos/automatico` | params: pId, body: gruposAutomaticos | `g.automatico` |  |
| `PUT` | `/api/portal/grupos/:id` | params: pId, body: grupo | `g.atualizar` |  |
| `DELETE` | `/api/portal/grupos/:id` | params: pId | `g.apagar` |  |
| `POST` | `/api/portal/cadeiras/:id/sondagens` | params: pId, body: sondagem | `q.criarSondagem` |  |
| `PUT` | `/api/portal/inqueritos/:id` | params: pId, body: sondagem | `q.atualizarSondagem` |  |
| `POST` | `/api/portal/cadeiras/:id/inqueritos` | params: pId, body: inqueritoCadeira | `q.criarInquerito` |  |
| `PUT` | `/api/portal/inqueritos/:id/formulario` | params: pId, body: inqueritoCadeira.partial | `q.atualizarInquerito` |  |
| `DELETE` | `/api/portal/inqueritos/:id` | params: pId | `q.apagar` |  |
| `GET` | `/api/portal/inqueritos/:id` | params: pId | `q.ver` |  |
| `POST` | `/api/portal/inqueritos/:id/respostas` | params: pId, body: respostasInquerito | `q.responder` |  |
| `GET` | `/api/portal/inqueritos-pendentes` |  | `Promise.all` | tudo o que a pessoa tem por responder (inquéritos da Escola e avaliação dos docentes): aviso no site e no portal |
| `PUT` | `/api/portal/atividades/restricoes` | body: restricoes | `e.organizacao.restricoes` |  |
| `PUT` | `/api/portal/atividades/capitulo` | body: moverAtividade | `e.organizacao.moverAtividade` |  |
| `GET` | `/api/portal/lti/ferramentas` |  | `e.lti.ativas` | ferramentas externas (LTI 1.3): as que o docente pode usar, e o início do lançamento |
| `POST` | `/api/portal/materiais/:id/lti` | params: pId | `e.lti.lancamento` |  |
| `POST` | `/api/portal/materiais/:id/pacote` | params: pId | `e.pacotes.abrir` | pacotes SCORM e H5P: endereço do leitor (assinado) e resultados da turma |
| `GET` | `/api/portal/materiais/:id/pacote/resultados` | params: pId | `e.pacotes.resultados` |  |
| `GET` | `/api/portal/cadeiras/:id/copia-seguranca` | params: pId | `e.copiaSeguranca.exportar` | cópia de segurança da cadeira num ficheiro, e restauração (desse ficheiro ou de um curso do Moodle) |
| `POST` | `/api/portal/cadeiras/:id/restaurar` | params: pId | `e.copiaSeguranca.restaurar` |  |
| `POST` | `/api/portal/cadeiras/:id/importar` | params: pId, body: copiarCadeira | `e.organizacao.importar` |  |
| `GET` | `/api/portal/cadeiras/:id/participantes` | params: pId | `e.organizacao.participantes` |  |

#### Fórum, calendário, progresso e questionários

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal/cadeiras/:id/forum` | params: pId, query: pesquisaForum | `e.forum.topicos` |  |
| `POST` | `/api/portal/cadeiras/:id/forum` | params: pId, body: topico | `e.forum.criarTopico` |  |
| `GET` | `/api/portal/cadeiras/:id/forum/subscricao` | params: pId | `e.forum.subscricaoForum` |  |
| `PUT` | `/api/portal/cadeiras/:id/forum/subscricao` | params: pId, body: seguir | `e.forum.seguirForum` |  |
| `GET` | `/api/portal/forum/:id` | params: pId | `e.forum.topico` |  |
| `POST` | `/api/portal/forum/:id/respostas` | params: pId, body: respostaForum | `e.forum.responder` |  |
| `PUT` | `/api/portal/forum/:id` | params: pId, body: moderarTopico | `e.forum.moderar` |  |
| `PUT` | `/api/portal/forum/:id/texto` | params: pId, body: topico | `e.forum.editarTopico` |  |
| `PUT` | `/api/portal/forum/:id/certa` | params: pId, body: respostaCerta | `e.forum.marcarCerta` |  |
| `PUT` | `/api/portal/forum/:id/subscricao` | params: pId, body: seguir | `e.forum.seguirTopico` |  |
| `PUT` | `/api/portal/forum-respostas/:id` | params: pId, body: respostaForum | `e.forum.editarResposta` |  |
| `DELETE` | `/api/portal/forum/:id` | params: pId | `e.forum.apagarTopico` |  |
| `DELETE` | `/api/portal/forum-respostas/:id` | params: pId | `e.forum.apagarResposta` |  |
| `GET` | `/api/portal/calendario` | query: intervalo | `e.calendario.calendario` |  |
| `GET` | `/api/portal/cadeiras/:id/eventos` | params: pId | `e.calendario.eventosDaCadeira` |  |
| `POST` | `/api/portal/cadeiras/:id/eventos` | params: pId, body: evento | `e.calendario.criarEvento` |  |
| `DELETE` | `/api/portal/eventos/:id` | params: pId | `e.calendario.apagarEvento` |  |
| `GET` | `/api/portal/cadeiras/:id/conclusao` | params: pId | `e.progresso.conclusao` |  |
| `POST` | `/api/portal/cadeiras/:id/certificado` | params: pId | `e.progresso.emitirCertificado` |  |
| `GET` | `/api/portal/progresso` |  | `e.progresso.progressoGeral` |  |
| `GET` | `/api/portal/emblemas` |  | `e.progresso.emblemas` |  |
| `GET` | `/api/portal/cadeiras/:id/progresso` | params: pId | `e.progresso.progresso` |  |
| `GET` | `/api/portal/materiais/:id/licao` | params: pId | `e.licoes.estado` | lições: o caminho do estudante (o servidor decide a página seguinte) e os resultados para o docente |
| `POST` | `/api/portal/materiais/:id/licao/avancar` | params: pId, body: passoLicao | `e.licoes.avancar` |  |
| `POST` | `/api/portal/materiais/:id/licao/resposta` | params: pId, body: passoLicao | `e.licoes.responder` |  |
| `POST` | `/api/portal/materiais/:id/licao/recomecar` | params: pId | `e.licoes.recomecar` |  |
| `GET` | `/api/portal/materiais/:id/licao/resultados` | params: pId | `e.licoes.resultados` |  |
| `PUT` | `/api/portal/materiais/:id/conclusao` | params: pId, body: conclusao | `e.progresso.marcarConclusao` |  |
| `GET` | `/api/portal/cadeiras/:id/questionarios` | params: pId | `e.questionarios.questionarios` |  |
| `POST` | `/api/portal/cadeiras/:id/questionarios` | params: pId, body: questionario | `e.questionarios.criarQuestionario` |  |
| `GET` | `/api/portal/questionarios/:id/edicao` | params: pId | `e.questionarios.questionarioDocente` |  |
| `PUT` | `/api/portal/questionarios/:id` | params: pId, body: questionario | `e.questionarios.atualizarQuestionario` |  |
| `DELETE` | `/api/portal/questionarios/:id` | params: pId | `e.questionarios.apagarQuestionario` |  |
| `POST` | `/api/portal/questionarios/:id/perguntas` | params: pId, body: pergunta | `e.questionarios.criarPergunta` |  |
| `PUT` | `/api/portal/perguntas/:id` | params: pId, body: pergunta | `e.questionarios.atualizarPergunta` |  |
| `DELETE` | `/api/portal/perguntas/:id` | params: pId | `e.questionarios.apagarPergunta` |  |
| `PUT` | `/api/portal/questionarios/:id/excecoes` | params: pId, body: excecaoQuestionario | `e.questionarios.guardarExcecao` |  |
| `DELETE` | `/api/portal/questionarios/:id/excecoes/:estudanteId` | params: esquema na rota | `e.questionarios.apagarExcecao` |  |
| `GET` | `/api/portal/questionarios/:id/estatisticas` | params: pId | `e.questionarios.estatisticas` |  |
| `GET` | `/api/portal/tentativas/:id/correcao` | params: pId | `e.questionarios.tentativaParaCorrigir` |  |
| `PUT` | `/api/portal/tentativas/:id/correcao` | params: pId, body: correcaoTentativa | `e.questionarios.corrigirTentativa` |  |
| `GET` | `/api/portal/banco` |  | `e.questionarios.banco` |  |
| `POST` | `/api/portal/banco` | body: pergunta | `e.questionarios.criarNoBanco` |  |
| `DELETE` | `/api/portal/banco/:id` | params: pId | `e.questionarios.apagarDoBanco` |  |
| `POST` | `/api/portal/perguntas/:id/banco` | params: pId, body: paraBanco | `e.questionarios.guardarNoBanco` |  |
| `POST` | `/api/portal/questionarios/:id/do-banco` | params: pId, body: doBanco | `e.questionarios.juntarDoBanco` |  |
| `GET` | `/api/portal/questionarios/:id` | params: pId | `e.questionarios.verQuestionario` |  |
| `POST` | `/api/portal/questionarios/:id/tentativas` | params: pId, body: iniciarQuestionario | `e.questionarios.iniciar` |  |
| `PUT` | `/api/portal/tentativas/:id/pagina` | params: pId, body: avancarPagina | `e.questionarios.avancar` |  |
| `PUT` | `/api/portal/tentativas/:id/respostas` | params: pId, body: respostasQuestionario | `e.questionarios.guardarRespostas` |  |
| `POST` | `/api/portal/tentativas/:id/entrega` | params: pId, body: respostasQuestionario | `e.questionarios.entregar` |  |
| `GET` | `/api/portal/tentativas/:id` | params: pId | `e.questionarios.revisao` |  |

## Pacotes SCORM e H5P

Endereço assinado e temporário (8 horas), criado pelo portal para quem tem acesso à atividade.

Ficheiro: [`api/src/interfaces/http/rotas/pacotes.js`](../../api/src/interfaces/http/rotas/pacotes.js) · 4 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/pacotes/__h5p/*caminho` |  |  | leitor H5P (biblioteca h5p-standalone) |
| `GET` | `/api/pacotes/:token/__leitor` | params: pToken | `p.leitor` |  |
| `POST` | `/api/pacotes/:token/__estado` | params: pToken, body: estado | `p.guardarEstado` |  |
| `GET` | `/api/pacotes/:token/*caminho` | params: esquema na rota | `p.ficheiro` |  |

## LTI 1.3 (ferramentas externas)

O portal é a plataforma LTI: publica as chaves (JWKS) e assina (RS256) o pedido de entrada na ferramenta.

Ficheiro: [`api/src/interfaces/http/rotas/lti.js`](../../api/src/interfaces/http/rotas/lti.js) · 3 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/lti/jwks` |  | `ensino.lti.autorizar` |  |
| `GET` | `/api/lti/autorizar` |  |  |  |
| `POST` | `/api/lti/autorizar` |  |  |  |

## Integração com o Sistema de Pessoal

Só entre servidores: pedidos assinados com HMAC-SHA256 e a hora (janela de 5 minutos), com o segredo partilhado `INTEGRACAO_SEGREDO`. O Pessoal envia as pessoas (docentes e estudantes), os cargos e quem assina.

Ficheiro: [`api/src/interfaces/http/rotas/integracao.js`](../../api/src/interfaces/http/rotas/integracao.js) · 9 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/integracao/pessoal/efectivos` |  |  |  |
| `POST` | `/api/integracao/pessoal/pendencias` |  |  |  |
| `POST` | `/api/integracao/pessoal/ficha-acesso` |  |  | ficha de acesso pedida no Pessoal: palavra-passe inicial nova (só vai na resposta, para imprimir) |
| `POST` | `/api/integracao/pessoal/estado-contas` |  |  | estado das contas (número, ativa, último acesso, palavra-passe inicial) para as tabelas do Pessoal |
| `POST` | `/api/integracao/pessoal/contas` |  |  |  |
| `POST` | `/api/integracao/pessoal/pendentes-comandante` |  |  | quem ocupa hoje os cargos que assinam os diplomas e certificados (Comandante, Director de Ensino…) o que espera pelo Comandante no portal e no site (só os números), para a Secretária digital do Pessoal |
| `POST` | `/api/integracao/pessoal/contas-ensino` |  |  |  |
| `POST` | `/api/integracao/pessoal/comandante` |  |  |  |
| `POST` | `/api/integracao/pessoal/assinaturas` |  |  |  |

## Replicação entre sistemas

Só no servidor online. Cada sistema interno (Gestão Escolar, Site, Biblioteca) troca as alterações das tabelas de que é dono (ver `api/src/dominio/replicacao/donos.js`) num pedido assinado com HMAC.

Ficheiro: [`api/src/interfaces/http/rotas/replicacao.js`](../../api/src/interfaces/http/rotas/replicacao.js) · 1 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/replicacao/trocar` |  | `rep.servirTroca` |  |
