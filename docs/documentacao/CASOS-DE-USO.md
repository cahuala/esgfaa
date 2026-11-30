# Casos de uso

Formato de cada caso: **actor principal** · pré-condições · fluxo principal · regras e alternativas · resultado.
Os nomes dos ecrãs são os do menu; as rotas estão em [API-GESTAO.md](API-GESTAO.md) e [API-PESSOAL.md](API-PESSOAL.md).

## 1. Actores

| Actor | Sistema | Papel / permissões principais |
|---|---|---|
| Visitante | Site | sem conta |
| Estudante (auditor, discente) | Portal | conta do portal, matriculado numa turma |
| Docente (regente, assistente) | Portal | conta do portal, aprovado na cadeira |
| Repartição de Administração Escolar (RAE) | Gestão Escolar | `academico.ver`, `academico.gerir`, `academico.notas` |
| Director de Ensino / Gabinete | Gestão Escolar | `academico.conselho` (e ver todo o Ensino) |
| Director de Curso, Área Científica | Gestão Escolar | ver o Ensino |
| **Comandante da ESG** | todos | tudo, e só ele: `publicacoes.aprovar`, `utilizadores.aprovar`, `academico.homologar`; despachos no Pessoal |
| Repartição de Pessoal e Quadros | Pessoal | fichas, carreiras, ausências, documentos, registo de estudantes e docentes |
| Chefe de área | Pessoal | o plano de férias e o expediente da área |
| Editor-chefe, Redactor, Moderador | Gestão do Site | conteúdos (`noticias.*`, `paginas.*`…), comentários |
| Bibliotecário | Biblioteca | `biblioteca.ver`, `biblioteca.gerir` |
| Responsável de Cibersegurança | Cibersegurança | `seguranca.ver` (observa todos os sistemas) |
| Administrador | cada sistema | tudo menos o que é só do Comandante |
| Relógio de ponto | Pessoal | aparelho registado (protocolo iclock) |
| Sistemas (integração, replicação) | entre servidores | pedidos assinados com HMAC |

Papéis e permissões editam-se em **Papéis e permissões** (painel) e **O que cada conta pode fazer** (Pessoal).

---

## 2. Comuns a todos os sistemas

### UC-C1 Entrar
**Actor**: qualquer utilizador com conta. **Fluxo**: abre o ecrã de entrada → e-mail e palavra-passe → «Não sou um
robô» → (se o papel o exigir) código da verificação em dois passos → entra. **Regras**: 5 falhas bloqueiam 15 min;
a mensagem de erro não diz se o e-mail existe; na primeira entrada, ou com senha dada por outra pessoa, obriga a
mudá-la; o painel só abre a partir da rede interna. **Resultado**: sessão em cookie HttpOnly.

### UC-C2 Verificação em dois passos (retirada)
**Retirada em todos os sistemas** por decisão da Escola (30/11/2026): entra-se só com a palavra-passe, também quem a
tinha ligado, e a opção não aparece na conta. A função fica no código, desligada: volta só com `DOIS_FATORES=sim` na
configuração de um sistema (ler o QR com uma aplicação de autenticação → confirmar um código → guardar os códigos de
recuperação).

### UC-C3 Fazer, descarregar e restaurar cópias de segurança
**Actor**: Administrador. **Fluxo**: Cópias de segurança → «Fazer agora» / descarregar / carregar uma cópia de outro
computador → restaurar (com confirmação). **Regras**: cópias cifradas; as automáticas correm todos os dias e ficam em
`C:\ESG-Copias-de-Seguranca\<sistema>`; restaurar substitui os dados actuais.

### UC-C4 Pedir acesso ou correcção dos dados pessoais
**Actor**: qualquer titular. Pede no perfil; o responsável responde em «Pedidos sobre dados pessoais» (Lei n.º 22/11).

### UC-C5 Procurar em todo o sistema
**Actor**: qualquer utilizador do painel. Escreve na caixa do cabeçalho (ou carrega em «/») um nome, NIP, número,
turma, sigla do curso, cadeira, título de uma obra, notícia ou o nome de um ecrã → resultados agrupados por área → um
clique (ou Enter) abre. **Regras**: só aparecem as áreas que a conta pode ver; sem acentos; perdoa uma letra errada.

