# Documentação técnica — Ecossistema digital da Escola Superior de Guerra (ESG/FAA)

Documentação de entrega para a equipa que vai manter, instalar e evoluir os sistemas. Descreve o que existe,
como está construído e porquê, e o que cada utilizador faz em cada sistema.

| Documento | Conteúdo |
|---|---|
| [ARQUITECTURA.md](ARQUITECTURA.md) | Visão geral, os sistemas e onde correm, camadas (DDD), dados, replicação e integração, segurança, cópias de segurança, configuração, testes, instalação e manutenção |
| [FRONTENDS.md](FRONTENDS.md) | As quatro aplicações web (site, painel, portal, Pessoal): tecnologia, organização do código, rotas, sessões, ecrãs, PWA, exportações para Excel e PDF |
| [CASOS-DE-USO.md](CASOS-DE-USO.md) | Actores, permissões e os casos de uso de cada sistema, com o fluxo principal, as regras e os circuitos de aprovação |
| [API-GESTAO.md](API-GESTAO.md) | Referência de todas as rotas da API da Gestão Escolar, Site, Biblioteca e Portal (`api/`), gerada a partir do código |
| [API-PESSOAL.md](API-PESSOAL.md) | Referência de todas as rotas da API do Sistema de Gestão de Pessoal (`api-pessoal/`), gerada a partir do código |

**Em Word** (para a entrega, com capa, índice e o emblema da ESG): a pasta [word/](word/) tem os seis documentos;
no Word, ao abrir, aceite «actualizar os campos» para o índice ficar com as páginas.

Documentos que já existiam e continuam válidos:

- [README.md](../../README.md) — como correr no computador, testes e descrição funcional detalhada;
- [api/README.md](../../api/README.md) — arquitectura da API, segurança, base de dados e comandos;
- [docs/INSTALACAO.md](../INSTALACAO.md) — instalação em produção com Docker, chaves, cópias e lista de verificação;
- [instalador/LEIA-ME.txt](../../instalador/LEIA-ME.txt) — instalação a partir do pendrive (Windows e Linux, sem internet);
- manuais de utilização dentro das aplicações: `/portal/manual/` e `/pessoal/manual/` (cada um com o seu PDF).

## O ecossistema numa página

```
                       Internet                                     Rede interna da ESG
  ┌────────────────────────────────────────────┐   ┌─────────────────────────────────────────────────────┐
  │ Servidor online (esg.imnoove.com no teste)  │   │ Sistema de Gestão de Pessoal  (api-pessoal + web)    │
  │  • Site público (React)                     │   │  efectivos, carreiras, ponto, férias, secretária     │
  │  • Portal Académico (estudantes, docentes)  │◄──┤  digital, despachos do Comandante. PostgreSQL próprio │
  │  • Biblioteca no site (catálogo, visitas)   │   │  envia pessoas/cargos (HMAC) ──────────────┐         │
  │  • API (SISTEMA=online) + PostgreSQL        │   │                                            ▼         │
  └───────────────▲────────────────────────────┘   │ Sistema de Gestão Escolar  (api SISTEMA=escolar)     │
                  │ replicação assinada (HMAC)      │ Sistema de Gestão do Site  (api SISTEMA=site)        │
                  └─────────────────────────────────┤ Sistema de Biblioteca      (api SISTEMA=biblioteca)  │
                                                    │ Sistema de Cibersegurança  (api SISTEMA=ciberseguranca)│
                                                    └─────────────────────────────────────────────────────┘
```

- **Seis sistemas separados**, cada um com a sua base de dados: Gestão de Pessoal, Gestão Escolar, Gestão do Site,
  Biblioteca, Cibersegurança (só observa) e o servidor online (site + portal). Decisão do cliente: falha ou
  intrusão num não compromete os outros.
- **Dois códigos de servidor**: `api/` (todos menos o Pessoal; o papel de cada instalação escolhe-se com
  `SISTEMA`) e `api-pessoal/`. Um só código de cliente (`src/`) com quatro aplicações.
- **Interligação**: o Pessoal envia pessoas e cargos à Gestão Escolar (`/api/integracao`); os sistemas internos e o
  online trocam as tabelas de que cada um é dono (`/api/replicacao`), com nova tentativa quando uma linha-mãe chega
  depois.
- **O Comandante decide**: publicações do site, contas e papéis do painel, homologação das notas e dos cursos,
  distribuição do serviço docente, obras da biblioteca no portal, visitas à biblioteca e despachos do Pessoal.
  Estas permissões (`SO_DO_COMANDANTE`) nem o Administrador as tem.

## Números (29/11/2026)

| | Gestão (`api/`) | Pessoal (`api-pessoal/`) |
|---|---|---|
| Rotas HTTP | 503 | 194 |
| Modelos de dados (Prisma) | 107 | 37 |
| Migrações | 79 | 39 |
| Testes automáticos | 530 (API) + testes do cliente (Vitest) | 172 |

## Entrega e manutenção

1. **Código**: repositório git (ramo `main`). Antes de cada versão: `npx eslint .`, `npx vitest run`,
   `npm run build`, `cd api && npm test`, `cd api-pessoal && npm test` — todos têm de passar.
2. **Segredos**: nenhuma chave está no repositório nem no histórico (verificado a 29/11/2026). Ficam em ficheiros
   `.env` nos servidores (permissões `600`) e numa cópia em cofre fora dos servidores — ver
   [INSTALACAO.md §3](../INSTALACAO.md). Em produção a API recusa arrancar sem `JWT_SECRET` (32+ caracteres) e
   `DADOS_CHAVE`.
3. **Dados reais** (listas de efectivos, pautas, fotografias) nunca vão para o git; os conversores estão em
   `instalador/conversores/` e os resultados no pendrive de instalação.
4. **Esta documentação**: os ficheiros `API-*.md` geram-se com `node scripts/documentar-api.mjs` sempre que as rotas
   mudarem; os restantes actualizam-se à mão.
