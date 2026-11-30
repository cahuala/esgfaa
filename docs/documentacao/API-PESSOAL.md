# Referência da API do Sistema de Gestão de Pessoal (`api-pessoal/`)

> Gerado por `node scripts/documentar-api.mjs` a partir do código (não editar à mão). 220 rotas.

Servidor próprio, só na rede interna, com base de dados própria. Respostas em JSON; erros como `{ "erro": "mensagem", "codigo": "..." }`. Validação com zod (`api-pessoal/src/http/esquemas.js`).

## API do Sistema de Gestão de Pessoal

Só na rede interna. Sessão em cookie HttpOnly; depois de autenticar, `podeNaRota(papel, método, caminho)` decide antes de chegar ao serviço (por área: ver nas leituras, alterar nas escritas), e os serviços voltam a confirmar o que é sensível. Todas as alterações ficam na auditoria.

Ficheiro: [`api-pessoal/src/http/rotas.js`](../../api-pessoal/src/http/rotas.js) · 212 rotas.

#### Desafio

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/desafio` |  |  |  |

#### Entrar

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/entrar` | body: entrar | `sessao.entrar` | pede a prova anti-robô |

#### Eventos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/eventos` |  |  | avisos instantâneos (mensagens, despachos, avisos): a página volta a pedir o que mudou |

#### Eu

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/eu` |  | `sessao.eu` |  |
| `GET` | `/api/eu/2fa` |  | `doisFatores.estado` | verificação em dois passos (aplicação de autenticação) |
| `POST` | `/api/eu/2fa/iniciar` |  | `doisFatores.iniciar` |  |
| `POST` | `/api/eu/2fa/confirmar` | body: codigo2fa | `doisFatores.confirmar` |  |
| `POST` | `/api/eu/2fa/codigos` | body: codigo2fa | `doisFatores.novosCodigos` |  |
| `POST` | `/api/eu/2fa/desligar` | body: desligar2fa | `doisFatores.desligar` |  |
| `GET` | `/api/eu/sessoes` |  | `sessao.sessoes` | as sessões abertas da conta (este e outros computadores) |
| `POST` | `/api/eu/sessoes/terminar-outras` |  | `sessao.terminarOutras` |  |
| `DELETE` | `/api/eu/sessoes/:id` | params: esquema na rota | `sessao.terminarSessao` |  |
| `GET` | `/api/eu/privacidade` |  | `privacidade.aviso` | protecção de dados pessoais (Lei n.º 22/11) |
| `POST` | `/api/eu/privacidade` |  | `privacidade.aceitar` |  |
| `GET` | `/api/eu/dados` |  | `privacidade.meusDados` |  |
| `GET` | `/api/eu/pedidos-dados` |  | `privacidade.meusPedidos` |  |
| `POST` | `/api/eu/pedidos-dados` | body: esquema na rota | `privacidade.pedir` |  |
| `GET` | `/api/eu/plano-ferias` |  | `planoFerias.meu` |  |

#### Mudar-senha

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/mudar-senha` | body: mudarSenha | `sessao.mudarSenha` |  |

#### Sair

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/sair` |  | `sessao.sair` |  |

#### Privacidade

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/privacidade/pedidos` |  | `privacidade.listar` |  |
| `PUT` | `/api/privacidade/pedidos/:id` | params: pId, body: esquema na rota | `privacidade.responder` |  |

#### Referencias

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/referencias` |  | `listas.todas` | as tabelas fixas e, por cima, as listas que se mudam em Configurações |

#### Listas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/listas` |  | `listas.listar` | Configurações › Listas do sistema |
| `PUT` | `/api/listas/:id` | params: esquema na rota, body: esquema na rota | `listas.guardar` |  |
| `POST` | `/api/listas/:id/repor` | params: esquema na rota | `listas.repor` |  |