### UC-C6 Trabalhar sem ligação ao servidor
**Actor**: utilizador do painel ou do Pessoal. **Fluxo**: a rede ou o servidor falham → aviso «Sem ligação ao
servidor» → a pessoa continua a ver o que já tinha aberto e a gravar (fichas, presenças, empréstimos, notas…) → as
gravações ficam em fila → o servidor volta → a fila envia-se sozinha pela ordem em que se fez. **Regras**: entrar,
palavras-passe, cópias e ficheiros precisam de ligação; uma gravação recusada pelo servidor fica com o motivo para
descartar; nada se grava duas vezes.

---

### UC-C7 Criar um utilizador a partir do efectivo (todos os sistemas)
**Actor**: o administrador de cada sistema (Gestão Escolar, Gestão do Site, Biblioteca, Cibersegurança).
**Fluxo**: Utilizadores › Novo utilizador → procura a pessoa pelo nome ou NIP (a lista vem do Sistema de Pessoal: só
o nome, o posto, o NIP, a unidade e o cargo) → escolhe o papel → «Criar a conta». **Regras**: como no Pessoal, o
militar entra com o NIP e a palavra-passe inicial é o NIP; o civil entra com o BI (que não sai do Pessoal) e recebe
uma palavra-passe gerada; muda-se na primeira entrada. Uma pessoa só tem uma conta por sistema. «Criar à mão» só para
quem não tem ficha no Pessoal.

## 3. Site e Sistema de Gestão do Site

### UC-S1 Publicar uma notícia, artigo, evento ou página
**Actores**: Redactor (escreve), Editor-chefe (revê), **Comandante** (aprova). **Fluxo**: o Redactor cria em rascunho
→ pede a publicação → o pedido aparece em **Por aprovar** → o Comandante aprova (fica público) ou recusa com o motivo
(volta ao autor). **Regras**: só com `publicacoes.aprovar` um conteúdo chega ao público; o HTML é filtrado.
**Resultado**: o conteúdo replica para o servidor online e aparece no site, nas quatro línguas (com tradução).

### UC-S2 Comentar e gostar
**Actor**: Visitante. Comenta (prova anti-robô) → a equipa de comunicação revê → o Comandante aprova → o comentário
aparece logo a quem está a ler (tempo real). Gostos e visualizações contam-se sem conta.

### UC-S3 Enviar uma mensagem de contacto / candidatura
**Actor**: Visitante. Formulário com prova anti-robô → chega a «Mensagens do site» (Site) ou às candidaturas
(Gestão Escolar), que mudam o estado e respondem.

### UC-S4 Traduzir conteúdos
**Actor**: equipa do site. «Traduções dos dados»: tradução automática local (LibreTranslate) e revisão humana.

---

## 4. Sistema de Gestão de Pessoal

### UC-P1 Registar um efectivo (ficha)
**Actor**: Repartição de Pessoal e Quadros. **Fluxo**: Nova ficha → dados pessoais, militares/civis, colocação,
fotografia → gravar. **Alternativas**: importar de Excel; fotografias em lote (o nome do ficheiro é o NIP); verificação
do BI (se contratada). **Regras**: dados sensíveis cifrados; tudo na auditoria. **Resultado**: a ficha aparece nos
mapas, listas e na orgânica.

### UC-P1C Estatísticas das alterações das fichas
**Actor**: quem tem a Auditoria (supervisão, Chefe da Repartição). **Fluxo**: Administração › Estatísticas das fichas →
período (por omissão os últimos 12 meses) → números: fichas criadas e alteradas, por mês (gráfico), por utilizador,
os dados que mais mudam, por tipo de ficha (militares, civis, agregados…), por unidade, as fichas mais alteradas e
os movimentos da carreira → PDF ou Excel. **Regras**: só contagens e nomes, nenhum dado pessoal das fichas.

### UC-P2 Registar estudantes e docentes e criar a conta do portal
**Actor**: Repartição de Pessoal e Quadros. **Fluxo**: regista a pessoa (também de fora da ESG: polícia, estrangeiro,
civil) e o ano lectivo → o sistema envia-a à Gestão Escolar (integração assinada) → imprime a **ficha de acesso**
(palavra-passe inicial, mostrada uma única vez). **Regras**: a **matrícula não é automática** (UC-E2).

