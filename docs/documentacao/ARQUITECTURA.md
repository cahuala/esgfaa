# Arquitectura do sistema

## 1. Objectivos e decisões principais

| Decisão | Porquê |
|---|---|
| **Sistemas separados**, cada um com a sua base de dados (Pessoal, Gestão Escolar, Gestão do Site, Biblioteca, Cibersegurança, online) | Uma falha ou intrusão num sistema não chega aos outros; os dados pessoais dos efectivos nunca saem da rede interna (Lei n.º 22/11). |
| **Um só código para os sistemas académicos** (`api/`), com o papel escolhido por `SISTEMA` | Uma correcção serve todos; cada instalação só monta as rotas e as tarefas que são suas. |
| **Domain-Driven Design** em camadas (domínio, aplicação, infraestrutura, interfaces) | As regras da Escola (avaliação, matrículas, empréstimos, carreiras) ficam isoladas de Express e SQL e testam-se sozinhas. |
| **Regras no servidor** | Cada caso de uso verifica a permissão (`actor.exigir('recurso.acao')`); o menu só esconde. Há um teste que chama todas as rotas de leitura com papéis sem permissão. |
| **O Comandante decide** | Publicar no site, criar contas e mudar papéis, homologar, aprovar a distribuição do serviço docente, pôr obras no portal, deferir visitas e despachar no Pessoal só valem com ele (`SO_DO_COMANDANTE`). |
| **Funcionar sem internet** | A rede interna não depende de serviços externos: tradução (LibreTranslate local), prova anti-robô própria, tipos de letra e bibliotecas incluídos, instalação a partir de pendrive. |
| **Simples de usar e de manter** | React sem frameworks de estado; Express com zod; Prisma com migrações; Docker numa só máquina por sistema. |

## 2. Os sistemas e onde correm

| Sistema | Código | `SISTEMA` | Onde | Quem usa |
|---|---|---|---|---|
| Sistema de Gestão de Pessoal | `api-pessoal/` + `src/pessoal` | — | rede interna (Windows ou Linux) | Repartição de Pessoal e Quadros, chefes de área, Comandante (despachos) |
| Sistema de Gestão Escolar | `api/` + `src/admin` | `escolar` | rede interna | Administração Escolar, Direcção de Ensino, directores de curso, Comandante |
| Sistema de Gestão do Site | `api/` + `src/admin` | `site` | rede interna | equipa de comunicação, Comandante (aprovar) |
| Sistema de Biblioteca | `api/` + `src/admin` | `biblioteca` | rede interna | bibliotecário, Comandante (aprovar) |
| Sistema de Cibersegurança | `api/` + `src/admin` | `ciberseguranca` | rede interna | responsável de cibersegurança (só observa todos) |
| Servidor online | `api/` + `src/pages`, `src/portal` | `online` | internet | visitantes, estudantes, docentes |
| Instalação completa (demonstração, servidor de teste) | `api/` | vazio | qualquer | todos os papéis num só painel |

Servidor de teste: `esg.imnoove.com` (site, portal, painel) e `pessoal-esg.imnoove.com`, publicado com
`./deploy/teste.sh` (Docker, `deploy/docker-compose.teste.yml`).

## 3. Camadas e fluxo de um pedido