#### Painel

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/painel` |  | `painel.resumo` |  |

#### Pessoas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/pessoas` | query: filtrosPessoas | `pessoas.listar` | fichas |
| `POST` | `/api/pessoas` | body: pessoa | `pessoas.criar` |  |
| `GET` | `/api/pessoas/:id` | params: pId | `pessoas.perfil` |  |
| `GET` | `/api/pessoas/:id/nada-consta` | params: pId | `consultaFichas.nadaConsta` | «nada consta» da Biblioteca: os livros que a pessoa ainda tem (antes da saída, da transferência, da reserva) |
| `PUT` | `/api/pessoas/:id` | params: pId, body: editarPessoa | `pessoas.editar` |  |
| `POST` | `/api/pessoas/:id/cursos` | params: pId, body: curso | `pessoas.guardarCurso` |  |
| `PUT` | `/api/pessoas/:id/cursos/:sub` | params: pIdSub, body: curso | `pessoas.guardarCurso` |  |
| `DELETE` | `/api/pessoas/:id/cursos/:sub` | params: pIdSub | `pessoas.removerCurso` |  |
| `POST` | `/api/pessoas/:id/eventos` | params: pId, body: evento | `pessoas.adicionarEvento` |  |
| `DELETE` | `/api/pessoas/:id/eventos/:sub` | params: pIdSub | `pessoas.removerEvento` |  |
| `POST` | `/api/pessoas/:id/graduacoes/:sub/terminar` | params: pIdSub, body: fimGraduacao | `pessoas.terminarGraduacao` |  |
| `PUT` | `/api/pessoas/:id/foto` | params: pId | `exigir` |  |
| `GET` | `/api/pessoas/:id/foto` | params: pId | `pessoas.fotoDe` |  |
| `POST` | `/api/pessoas/importar` | body: importar | `importacao.importar` | importação por Excel, BI, fotos em lote, domiciliares |
| `GET` | `/api/pessoas/:id/documentos` | params: pId | `processos.documentos` |  |
| `POST` | `/api/pessoas/:id/documentos` | params: pId | `processos.adicionarDocumento` | ficheiro |
| `GET` | `/api/pessoas/:id/documentos-emitidos` | params: pId | `documentosEmitidos.historico` |  |
| `POST` | `/api/pessoas/:id/documentos-emitidos` | params: pId, body: emitirDocumentos | `documentosEmitidos.emitir` |  |
| `POST` | `/api/pessoas/:id/anos-academicos` | params: pId, body: esquema na rota | `pessoas.marcarAnoAcademico` |  |
| `DELETE` | `/api/pessoas/:id/anos-academicos/:sub` | params: pIdSub | `pessoas.tirarAnoAcademico` |  |
| `POST` | `/api/pessoas/:id/novo-curso` | params: pId, body: esquema na rota | `pessoas.novoCursoDeEstudante` |  |
| `POST` | `/api/pessoas/:id/nomeacao` | params: pId, body: esquema na rota | `pessoas.nomearAgregado` | o militar agregado passa a efectivo quando chega a nomeação |
| `POST` | `/api/pessoas/:id/ficha-acesso` | params: pId | `sincronizacao.fichaAcesso` | ficha de acesso ao portal (palavra-passe inicial nova, só para imprimir) |

#### Bi

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/bi/:numero` | params: esquema na rota | `pessoas.consultarBi` |  |

#### Fotos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/fotos/lote` |  | `exigir` |  |
| `POST` | `/api/fotos/trocar` | body: esquema na rota | `pessoas.trocarFotos` | trocar as fotografias de duas fichas (postas trocadas) |

#### Domiciliares

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/domiciliares` |  | `pessoas.domiciliares` |  |
| `GET` | `/api/domiciliares/todas` |  | `pessoas.todasDomiciliares` |  |
| `PUT` | `/api/domiciliares/:id/oficial` | params: pId, body: esquema na rota | `pessoas.ligarDomiciliar` |  |

#### Pessoas-incompletas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/pessoas-incompletas` |  | `pessoas.incompletas` |  |

#### Processos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/processos` | query: esquema na rota | `processos.catalogo` |  |
| `PUT` | `/api/processos/:id` | params: pId, body: processo | `processos.guardar` |  |