### UC-P2A Estudante que já fez um curso e entra noutro
**Actor**: Repartição de Pessoal e Quadros. **Fluxo**: Estudantes → Registar estudante → ao escrever o BI, o NIP ou o
n.º de agente (ou ao gravar), se a pessoa já tem ficha abre-se a janela **«Já está registado no Pessoal»**, com a
fotografia e os cursos que já fez → escreve o ano lectivo e o curso novo → «Juntar ao ano lectivo». **Regras**: não
se faz segunda ficha; quem já não estava na Escola volta como estudante; quem serve cá fica também estudante.
**Resultado**: a Gestão Escolar recebe-o e mostra-o em Matrículas › «Por matricular» (UC-E2).

### UC-P1B Militar agregado (à espera da nomeação)
**Actor**: Repartição de Pessoal e Quadros. **Fluxo**: Nova ficha → «Função principal na Escola» = **Agregado (aguarda
nomeação)** → a ficha completa, como a de qualquer militar. Quando chega a nomeação: na ficha, «Chegou a nomeação:
passar a efectivo» → data e documento (ordem ou despacho). **Regras**: só militares; enquanto agregado aparece em
**todas as listas, no fim dos militares, sob o título «Agregados»** (pela hierarquia só entre eles; também nos PDF e
Excel), fica no seu cargo (ou na unidade, se o cargo não estiver na orgânica) com a observação «aguarda nomeação», **sem ocupar o lugar do quadro** (não conta nos cargos ocupados nem alarga as vagas), tem declarações e os outros documentos individuais (iguais aos de qualquer militar, sem a palavra «agregado») e é leitor da Biblioteca, mas **não conta nos mapas estatísticos** nem
nos totais do Painel (tem o seu cartão e o menu «Agregados»). **Resultado**: a nomeação (para o cargo em que já estava) fica na história da ficha e o militar passa a contar no efectivo.

### UC-P1A Trocar as fotografias de duas pessoas (militares ou civis)
**Actor**: Repartição de Pessoal e Quadros (quem altera fichas). **Fluxo**: Trocar fotografias → procura uma pessoa
(militar ou civil) em cada coluna → «Trocar» mostra como fica → «Guardar». **Regras**: fica na auditoria; a fotografia nova segue para
o Portal Académico de quem lá está.

### UC-P3 Proposta de promoção, nomeação ou reforma
**Actores**: Repartição (prepara), **Comandante** (despacha). **Fluxo**: Em condições de promoção → Nova proposta → a
proposta vai à **Secretária digital** do Comandante → despacho (deferido/indeferido, com o texto) → a Escola envia ao
escalão superior → a resposta regista-se como **extracto** de ordem → a carreira da pessoa actualiza-se.

### UC-P4 Licenças, faltas e plano de férias
**Actores**: chefe de área, Repartição. O chefe faz o plano de férias da área; cada pessoa vê o seu; as guias de férias
emitem-se prontas a imprimir; licenças e faltas registam-se e entram na efectividade mensal.

### UC-P5 Livro de ponto do pessoal civil
**Actores**: Relógio de ponto, Repartição. Os relógios biométricos enviam as marcações (`/iclock`, só aparelhos
registados) → o livro do dia e do mês mostra entradas, saídas e atrasos → marcações manuais com motivo → controlo de
faltas mensal.

### UC-P6 Emitir declarações e documentos
**Actor**: Repartição. Declarações numeradas, guias e fichas a partir da ficha; assinadas por quem ocupa o cargo
(«Assinaturas dos documentos»); exportações para Excel/PDF ficam registadas.

### UC-P6A Saída de um efectivo com «nada consta»
**Actor**: Repartição de Pessoal e Quadros. Ao marcar na ficha que a pessoa saiu da Escola, o sistema mostra os
livros da biblioteca que ainda tem (pergunta à Biblioteca). A Biblioteca recebe a saída e bloqueia novos empréstimos.

### UC-P6B Numeração das declarações e salário dos docentes
**Actor**: Repartição de Pessoal e Quadros. Ao tirar declarações escolhe-se o número: **automático** ou **em branco**
(para escrever à mão). Da primeira vez no ano, o sistema pergunta em que número começam (ex.: 402); depois segue
sozinho e o número sai impresso («Nº402/26»); nunca se pode voltar a um número já usado. Se a pessoa for
**docente**, o salário que vai na declaração é o registado para o seu posto e categoria de docente (oficiais) ou
categoria (civis); da primeira vez pergunta-se e fica guardado para todos os iguais. «Salário dos docentes» mostra a
grelha e o que falta preencher.