O detalhe das pastas está em [api/README.md](../../api/README.md#arquitetura). Em resumo:

```
interfaces/http (Express)      rota: valida a forma do pedido com zod (esquemas.js), lê a sessão
        │
aplicacao (casos de uso)       verifica quem pode (actor.exigir), aplica as regras do domínio, regista a actividade
        │
dominio (regras puras)         sem Express nem SQL: avaliação, matrículas, empréstimos, horário, carreiras…
        │
infraestrutura                 repositórios Prisma (o único sítio com SQL), ficheiros, correio, push, tradução
```

- **Injecção de dependências** em `api/src/contentor.js` (e `api-pessoal/src/contentor.js`): liga repositórios e
  serviços; os testes trocam peças sem simular módulos.
- **Erros com código** (`validacao` 400, `nao_autenticado` 401, `sem_permissao` 403, `nao_encontrado` 404, `conflito`
  409, `conta_bloqueada` 423, limite 429). Resposta sempre `{ "erro", "codigo" }`; erros inesperados respondem 500 sem
  detalhes, com o `X-Request-Id` para os encontrar no registo.
- **Tempo real**: avisos por Server-Sent Events (`/api/admin/eventos`, `/api/portal/eventos`, `/api/eventos` no
  Pessoal); depois de uma gravação os contadores e as listas abertas actualizam-se sem recarregar.
- **Tarefas periódicas** (`api/src/server.js`): replicação, lembretes de devolução da biblioteca (diário), lembretes
  de prazos do portal, limpeza de dados conforme os prazos de conservação.

## 4. Dados

- **PostgreSQL** (uma base por sistema), acedido com **Prisma 7** e o adaptador `pg`.
  Modelos: `api/prisma/schema.prisma` (107) e `api-pessoal/prisma/schema.prisma` (37).
- **Migrações**: `npx prisma migrate deploy` em cada actualização (os instaladores fazem-no). Nunca se apagam
  migrações já aplicadas; uma mudança nova é sempre uma migração nova.
- **Dados pessoais sensíveis cifrados na base** com `DADOS_CHAVE` (AES-256-GCM): BI, contactos, moradas. Sem a chave
  não se recuperam — guardar cópia em cofre.
- **Ficheiros** (fotografias, documentos, materiais, digitalizações) em disco, com nome aleatório; os privados só se
  servem com sessão e verificação de acesso; o tipo real confirma-se pelos primeiros bytes.
- **Prazos de conservação** configuráveis (`CONSERVAR_*_MESES`): acessos, actividades, contactos, IP dos comentários,
  eventos de segurança.

## 5. Interligação entre sistemas

### 5.1 Pessoal → Gestão Escolar (integração)

O Sistema de Pessoal é a fonte das pessoas: regista docentes e estudantes (militares, polícias, civis, estrangeiros)
e envia-os à Gestão Escolar em `POST /api/integracao/...`, com assinatura **HMAC-SHA256** sobre o corpo e a hora
(janela de 5 minutos, segredo `INTEGRACAO_CHAVE`). Também envia quem ocupa os cargos (Comandante, Director de
Ensino…) para os documentos sairem assinados por quem está no cargo. A **matrícula não é automática**: a Gestão
Escolar só sugere a turma; a Repartição matricula.

### 5.1A Só o Pessoal guarda os dados pessoais

Decisão da Escola: com excepção do Sistema de Pessoal, nenhum sistema guarda dados pessoais.

- A Gestão Escolar, a Biblioteca e o servidor online guardam só a **identificação**: nome, NIP/número, posto, ramo,
  unidade e e-mail (`CAMPOS_IDENTIFICACAO` em `api/src/aplicacao/academico/pessoal/registo.js`).
- O telefone, a data de nascimento, a naturalidade, a província, a nacionalidade, o género, a habilitação, a área
  de formação, a função e a especialidade **consultam-se ao vivo** no Pessoal (`POST /api/integracao/fichas` do
  Pessoal, pedido assinado com `INTEGRACAO_CHAVE`; `api/src/infraestrutura/pessoal/fichasPessoal.js`), quando se abre
  uma ficha ou se imprime uma lista que os pede. Juntam-se só à resposta; cada consulta fica na auditoria do Pessoal.
- No arranque, cada sistema retira das contas que já tinha os dados pessoais copiados antes desta decisão
  (`api/src/infraestrutura/bd/soIdentificacao.js`).
- Configuração: `PESSOAL_API_URL` na Gestão Escolar e na Biblioteca (os instaladores põem-no quando o Pessoal está no
  mesmo servidor). O servidor online nunca chega ao Pessoal. Sem ligação, as colunas saem em branco, com aviso.

### 5.1B Efectivo da Escola na Biblioteca e «nada consta»

- O Pessoal envia à Biblioteca o efectivo da Escola (militares e civis: referência, nome, NIP, posto, unidade e se
  ainda está na Escola) de 10 em 10 minutos, só quando muda (`BIBLIOTECA_API_URL` no Pessoal). Cada um fica leitor
  com cartão, sem documentos nem contactos; quem sai da Escola fica inactivo e não leva mais livros.
- **«Nada consta»**: a ficha da pessoa no Pessoal e o registo da saída mostram os livros por devolver
  (`GET /api/pessoas/:id/nada-consta`); os diplomas da turma na Gestão Escolar mostram os dos estudantes
  (`BIBLIOTECA_API_URL` na Gestão, ou o serviço local na instalação completa). Avisa, não bloqueia.

### 5.1C Passagem pela Cibersegurança

Decisão da Escola: sempre que os sistemas comunicam entre si, o pedido passa primeiro pelo Sistema de Cibersegurança,
que o verifica e só então o entrega (`api/src/aplicacao/passagem.js`, `POST /api/passagem`).

- Quem envia (`CIBERSEGURANCA_URL`): o Pessoal (contas, assinaturas, efectivo, «nada consta»), a Gestão Escolar e a
  Biblioteca (consultas das fichas, «nada consta») e os sistemas internos na replicação com o servidor online.
- A Cibersegurança verifica: destino autorizado (`CIBERSEGURANCA_DESTINOS`), caminho de integração ou replicação,
  assinatura do remetente (válida, se tiver a chave), JSON sem armadilhas (`__proto__`), sem injecções nas
  integrações, e a resposta (tipo e tamanho). Recusa o resto e regista um evento de segurança.
- Ao entregar, junta o seu selo (HMAC com `CIBERSEGURANCA_CHAVE`); os sistemas com essa chave só aceitam pedidos com
  o selo. Sem a Cibersegurança a responder, nada passa: os sistemas guardam e voltam a tentar.
- O Centro de segurança mostra as últimas passagens e as recusas. Os serviços externos (consulta do BI, correio,
  tradução) não passam por ela.
- Os instaladores ligam tudo quando os sistemas estão no mesmo servidor; no servidor online, pôr à mão
  `CIBERSEGURANCA_CHAVE` para ele só aceitar a replicação que passou pela Cibersegurança.

### 5.2 Replicação (sistemas internos ⇄ online)

- Cada tabela tem um **dono** (`api/src/dominio/replicacao/donos.js`): o Site é dono das notícias e páginas; a Gestão
  Escolar das contas do portal, turmas, cadeiras e notas; a Biblioteca do catálogo e dos empréstimos; o online do que
  os visitantes e estudantes fazem (comentários, entregas, mensagens, marcações de visita).
- Alguns campos são de outro sistema (`campos`): por exemplo a palavra-passe da conta do portal muda-se no online.
- Cada sistema interno envia as suas alterações ao online e recebe as que lhe interessam, a cada
  `REPLICACAO_INTERVALO_S`, num pedido assinado (HMAC, `REPLICACAO_CHAVE`) em `POST /api/replicacao/trocar`.
- O online numera as linhas novas a partir de mil milhões, para nunca chocarem com as dos internos.
- Se chega uma linha cuja "mãe" ainda não chegou, guarda-se e tenta-se de novo na troca seguinte.
- O estado da replicação (até onde se trocou, erros) vê-se no Sistema de Cibersegurança.

### 5.3 O que não se replica

Contas do painel, papéis, registo de actividades, eventos de segurança e sessões ficam só no sistema onde estão.

## 5A. Trabalhar sem ligação ao servidor (fila no navegador)

Se a rede interna ou o servidor falharem, o painel e o Sistema de Pessoal continuam a funcionar em cada computador:

- **A página abre** a partir da cópia guardada pelo service worker (`public/admin/sw.js`, `public/pessoal/sw.js`), que
  guarda só a aplicação (scripts, estilos, imagens), nunca dados.
- **Leituras**: cada resposta da API fica guardada no navegador (IndexedDB, `src/utils/filaOffline.js`); sem servidor,
  mostra-se a última leitura, com o aviso «Sem ligação ao servidor» no topo (`src/components/EstadoLigacao`).
- **Gravações** (dados em JSON) ficam numa **fila**, pela ordem em que se fizeram. Quando o servidor volta, enviam-se
  sozinhas (de 20 em 20 s, ou logo que a rede volta), uma de cada vez também entre separadores (Web Locks).
- **Sem repetições**: cada pedido da fila leva `X-Id-Pedido`; o servidor (`middlewares/pedidoUnico.js`, e o mesmo no
  Pessoal) devolve a mesma resposta se o pedido já tiver sido gravado e responde 425 se ainda estiver a gravar.
- **Recusas**: o que o servidor recusar (ex.: alguém mudou entretanto o mesmo registo) fica na fila com o motivo, para
  a pessoa ver e descartar.
- **Fica sempre de fora** (precisa de ligação): entrar, palavras-passe, verificação em dois passos, cópias de segurança
  e envio de ficheiros.
- **Privacidade**: as leituras guardadas são da conta que entrou e apagam-se ao sair; a fila só se envia com a mesma conta.
- Limite: um computador só mostra o que já tinha aberto antes de a ligação cair.

## 5B. Pesquisa em todo o sistema

A caixa do cabeçalho do painel (`GET /api/admin/procurar`, `api/src/aplicacao/procuraGeral.js`) procura, numa só vez,
os ecrãs do menu, estudantes e docentes, turmas, cadeiras, obras e leitores da biblioteca, conteúdos do site e contas —
cada área só se a conta tiver a permissão de a ver. Sem acentos, cada palavra tem de aparecer e perdoa-se uma letra
errada (`api/src/dominio/comum/procura.js`). O Sistema de Pessoal tem a sua pesquisa geral (nome, NIP, n.º de agente,
BI, posto, cargo, unidade, telefone…); o portal procura no fórum e no catálogo; o site, no catálogo da biblioteca.

## 6. Segurança

| Ameaça | Defesa |
|---|---|
| Adivinhar palavras-passe | scrypt com sal; política (10+ caracteres, letras e números, sem palavras comuns); 5 falhas bloqueiam 15 min; limite por IP; prova anti-robô própria («Não sou um robô», desafio de trabalho) |
| Roubo de sessão | cookie `HttpOnly`, `Secure`, `SameSite`; JWT HS256 com emissor, audiência e versão da conta; sair revoga; mudar senha ou papel termina todas as sessões; expiração por inactividade |
| Acesso indevido por URL (pastas, rotas) | as regras estão nos casos de uso; teste automático `permissoesRotas.test.js`; ficheiros privados só com sessão; nada é listado; o painel só responde a partir das redes internas (`PAINEL_REDES`) |
| Papéis críticos | verificação em dois passos (TOTP) obrigatória para os papéis configurados (`DOIS_FATORES_PAPEIS`) |
| XSS | React escapa o texto; o HTML do editor é filtrado no servidor (sanitize-html) e no cliente (DOMPurify); CSP com helmet |
| Injecção SQL | só Prisma ou SQL parametrizado, nos repositórios |
| Ficheiros maliciosos | tipos permitidos, confirmação pelos primeiros bytes, nomes aleatórios, `nosniff`; pacotes .zip com limite depois de descomprimir |
| Pedidos forjados entre servidores | HMAC com hora na integração e na replicação |
| Negação de serviço | limites de pedidos por IP e por conta; corpo JSON limitado a 2 MB |
| Desempenho | PostgreSQL com índices e caches em memória no próprio servidor (conteúdo do site, sessões); para centenas de utilizadores na rede da Escola não é preciso Redis (seria mais um serviço a instalar e manter em cada sistema) |
| Intrusão não detectada | Sistema de Cibersegurança: eventos de segurança de todos os sistemas, entradas falhadas, bloqueios, estado das cópias e da replicação |
| Leitura das conversas na base de dados | as mensagens entre docentes e estudantes e os avisos do portal ficam cifrados (AES-256-GCM); o aviso de mensagem nova não leva o conteúdo (nem no e-mail, nem no telemóvel) |
| Fuga de dados | dados sensíveis cifrados na base; cópias cifradas; exportações para Excel/PDF registadas (quem levou que dados) |

Verificação de 29/11/2026: nenhuma chave ou palavra-passe no código, no histórico do git nem no código publicado
(`dist`); rotas do painel auditadas por papel. `npm audit`: o cliente sem alertas; o `fast-xml-parser` (lê os pacotes
SCORM e as cópias do Moodle carregados pelos docentes) actualizado para 5.12.1; fica só o alerta do `effect`, dentro da
ferramenta de configuração do Prisma, que só lê o ficheiro de configuração do próprio projecto (não recebe dados de
fora); a correcção oferecida obrigaria a voltar ao Prisma 6, por isso fica para quando o Prisma publicar a sua.

## 7. Cópias de segurança

- **Ecrã «Cópias de segurança»** em todos os sistemas (painel e Pessoal): fazer uma agora, descarregar, carregar uma
  cópia de outro computador (até 8 GB, `COPIAS_MAX_MB`) e restaurar.
- **Cópias automáticas** diárias (`scripts/copias.mjs agendar`, hora `COPIAS_HORA`): base de dados e ficheiros num
  `.tar.gz` cifrado com AES-256-GCM (`COPIAS_CHAVE`, diferente da `DADOS_CHAVE`); ficam as últimas `COPIAS_MANTER` (30).
- **Pasta visível no Windows**: `C:\ESG-Copias-de-Seguranca\<sistema>`, com atalho no ambiente de trabalho, criada
  pelos instaladores. Recomenda-se copiar também para um disco externo (`COPIAS_EXTRA`).
- Restaurar pela linha de comandos: `node scripts/copias.mjs restaurar <ficheiro>`.

Alertas: a vigilância da Cibersegurança manda por e-mail (`SEGURANCA_EMAIL`, `SMTP_URL`) os alertas sérios — um
sistema que não responde, o disco quase cheio, a cópia de segurança automática que falhou ou tem mais de 36 horas —
cada um no máximo de 6 em 6 horas; e os pedidos recusados pela passagem contam como eventos de segurança.

## 8. Configuração

Todas as variáveis são validadas no arranque (`api/src/infraestrutura/config.js`, `api-pessoal/src/config.js`): um
valor errado impede o arranque com uma mensagem clara. As mais importantes:

| Variável | Para quê |
|---|---|
| `SISTEMA` | papel da instalação: `escolar`, `site`, `biblioteca`, `ciberseguranca`, `online` ou vazio (completo) |
| `DATABASE_URL` | PostgreSQL |
| `JWT_SECRET`, `DADOS_CHAVE` | sessões e cifra dos dados pessoais (obrigatórias em produção) |
| `INTEGRACAO_CHAVE` | Pessoal → Gestão Escolar |
| `REPLICACAO_CHAVE`, `REPLICACAO_URL`, `REPLICACAO_PARES`, `REPLICACAO_INTERVALO_S` | replicação |
| `PAINEL_REDES`, `REDES_INTERNAS` | de onde se pode abrir o painel e o Pessoal |
| `PUBLIC_URL`, `PORTAL_URL`, `PAINEL_URL`, `CORS_ORIGINS` | endereços públicos e origens autorizadas |
| `DOIS_FATORES`, `DOIS_FATORES_PAPEIS` | verificação em dois passos |
| `SMTP_URL`, `EMAIL_REMETENTE` | envio de e-mails (contas, avisos) |
| `VAPID_*` | avisos no telemóvel (criadas sozinhas se faltarem) |
| `LIBRETRANSLATE_URL` | tradução automática local |
| `JITSI_URL` | videoconferência no portal |
| `COPIAS_*` | cópias de segurança |
| `CONSERVAR_*_MESES` | prazos de conservação dos dados |

Exemplos: `api/.env.example`, `deploy/portal.env.example`, `deploy/pessoal.env.example`.

## 9. Instalação, actualização e servidor de teste

- **Produção com Docker**: [docs/INSTALACAO.md](../INSTALACAO.md) (`deploy/docker-compose.portal.yml`,
  `deploy/docker-compose.pessoal.yml`, Caddy com HTTPS automático).
- **Rede interna sem internet**: pendrive preparado com `node instalador/preparar-pendrive.mjs` e
  `node instalador/preparar-gestao.mjs`; no Windows, `INSTALAR-*-WINDOWS.bat` (um por sistema) e
  `ACTUALIZAR-*-WINDOWS.bat`. A actualização nunca apaga dados (aplica as migrações e mantém `dados/`).
- **Servidor de teste**: `./deploy/teste.sh` constrói e publica no servidor de teste.

## 10. Testes e qualidade

| Comando | O quê |
|---|---|
| `npx eslint .` | regras de estilo e de React (hooks, componentes) |
| `npx vitest run` | cliente: componentes e funções |
| `npm run build` | as quatro aplicações compilam |
| `cd api && npm test` | API: domínio, casos de uso e integração HTTP com PostgreSQL real (cada teste no seu esquema) |
| `cd api-pessoal && npm test` | API do Pessoal |
| `npm run test:e2e` | ponta-a-ponta com o navegador (portas 3101 e 5174) |

Os testes de integração usam `tests/apoio/ambiente.js` (`criarAmbiente`, `amb.criarUtilizador(papel)`,
`amb.com(token)`). Há testes próprios para segurança (permissões por rota, ficheiros, sessões), replicação,
integração, cópias de segurança e biblioteca.

## 11. Limitações conhecidas

- **Câmara no servidor de teste**: resolvido a 30/11/2026 — o site da ESG usa o bloco `(seguro-camera)` do Caddy
  partilhado (cópia do bloco comum com a câmara e o microfone permitidos); os outros sites não mudaram. Atenção: o
  contentor `noove-caddy-1` está a usar uma cópia em `/tmp/Caddyfile-novo`; se for recriado, confirme que lê o
  `Caddyfile` actual (`docker compose up -d caddy` no projecto noove, decisão de quem o administra).
- **Excel**: a biblioteca usada no navegador (write-excel-file) não escreve a escala de impressão nem as margens; as
  pautas saem em A4 horizontal e ajustam-se ao imprimir.
- **Dependências externas opcionais**: a verificação do BI (`BI_API_URL`) e a pesquisa de originalidade na web
  (`BRAVE_API_KEY`, `CORE_API_KEY`, `ANTHROPIC_API_KEY`) só funcionam se o cliente contratar esses serviços; sem
  eles, o sistema funciona e essas funções dizem que estão desligadas.