#### Documentos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/documentos/:id/ficheiro` | params: pId | `processos.ficheiro` | ficheiro |
| `DELETE` | `/api/documentos/:id` | params: pId | `processos.removerDocumento` |  |

#### Extractos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/extractos` | query: esquema na rota | `extractos.listar` | extractos de ordem (promoção, nomeação, reforma…) |
| `POST` | `/api/extractos` |  | `extractos.criar` | ficheiro |
| `GET` | `/api/extractos/:id` | params: pId | `extractos.obter` |  |
| `GET` | `/api/extractos/:id/ficheiro` | params: pId | `extractos.ficheiro` | ficheiro |
| `POST` | `/api/extractos/:id/itens` | params: pId, body: itemExtracto | `extractos.adicionarItem` |  |
| `PUT` | `/api/extractos/:id/itens/:sub` | params: pIdSub, body: editarItemExtracto | `extractos.editarItem` |  |
| `DELETE` | `/api/extractos/:id/itens/:sub` | params: pIdSub | `extractos.removerItem` |  |
| `POST` | `/api/extractos/:id/aplicar` | params: pId | `extractos.aplicar` |  |
| `DELETE` | `/api/extractos/:id` | params: pId | `extractos.remover` |  |

#### Organica

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/organica` |  | `organica.arvore` | orgânica (árvore com o planeamento) |
| `POST` | `/api/organica/importar` | body: importarQuadro | `organica.importarQuadro` |  |
| `GET` | `/api/organica/:id` | params: pId | `organica.detalhe` |  |

#### Expediente

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/expediente` | query: esquema na rota | `expediente.listar` |  |
| `GET` | `/api/expediente/unidades` |  | `expediente.unidadesDestino` |  |
| `POST` | `/api/expediente` |  | `expediente.criar` |  |
| `GET` | `/api/expediente/:id` | params: pId | `expediente.obter` |  |
| `POST` | `/api/expediente/:id/receber` | params: pId, body: esquema na rota | `expediente.receber` |  |
| `POST` | `/api/expediente/:id/encaminhar` | params: pId, body: encaminhar | `expediente.encaminhar` |  |
| `POST` | `/api/expediente/:id/movimentos/:sub/entregue` | params: pIdSub, body: entregue | `expediente.entregarFisico` |  |
| `POST` | `/api/expediente/:id/arquivar` | params: pId, body: esquema na rota | `expediente.arquivar` |  |
| `POST` | `/api/expediente/:id/reabrir` | params: pId | `expediente.arquivar` |  |
| `POST` | `/api/expediente/:id/anexos` | params: pId | `expediente.anexar` |  |
| `POST` | `/api/expediente/:id/despacho` | params: pId, body: esquema na rota | `expediente.submeterDespacho` |  |
| `POST` | `/api/expediente/:id/despachar` | params: pId, body: esquema na rota | `expediente.despachar` |  |

#### Anexos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/anexos/:id` | params: pId | `expediente.anexo` | ficheiro |

#### Pedidos-despacho

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/pedidos-despacho` | query: esquema na rota | `despachos.listar` | Secretária digital: documentos submetidos a despacho do Comandante pedidos que só valem depois do despacho do Comandante (docentes, contas e papéis) |
| `POST` | `/api/pedidos-despacho/:id/decidir` | params: pId, body: esquema na rota | `despachos.decidir` |  |

#### Secretaria

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/secretaria/portal` |  | `sincronizacao.pendentesComandante` |  |
| `GET` | `/api/secretaria` |  | `expediente.secretaria` |  |