### UC-P7 Expediente e mensagens entre áreas
**Actor**: qualquer conta. Envia documentos a outra área (com anexos), recebe, encaminha; mensagens internas;
contadores no cabeçalho.

### UC-P7A Reunião do Comandante com os chefes das repartições
**Actores**: Comandante (convoca), chefes (convocados). **Fluxo**: Reuniões → «Marcar reunião» (assunto, dia e hora,
duração, local, ordem de trabalhos; «Todos os chefes» marca os chefes pela orgânica) → os convocados vêem a
convocatória e o contador no menu → respondem (presente, ausente com motivo, representado por quem) → juntam
documentos para apreciação (PDF, Word, Excel, imagens), que todos lêem antes → depois da reunião, quem convocou regista
a acta e a decisão sobre cada documento (ou cancela, com motivo). **Regras**: só os convocados e quem convocou vêem a
reunião; mudar o dia volta a pedir as respostas; a convocatória imprime-se; quando chega uma convocatória nova, o
computador do convocado toca e mostra um aviso do sistema.

### UC-P8 Dar e retirar permissões
**Actor**: **Comandante**. «O que cada conta pode fazer»: escolhe as áreas (ver/alterar) de cada conta; vale logo.

---

## 5. Sistema de Gestão Escolar

### UC-E1 Preparar o ano lectivo
**Actor**: RAE. Anos lectivos e semestres → cursos e planos de curso (blocos, coeficientes, unidades curriculares,
horas e créditos) → turmas → cadeiras da turma (copiadas do plano ou de outra turma, com os materiais) → calendário
académico e horários.

### UC-E2 Matricular estudantes
**Actor**: RAE. **Pré-condição**: a pessoa veio do Pessoal (UC-P2). **Fluxo**: Matrículas → o sistema **sugere** a
turma pelo curso do ano lectivo → a RAE confirma ou corrige → matricula. **Alternativa**: importar a lista da turma de
Excel/CSV com pré-visualização. **Resultado**: o estudante vê a turma e as cadeiras no portal.

### UC-E3 Distribuir o serviço docente
**Actores**: Ensino (propõe), **Comandante** (decide). **Fluxo**: Docentes nas cadeiras → propõe o regente e os
assistentes de cada cadeira (ficam propostos, sem acesso) → imprime e envia a lista → em **Por aprovar** o Comandante
aprova (os docentes passam a ter a cadeira; na primeira vez recebem a conta do portal por e-mail), manda refazer (com
recomendações) ou rejeita (lista nova).

### UC-E4 Lançar e publicar notas
**Actores**: Docente (lança), Director de Ensino ou Comandante (aprova a publicação). **Fluxo**: o docente lança as
notas da prova (à mão ou calculadas das actividades) → pede a publicação → **Por aprovar** → aprovada: os estudantes
vêem-nas e são avisados; recusada: o docente vê o motivo. **Alternativa**: a RAE lança em «Lançar notas».

### UC-E5 Alterar uma nota já publicada
**Actores**: RAE ou docente (pede), **Comandante** (decide). Pedido com a nota nova e o fundamento → «Alterações de
notas» → o Comandante autoriza (a nota é escrita na pauta e o pedido fica usado) ou recusa (com fundamento obrigatório).

### UC-E6 Conselho de Curso e homologação
**Actores**: Director de Ensino, **Comandante**. **Fluxo**: o Director de Ensino faz o juízo ampliativo de cada
auditor/discente e propõe as classificações (fecha as notas da turma) → regista o Conselho de Curso (acta e data) → o
Comandante **homologa**, atribui o DISTINTO ao melhor e, se o plano o prever, o ajuste da média final. **Regras**:
reabrir volta ao início e fica no registo. **Resultado**: **pauta final** (igual à assinada, com fórmulas no Excel) e
certificados com a nota homologada.

### UC-E7 Diplomas e certificados de conclusão
**Actores**: RAE (envia), **Comandante** (aprova por turma). Só depois da aprovação ficam disponíveis para imprimir.

### UC-E7A «Nada consta» antes dos diplomas
**Actor**: RAE. Nos diplomas da turma, cada estudante com livros da biblioteca por devolver aparece assinalado.

### UC-E8 Emitir documentos académicos
**Actor**: RAE. Pedidos do portal (UC-A9) ou ao balcão → declaração, certificado, relação nominal, horário, pauta →
imprimir e exportar para Excel com o emblema; assinados por quem está nos cargos (vem do Pessoal).

