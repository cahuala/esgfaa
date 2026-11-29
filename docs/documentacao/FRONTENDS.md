# Aplicações web (frontends)

Um só projecto React (`src/`, Vite) compila **quatro aplicações** independentes (`vite.config.js`, `rollupOptions.input`):

| Aplicação | Entrada HTML | Código | Router | API que usa | Onde corre |
|---|---|---|---|---|---|
| Site público | `index.html` | `src/main.jsx`, `src/App.jsx`, `src/pages`, `src/components` | `BrowserRouter` | `/api/publico` | servidor online |
| Painel de gestão | `admin/index.html` | `src/admin` | `HashRouter` | `/api/admin` | sistemas internos (o mesmo painel muda conforme `SISTEMA`) |
| Portal Académico | `portal/index.html` | `src/portal` | `HashRouter` | `/api/portal` | servidor online |
| Sistema de Pessoal | `pessoal/index.html` | `src/pessoal` | `HashRouter` | `api-pessoal` (`/api`) | rede interna |

## 1. Tecnologia

- **React 19** com hooks e contexto (sem bibliotecas de estado); **React Router 7**.
- **Tema Color Admin 5.5** (Bootstrap) no painel, portal e Pessoal, com a identidade da Escola
  (`src/admin/identidade.css`), modo claro e escuro (`src/tema`). Ícones Font Awesome (incluídos, sem CDN).
- **Gráficos**: Chart.js. **Editor de texto**: TipTap (filtrado com DOMPurify antes de mostrar).
- **PDF**: pdf.js para ler (`src/leitor`, o mesmo leitor da revista, das aulas e das obras digitais); jsPDF e
  pdf-lib para criar documentos (declarações, pautas, cartões, diplomas).
- **Excel**: write-excel-file (cria `.xlsx` verdadeiros no navegador, com fórmulas, células fundidas e o emblema).
- **QR**: `qrcode` (criar) e `jsQR` (ler com a câmara, quando o navegador não tem `BarcodeDetector`).
- **OCR**: tesseract.js com o português, para digitalizações no Pessoal.
- **Testes**: Vitest e Testing Library (`*.test.jsx`), ESLint com as regras de React e hooks.

## 2. Organização comum

| Pasta | Para quê |
|---|---|
| `src/i18n` | línguas (pt, en, fr, es): `tx('texto')` traduz a interface; o que faltar aparece em português |
| `src/conteudo` | os conteúdos do site (da API, ou de `src/data` quando a API não responde) |
| `src/leitor` | leitor de PDF |
| `src/tema` | claro e escuro |
| `src/utils` | datas, calendário, horário da biblioteca, prova anti-robô, tempo real (SSE), exportar tabelas, instalar como app |
| `public/<app>/manifest.webmanifest`, `sw.js`, `icones` | cada aplicação instala-se como app (PWA) no telemóvel e no computador |
| `public/portal/manual`, `public/pessoal/manual` | manuais de utilização (HTML e PDF) |

## 3. Sessão e chamadas à API

- Cada aplicação tem o seu `api.js` (`src/admin/api.js`, `src/portal/api.js`, `src/pessoal/api.js`): `fetch` com
  `credentials: 'include'` e o cabeçalho `X-Sessao: cookie`. A sessão vive num **cookie HttpOnly** que o JavaScript
  não lê. Só se o navegador recusar cookies de outro site é que se usa o token de reserva em memória.
- Um 401 leva ao ecrã de entrada; um 403 mostra «sem permissão»; os erros de validação aparecem junto do campo.
- **Entrada**: e-mail e palavra-passe, a prova «Não sou um robô» (`button.nsr-caixa`, resolve um desafio de trabalho
  no navegador) e, nos papéis que a exigem, o código da verificação em dois passos.
- **Tempo real**: `src/utils/tempoReal.js` abre o canal SSE; contadores e listas actualizam-se sem recarregar.

## 3A. Sem ligação e pesquisa

- **Sem ligação ao servidor** (painel e Pessoal): a página abre da cópia do service worker, mostra as últimas leituras
  e põe as gravações numa fila que se envia quando o servidor volta; aviso no topo com as alterações em fila e as
  recusadas (`src/utils/filaOffline.js`, `src/components/EstadoLigacao`). Ver [ARQUITECTURA.md §5A](ARQUITECTURA.md).
- **Pesquisa no cabeçalho** (`src/admin/componentes/PesquisaGlobal.jsx`): ecrãs, pessoas, turmas, cadeiras, obras,
  leitores, conteúdos do site e contas, conforme as permissões; atalho «/», Enter abre o primeiro.