#### Propostas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/propostas/:id/despachar` | params: pId, body: esquema na rota | `propostas.despachar` |  |
| `GET` | `/api/propostas/itens` | query: esquema na rota | `propostas.itens` |  |
| `GET` | `/api/propostas` | query: esquema na rota | `propostas.listar` |  |
| `POST` | `/api/propostas` | body: proposta | `propostas.criar` |  |
| `GET` | `/api/propostas/:id` | params: pId | `propostas.obter` |  |
| `PUT` | `/api/propostas/:id` | params: pId, body: editarProposta | `propostas.editar` |  |
| `POST` | `/api/propostas/:id/itens` | params: pId, body: itemProposta | `propostas.adicionarItem` |  |
| `PUT` | `/api/propostas/:id/itens/:sub` | params: pIdSub, body: itemProposta.partial | `propostas.editarItem` |  |
| `DELETE` | `/api/propostas/:id/itens/:sub` | params: pIdSub | `propostas.removerItem` |  |
| `POST` | `/api/propostas/:id/anexos` | params: pId | `propostas.juntarAnexo` | a Escola envia a proposta ao escalão superior; a resposta é o extracto (ou o indeferimento) · ficheiro |
| `GET` | `/api/propostas/anexos/:id/ficheiro` | params: pId | `propostas.anexo` | ficheiro |
| `DELETE` | `/api/propostas/anexos/:id` | params: pId | `propostas.removerAnexo` |  |
| `POST` | `/api/propostas/:id/submeter` | params: pId, body: enviarProposta | `propostas.submeter` |  |
| `POST` | `/api/propostas/:id/indeferir` | params: pId, body: indeferir | `propostas.indeferir` |  |
| `POST` | `/api/propostas/:id/devolver` | params: pId, body: motivo | `propostas.devolver` |  |
| `POST` | `/api/propostas/:id/cancelar` | params: pId, body: motivo | `propostas.cancelar` |  |

#### Pastas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/pastas` |  | `pastas.listar` | os documentos que cada conta guarda na sua Secretária digital (só o dono os vê) |
| `POST` | `/api/pastas` |  | `pastas.guardar` | ficheiro |
| `PUT` | `/api/pastas/:id` | params: pId, body: esquema na rota | `pastas.editar` |  |
| `GET` | `/api/pastas/:id/ficheiro` | params: pId | `pastas.ficheiro` | ficheiro |
| `DELETE` | `/api/pastas/:id` | params: pId | `pastas.remover` |  |

#### Mensagens

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/mensagens/conversas` |  | `mensagens.conversas` | mensagens internas |
| `GET` | `/api/mensagens/contactos` |  | `mensagens.contactos` |  |
| `POST` | `/api/mensagens/directa` | body: esquema na rota | `mensagens.directa` |  |
| `POST` | `/api/mensagens/grupo` | body: grupo | `mensagens.grupo` |  |
| `GET` | `/api/mensagens/conversas/:id` | params: pId, query: esquema na rota | `mensagens.mensagens` |  |
| `POST` | `/api/mensagens/conversas/:id` | params: pId | `mensagens.enviar` | ficheiro |
| `GET` | `/api/mensagens/anexo/:id` | params: pId | `mensagens.anexo` | ficheiro |

#### Reunioes

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/reunioes` |  | `reunioes.listar` |  |
| `GET` | `/api/reunioes/candidatos` |  | `reunioes.candidatos` |  |
| `POST` | `/api/reunioes` | body: R_ | `reunioes.marcar` |  |
| `GET` | `/api/reunioes/:id` | params: pId | `reunioes.obter` |  |
| `PUT` | `/api/reunioes/:id` | params: pId, body: R_.partial | `reunioes.alterar` |  |
| `POST` | `/api/reunioes/:id/responder` | params: pId, body: esquema na rota | `reunioes.responder` |  |
| `POST` | `/api/reunioes/:id/documentos` | params: pId | `reunioes.juntarDocumentos` |  |
| `GET` | `/api/reunioes/documentos/:id` | params: pId | `reunioes.documento` | ficheiro |
| `DELETE` | `/api/reunioes/documentos/:id` | params: pId | `reunioes.retirarDocumento` |  |
| `POST` | `/api/reunioes/:id/concluir` | params: pId, body: esquema na rota | `reunioes.concluir` |  |
| `POST` | `/api/reunioes/:id/cancelar` | params: pId, body: esquema na rota | `reunioes.cancelar` |  |