### UC-E9 Acompanhar indicadores
**Actores**: RAE, Direcção de Ensino, Comandante. Estudantes em risco (presenças < 75%, negativas, sem entrar há 14
dias), pautas em atraso, cadeiras sem docente, aprovação e médias por turma; cartões e gráficos clicáveis no painel.

### UC-E10 Inquéritos pedagógicos e de satisfação
**Actores**: RAE (lança), Comandante (aprova os do portal), Estudante (responde). Anónimos; o docente só vê os
resultados agregados, depois do fecho e com pelo menos 3 respostas.

### UC-E11 Verificar a originalidade de um trabalho
**Actores**: Docente (portal), equipa de Integridade (painel). Submete o documento → comparação com os trabalhos da
Escola e, se contratado, com fontes na web e científicas → relatório de semelhanças.

---

## 6. Portal Académico

### UC-A1 Seguir uma aula na sala de aula
**Actor**: Estudante. A minha turma → «Entrar na sala de aula» → à direita os capítulos e o progresso → abre um item
(PDF, vídeo, página, pasta, ligação, trabalho, questionário) → «anterior / seguinte» → o progresso fica marcado.
**Alternativa**: «Mensagem ao professor» sobre o conteúdo aberto.

### UC-A2 Marcar presença com o código QR
**Actores**: Docente, Estudante. O docente abre a aula de hoje e mostra o QR → o estudante, em «Marcar presença», lê-o
com a câmara → fica presente. **Alternativa**: o docente marca à mão presentes e faltas (sem QR). **Regras**: o código
tem validade curta e só serve à turma da aula.

### UC-A3 Organizar a cadeira e carregar materiais
**Actor**: Docente. Modo de edição → capítulos (criar, ordenar, esconder) → «Carregar material neste capítulo»
(ficheiros em lote, vídeos, ligações, páginas, pastas) → restrições (data de abertura, condições).

### UC-A4 Trabalhos
**Actores**: Docente, Estudante. O docente cria o trabalho (prazo, grelha, anónimo, em grupo) → o estudante entrega
(ficheiros e/ou texto) → o docente corrige no PDF dentro do navegador → publica as notas → o estudante vê a nota, o
comentário e o PDF corrigido.

### UC-A5 Questionários e provas
**Actores**: Docente, Estudante. Banco de perguntas (9 tipos) → questionário (palavra-passe, só para a frente, tempo,
tentativas, exceções por estudante) → o estudante responde → correcção automática (e manual nas dissertações) →
estatísticas por pergunta.

### UC-A6 Fórum, mensagens e avisos
**Actores**: Docente, Estudante. Tópicos de discussão e de perguntas e respostas; mensagens privadas; avisos da
cadeira e da Administração Escolar; notificações no telemóvel.

### UC-A6A Conversa entre docente e estudante (segurança)
É instantânea: quem recebe é avisado logo (página aberta, telemóvel, e-mail). Só se conversa com quem partilha uma
cadeira; o texto fica cifrado na base de dados; o aviso diz só quem escreveu (o conteúdo nunca sai do portal);
limite de mensagens por minuto e de tamanho; ligações de phishing recusadas.

### UC-A7 Consultar notas e percurso
**Actor**: Estudante. Notas (matriz disciplinas × provas, nota final, situação), percurso académico em linha do tempo,
emblemas, certificado de conclusão da cadeira (verificável em `/portal/#/verificar`).

### UC-A8 Usar a biblioteca no portal
**Actor**: Estudante, Docente. Catálogo (só as obras aprovadas) → reservar → ver «Os meus livros» e prazos → ler o
digital das obras aprovadas → sugerir uma compra (vai ao bibliotecário; a resposta volta ao portal).

### UC-A9 Pedir um documento
**Actor**: Estudante. Pedidos de documentos → tipo e motivo → a RAE emite (UC-E8) → o estado e o aviso voltam ao portal.

### UC-A10 Ferramentas externas e conteúdos interactivos
**Actores**: Docente, Estudante. Ferramenta LTI 1.3 registada pela RAE → atividade na cadeira → o estudante entra já
identificado; pacotes SCORM e H5P com o estado e a nota guardados.

---

## 7. Sistema de Biblioteca e biblioteca no site