- **Províncias, municípios e comunas**: a lista oficial de Angola (21 províncias, 326 municípios e as comunas, divisão
  de 2024) vem com o Sistema de Pessoal (`api-pessoal/src/dominio/pessoal/divisaoAdministrativa.json`, tirada de
  https://angolaprovinciasapi.ao/api/v2/provinces) e funciona sem internet. Na ficha, a naturalidade e a morada
  escolhem-se da lista (pode-se escrever outro nome). Com internet, «Listas do sistema › Actualizar províncias,
  municípios e comunas» vai buscar a versão nova à API.

## 4. Site público (`src/pages`)

Rotas: `/`, `/Institucional`, `/Noticias` e `/Noticias/:slug`, `/Eventos` e `/Eventos/:id`, `/Artigos`, `/Revista`,
`/Cursos`, `/Contactos`, `/Biblioteca`, `/Privacidade`, `/Comandantes`, `/Candidatura`.

- Funciona sem a API (conteúdos em `src/data`); com ela mostra o que se aprova no painel, gostos, comentários
  (moderados) e visualizações. Em quatro línguas.
- **Biblioteca** (`src/pages/Biblioteca`): separadores **Catálogo** (áreas pela CDU, facetas por tipo, idioma e
  década, ficha da obra, disponibilidade), **Marcar visita** (assistente em 4 passos: obras, dia num calendário do
  mês, hora em cartões com os lugares livres, dados e prova anti-robô; devolve um código), **O meu pedido** (estado
  pelo código, cancelar) e **Horário e salas** (aberta ou fechada agora, horário da semana, lugares livres).
  Só aparecem as obras aprovadas pelo Comandante para o portal.

## 5. Painel de gestão (`src/admin`)

O menu (`Layout.jsx`) tem grupos que abrem e fecham (estilo Color Admin) e só mostra o que o papel pode
(`pode('recurso.acao')`); o servidor volta a verificar em cada pedido. O título e os grupos mudam conforme o sistema
(`src/admin/sistema.js`: Gestão Escolar, Gestão do Site, Biblioteca, Cibersegurança).

| Grupo | Ecrãs |
|---|---|
| Geral | Painel (cartões e gráficos clicáveis, por papel), **Por aprovar** (o que espera o Comandante ou o Director de Ensino) |
| Administração Escolar | Fichas dos estudantes e docentes, Turmas, Matrículas, Docentes nas cadeiras, Lançar notas, Pautas, Alterações de notas, Provas para imprimir, Emitir documentos, Pedidos de documentos, Calendário académico, Avisos do portal, Indicadores académicos, Antigos alunos, Inquéritos de satisfação, Integridade académica, Anos lectivos e semestres, Cursos e departamentos, Verificar docentes, Arquivo e instalação, Ferramentas externas |
| Site e biblioteca | Páginas do site, notícias, artigos, eventos, cursos, revistas, Traduções dos dados, Mensagens do site, Comentários, Publicidade; Catálogo, Empréstimos, Salas de leitura, Horário e planta, Visitas marcadas, Leitores, Sugestões de compra, Inventário, Relatórios |
| Administração do sistema | Utilizadores, Papéis e permissões, Monitorização, Centro de segurança, Cópias de segurança, Registo de actividades, Acontecimentos importantes, Pedidos sobre dados pessoais |

Documentos oficiais (`src/admin/paginas/academico/documentos`): pautas por cadeira, pauta da turma, **pauta final**
(igual às pautas assinadas do arquivo: emblema, título, «APROVADO / O COMANDANTE», blocos com a média, média final,
classificação, assinaturas e legenda; o Excel leva as fórmulas), declarações, certificados, diplomas, horários,
relações nominais e folhas de presença. Todos imprimem e exportam para Excel (`csv.js`: `descarregarExcel`, com o
emblema das pautas assinadas).

## 6. Portal Académico (`src/portal`)

| Quem | Ecrãs |
|---|---|
| Estudante | A minha turma, **Marcar presença** (lê o código QR da aula com a câmara), Calendário, Horário, Notas, Percurso académico, Os meus emblemas, Avisos, Pedidos de documentos, Biblioteca (catálogo, os meus livros, sugerir compra), Mensagens, Notificações, Inquéritos, Perfil |
| Docente | Painel, As minhas cadeiras, Calendário, Horário, Banco de perguntas, Originalidade, Mensagens, Perfil |

- **Sala de aula** (`src/portal/cadeira/SalaAula.jsx`), como o YouTube: a aula (PDF, vídeo, página…) ao centro e,
  à direita, os capítulos da cadeira com os itens e o progresso de cada um; «Mensagem ao professor» sobre o conteúdo
  aberto. O docente vê os mesmos capítulos e carrega o material directamente num capítulo.
- **Presenças**: o docente mostra no quadro o código QR da aula (válido por pouco tempo) ou marca à mão presentes e
  faltas; o estudante lê-o em «Marcar presença» e fica presente.
- **Página da cadeira** ao estilo do Moodle: capítulos, materiais, trabalhos (correcção no PDF), questionários,
  fórum, grupos, livro de notas, relatórios, cópias da cadeira e importação do Moodle.
- **App no telemóvel**: instala-se e recebe avisos (Web Push), mesmo com o portal fechado.

## 7. Sistema de Pessoal (`src/pessoal`)

Menu por áreas; cada conta vê só as áreas que o Comandante lhe deu (ver nas leituras, alterar nas escritas):

| Área | Ecrãs |
|---|---|
| Efectivos | Painel, Pessoal (fichas), Dados por completar, Estudantes, Docentes, Nova ficha, Importar Excel e fotos, Processos individuais |
| Carreiras | Propostas, Extractos, Em condições de promoção, Listas de antiguidade, Reserva e reforma |
| Ausências e férias | Licenças, Faltas e ausências, Livro de ponto (civis), Controlo de faltas (civis), Plano de férias |
| Salários | Tabela salarial (militares), Tabela salarial (civis) |
| Documentos e mapas | Declarações, Histórico dos efectivos, Efectividade, Mapas estatísticos, Pessoal proposto, Listas |
| Organização | Orgânica e planeamento, Empregados domiciliares |
| Comunicação | Secretária digital (despachos do Comandante), O que cada conta pode fazer, Expediente, Mensagens, Férias, A minha ficha |
| Administração | Utilizadores, Listas do sistema, Assinaturas dos documentos, Auditoria, Ligação ao portal, Cópias de segurança, Pedidos sobre dados pessoais, Privacidade |

## 8. Compilar e publicar

```bash
npm install
npm run dev        # http://localhost:5173 (site), /admin/, /portal/, /pessoal/
npm run build      # dist/ com as quatro aplicações
```

`VITE_API_URL` aponta para a API. Em produção o Caddy serve o `dist/` e encaminha `/api` para a API; o Content
Security Policy é gerado no build (`vite.config.js`, com os hashes dos scripts em linha).