#### Avisos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/avisos` |  | `expediente.contadores` | contadores do cabeçalho: documentos por receber, mensagens por ler e convocatórias por responder |

#### Carreira

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/carreira/antiguidade` | query: esquema na rota | `pessoas.antiguidade` | carreiras |
| `GET` | `/api/carreira/elegiveis` | query: esquema na rota | `pessoas.elegiveis` |  |
| `GET` | `/api/carreira/reserva` | query: esquema na rota | `pessoas.projecaoReserva` |  |

#### Ausencias

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/ausencias` | query: esquema na rota | `ausencias.listar` | licenças |
| `POST` | `/api/ausencias` | body: ausencia | `ausencias.criar` |  |
| `PUT` | `/api/ausencias/:id` | params: pId, body: editarAusencia | `ausencias.editar` |  |
| `DELETE` | `/api/ausencias/:id` | params: pId | `ausencias.remover` |  |

#### Ponto

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/ponto/livro` | query: esquema na rota | `ponto.livro` |  |
| `GET` | `/api/ponto/mes` | query: esquema na rota | `ponto.mes` |  |
| `POST` | `/api/ponto/marcacoes` | body: esquema na rota | `ponto.marcarManual` |  |
| `DELETE` | `/api/ponto/marcacoes/:id` | params: pId | `ponto.apagarMarcacao` |  |
| `POST` | `/api/ponto/faltas` | body: esquema na rota | `ponto.faltasDoDia` |  |
| `GET` | `/api/ponto/horario` |  | `ponto.horario` |  |
| `PUT` | `/api/ponto/horario` | body: esquema na rota | `ponto.definirHorario` |  |
| `GET` | `/api/ponto/aparelhos` |  | `ponto.aparelhos` |  |
| `PUT` | `/api/ponto/aparelhos/:id` | params: pId, body: esquema na rota | `ponto.editarAparelho` |  |
| `DELETE` | `/api/ponto/aparelhos/:id` | params: pId | `ponto.apagarAparelho` |  |
| `POST` | `/api/ponto/aparelhos/:id/enviar-pessoal` | params: pId | `ponto.enviarPessoal` |  |
| `POST` | `/api/ponto/aparelhos/:id/digital` | params: pId, body: esquema na rota | `ponto.registarDigital` |  |

#### Faltas-civis

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/faltas-civis` | query: esquema na rota | `ausencias.mapaCivis` | mapa de efectividade do pessoal civil (controlo de faltas, mês a mês) |
| `PUT` | `/api/faltas-civis` | body: esquema na rota | `ausencias.marcarFalta` |  |

#### Licencas

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/licencas` | query: esquema na rota | `licencas.listar` |  |
| `POST` | `/api/licencas/verificar` | body: licenca | `licencas.verificar` |  |
| `POST` | `/api/licencas` | body: licenca | `licencas.criar` |  |
| `DELETE` | `/api/licencas/:id` | params: pId | `licencas.remover` |  |

#### Unidades

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/unidades` |  | `organica.unidades` | quadro orgânico |
| `POST` | `/api/unidades` | body: unidade | `organica.guardarUnidade` |  |
| `PUT` | `/api/unidades/:id` | params: pId, body: unidade | `organica.guardarUnidade` |  |
| `DELETE` | `/api/unidades/:id` | params: pId | `organica.removerUnidade` |  |

#### Cargos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/cargos` | query: esquema na rota | `organica.cargos` |  |
| `POST` | `/api/cargos` | body: cargo | `organica.guardarCargo` |  |
| `PUT` | `/api/cargos/:id` | params: pId, body: cargo | `organica.guardarCargo` |  |
| `POST` | `/api/cargos/:id/colocar` | params: pId, body: esquema na rota | `organica.colocarCivil` | pessoal civil nos cargos civis (sem proposta) |
| `POST` | `/api/cargos/:id/retirar` | params: pId, body: esquema na rota | `organica.retirarCivil` |  |
| `DELETE` | `/api/cargos/:id` | params: pId | `organica.removerCargo` |  |