### UC-B1 Catalogar uma obra
**Actor**: Bibliotecário. Catálogo → nova obra (ou pelo ISBN, ou importar de Excel) → classificação CDU, cota,
exemplares e localização (estante e prateleira) → capa e digital (opcional) → etiquetas e códigos para imprimir.
**Resultado**: a obra fica **só na biblioteca**.

### UC-B2 Pôr uma obra no portal e no site
**Actores**: Bibliotecário (pede), **Comandante** (decide). Pedir publicação → **Por aprovar** → aprova (aparece no
portal e no site) ou recusa (o motivo aparece na ficha) → retirar do portal a qualquer momento.

### UC-B2A Pessoal da Escola como leitores (automático)
**Actor**: Sistema de Pessoal. O efectivo chega sozinho à Biblioteca, com cartão de leitor, só com a identificação.
O bibliotecário abre a «Ficha» do leitor: os dados pessoais vêm ao vivo do Pessoal; não se editam na Biblioteca.

### UC-B3 Emprestar, devolver, renovar e reservar
**Actor**: Bibliotecário. Procurar o leitor (estudante, docente, efectivo, leitor externo) → exemplar → empréstimo com
o prazo das regras do tipo de leitor → devolução → renovação (só antes de o prazo acabar) → reservas por ordem.
**Regras**: sem multas; quem tem atrasos fica bloqueado para novos empréstimos até devolver; lembretes automáticos
antes e depois do prazo (diários).

### UC-B4 Salas de leitura
**Actor**: Bibliotecário. Registar a entrada e a saída de quem lê na biblioteca (estudante, visitante) → lotação de
cada sala em tempo real → consultas presenciais de obras → lugares livres mostrados no portal e no site.

### UC-B5 Horário e planta
**Actor**: Bibliotecário. Horário da semana e dias especiais (o site e o portal mostram «aberta/fechada agora»);
planta com as estantes e prateleiras (onde está cada obra).

### UC-B6 Marcar e decidir uma visita à biblioteca
**Actores**: Visitante, Bibliotecário, **Comandante**. **Fluxo**:
1. O visitante, no site, escolhe as obras que quer consultar, o dia (calendário com os lugares) e a hora, preenche os
   dados e a prova anti-robô → recebe um **código** (pedido *pendente*).
2. O bibliotecário, em «Visitas marcadas», **verifica se tem as obras** (disponibilidade de cada uma) e **encaminha
   ao Comandante** com o parecer (*encaminhado*).
3. O Comandante, em **Por aprovar**, **defere** (*confirmado*) ou **indefere** (*recusado*, com o motivo).
4. O visitante vê a resposta em «O meu pedido» pelo código; pode cancelar.
5. No dia, o bibliotecário marca «chegou» (só nas deferidas) ou «faltou».

### UC-B7 Leitores externos, sugestões, inventário e relatórios
**Actor**: Bibliotecário. Leitores sem conta do portal (cartão para imprimir); sugestões de compra (do portal ou ao
balcão) com resposta; inventário por estante com os exemplares em falta; relatórios de empréstimos, leitores, salas e
obras mais procuradas.

---

## 8. Sistema de Cibersegurança

### UC-X1 Vigiar os sistemas
**Actor**: Responsável de Cibersegurança. Centro de segurança e Monitorização: estado de cada sistema, entradas
falhadas e bloqueios, eventos de segurança, comunicação e actualizações entre sistemas (replicação), cópias de
segurança. **Regras**: só observa; não altera dados dos outros sistemas.

---

## 9. Entre sistemas (automáticos)

| Caso | Disparo | O que acontece |
|---|---|---|
| UC-I1 Integração Pessoal → Gestão Escolar | gravação no Pessoal | pessoas (docentes, estudantes), fotografias, anos lectivos e cargos enviados com HMAC; a Gestão Escolar actualiza contas e sugere matrículas |
| UC-I2 Replicação | a cada `REPLICACAO_INTERVALO_S` | cada sistema envia as tabelas de que é dono e recebe as dos outros; linhas órfãs ficam para a troca seguinte |
| UC-I3 Lembretes | tarefas periódicas | prazos do portal (15 min), devoluções da biblioteca (diário), limpeza conforme os prazos de conservação (diário) |
| UC-I4 Cópias automáticas | diário, `COPIAS_HORA` | base e ficheiros cifrados na pasta visível; mantém as últimas 30 |