#### Utilizadores

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/utilizadores` |  | `sessao.listar` | administração |
| `POST` | `/api/utilizadores/contas-pessoas` | body: contasPessoas | `sessao.criarContasPessoas` |  |
| `POST` | `/api/utilizadores` | body: utilizador | `sessao.criar` |  |
| `POST` | `/api/utilizadores/:id/2fa/repor` | params: pId | `doisFatores.repor` |  |
| `PUT` | `/api/utilizadores/:id/permissoes` | params: pId, body: esquema na rota | `sessao.definirPermissoes` | o Comandante escolhe o que a conta pode fazer (vale logo) |
| `PUT` | `/api/utilizadores/:id` | params: pId, body: editarUtilizador | `sessao.editar` |  |

#### Tabela-salarial

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/tabela-salarial` |  | `tabelaSalarial.ver` | documentos pessoais emitidos da ficha (declarações numeradas, guias, fichas) e quem os assina |
| `PUT` | `/api/tabela-salarial/:posto` | params: esquema na rota, body: esquema na rota | `tabelaSalarial.alterarPosto` |  |

#### Plano-ferias

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/plano-ferias` | query: esquema na rota | `planoFerias.ver` |  |
| `PUT` | `/api/plano-ferias` | body: esquema na rota | `planoFerias.definir` |  |
| `GET` | `/api/plano-ferias/area` | query: esquema na rota | `planoFerias.daArea` | o plano de férias de cada área (pelo chefe da área) e o de cada pessoa (a sua conta) |
| `PUT` | `/api/plano-ferias/area` | body: esquema na rota | `planoFerias.definirNaArea` |  |
| `GET` | `/api/plano-ferias/guias` | query: mesAno | `planoFerias.guiasDoMes` |  |
| `PUT` | `/api/plano-ferias/guias/:id/levantamento` | params: pId, body: esquema na rota | `planoFerias.registarLevantamento` |  |
| `POST` | `/api/plano-ferias/guias/imprimir` | body: esquema na rota | `planoFerias.imprimirGuias` |  |
| `POST` | `/api/plano-ferias/guias` | body: mesAno | `planoFerias.prepararGuias` |  |
| `POST` | `/api/plano-ferias/importar` | body: esquema na rota | `planoFerias.importar` |  |

#### Tabela-salarial-civis

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/tabela-salarial-civis/cargos` |  | `tabelaSalarial.verCivisCargos` |  |
| `PUT` | `/api/tabela-salarial-civis/cargos` | body: esquema na rota | `tabelaSalarial.alterarCargoCivil` |  |
| `GET` | `/api/tabela-salarial-civis` |  | `tabelaSalarial.verCivis` |  |
| `PUT` | `/api/tabela-salarial-civis/:categoria` | params: esquema na rota, body: esquema na rota | `tabelaSalarial.alterarBaseCivil` |  |

#### Declaracoes

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/declaracoes` | query: esquema na rota | `documentosEmitidos.declaracoes` |  |
| `POST` | `/api/declaracoes/impressoes` | body: esquema na rota | `documentosEmitidos.registarImpressao` |  |

#### Definicoes

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/definicoes/assinaturas` |  | `documentosEmitidos.assinaturas` |  |
| `PUT` | `/api/definicoes/assinaturas` | body: assinaturas | `documentosEmitidos.guardarAssinaturas` |  |
| `GET` | `/api/definicoes/numeracao-declaracoes` |  | `documentosEmitidos.numeracao` | a numeração das declarações (a partir de que número começam no ano) e o salário dos docentes (posto e categoria) |
| `PUT` | `/api/definicoes/numeracao-declaracoes` | body: esquema na rota | `documentosEmitidos.definirNumeracao` |  |
| `GET` | `/api/definicoes/salarios-docentes` |  | `documentosEmitidos.salariosDocentes` |  |
| `PUT` | `/api/definicoes/salarios-docentes` | body: esquema na rota | `documentosEmitidos.guardarSalarioDocente` |  |

#### Divisao-administrativa

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/divisao-administrativa` |  | `divisao.lista` | as províncias, os municípios e as comunas de Angola (para a naturalidade e a morada das fichas) |
| `POST` | `/api/divisao-administrativa/actualizar` |  | `divisao.actualizar` |  |

#### Auditoria

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/auditoria/estatisticas-fichas` | query: esquema na rota | `estatisticasFichas.calcular` | estatísticas das alterações feitas nas fichas (período: de/até; por omissão os últimos 12 meses) |
| `GET` | `/api/auditoria` | query: esquema na rota | `auditoria.listar` |  |
| `POST` | `/api/auditoria/exportacao` | body: esquema na rota | `exigir` | cada exportação para Excel ou PDF fica registada (quem levou que dados) |

#### Copias

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/copias` |  | `copias.listar` | cópias de segurança: a lista, fazer uma agora e descarregar uma (o ficheiro cifrado) |
| `POST` | `/api/copias` |  | `copias.fazer` |  |
| `POST` | `/api/copias/carregar` |  | `copias.carregar` |  |
| `POST` | `/api/copias/:nome/restaurar` | params: esquema na rota, body: esquema na rota | `copias.restaurar` |  |
| `GET` | `/api/copias/:nome` | params: esquema na rota | `copias.ficheiro` |  |

#### Portal

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/portal` |  | `sincronizacao.estado` |  |
| `POST` | `/api/portal/enviar` |  | `exigir` |  |
| `POST` | `/api/portal/emails-acesso` | body: esquema na rota | `sincronizacao.criarEmailsAcesso` |  |
| `POST` | `/api/portal/reenviar-todos` |  | `sincronizacao.reenviarTodos` |  |

#### Academicos

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/academicos/resumo` |  | `pessoas.resumoAcademico` | estudantes e docentes (também os de fora da ESG), com o estado no portal cada ano lectivo em separado: quantos estudantes e docentes, e de onde vieram |
| `GET` | `/api/academicos` | query: esquema na rota | `pessoas.listar` | anoLetivo: só os docentes (ou estudantes) desse ano lectivo — também os que já saíram ou que hoje têm outro vínculo |

#### Pessoas-existente

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/api/pessoas-existente` | query: esquema na rota | `pessoas.existente` | quem já tem ficha (BI, NIP ou n.º de agente) e o estudante que já fez um curso e entra noutro |

#### Fichas-acesso

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/fichas-acesso` | body: esquema na rota | `sincronizacao.fichasAcesso` |  |

## Consulta das fichas pelos outros sistemas

Só a Gestão Escolar e a Biblioteca, na rede interna, em pedido assinado (INTEGRACAO_CHAVE, cabeçalhos X-Esg-*). Devolve os dados pessoais pedidos, sem os guardar do outro lado; cada consulta fica na auditoria.

Ficheiro: [`api-pessoal/src/http/integracao.js`](../../api-pessoal/src/http/integracao.js) · 3 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `POST` | `/api/integracao/fichas` |  | `consultaFichas.fichas` |  |
| `POST` | `/api/integracao/ficha` |  | `consultaFichas.ficha` | a ficha (Identificação, Militar, Formação e Carreira) e a fotografia, para a Biblioteca |
| `POST` | `/api/integracao/foto` |  | `consultaFichas.foto` |  |

## Relógios de ponto (protocolo ADMS/iclock)

Os relógios biométricos enviam as marcações. Só aceita aparelhos registados (número de série) e das redes configuradas.

Ficheiro: [`api-pessoal/src/http/aparelhosPonto.js`](../../api-pessoal/src/http/aparelhosPonto.js) · 5 rotas.

#### Geral

| Método | Endereço | Validação | Serviço | Notas |
|---|---|---|---|---|
| `GET` | `/iclock/cdata` |  | `ponto.apresentacao` |  |
| `POST` | `/iclock/cdata` |  | `ponto.receber` |  |
| `GET` | `/iclock/getrequest` |  | `ponto.ordens` |  |
| `POST` | `/iclock/devicecmd` |  | `ponto.respostas` |  |
| `GET` | `/iclock/ping` |  |  |  |
