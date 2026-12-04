import { criarConfig } from './infraestrutura/config.js'
import { criarContentor } from './contentor.js'
import { criarApp } from './interfaces/http/app.js'
import { prepararSistema } from './aplicacao/arranque.js'
import { soIdentificacao } from './infraestrutura/bd/soIdentificacao.js'
import { semear } from '../scripts/semear.js'
import { cifrarExistentes } from './infraestrutura/bd/cifraDados.js'

const config = criarConfig()
if (config.segredoDesenvolvimento) console.warn('[aviso] JWT_SECRET não definido — a usar um segredo de desenvolvimento.')
if (config.producao && !config.urlPublico) console.warn('[aviso] PUBLIC_URL não definido — os endereços das imagens usam o cabeçalho Host do pedido.')

const contentor = criarContentor(config)
// dados pessoais de antes da encriptação: cifram-se no arranque (só o que ainda está em texto)
const cifrados = await cifrarExistentes(contentor.prismaBase, contentor.cifraDados)
if (cifrados) console.log(`Dados pessoais cifrados em ${cifrados} registo(s).`)
// só o Sistema de Pessoal guarda os dados pessoais: as contas ficam só com a identificação
const limpas = await soIdentificacao(contentor.prisma)
if (limpas) console.log(`Dados pessoais retirados de ${limpas} conta(s) (ficam só no Sistema de Pessoal).`)

// 1.º arranque: carrega os conteúdos atuais do site para a base de dados
// (em todos os sistemas: o site público não fica em branco e a Gestão Escolar tem logo os cursos; quando a Gestão
// do Site enviar os seus, actualizam estes — a chave é o nome, não um número)
if ((await contentor.repositorios.conteudos.contarTodos()) === 0) await semear(contentor)

const { administradorCriado: admin } = await prepararSistema(contentor)
if (admin) {
  console.log(`\nAdministrador inicial criado: ${admin.email}`)
  if (admin.gerada) console.log(`Palavra-passe gerada (mostrada só agora): ${admin.senha}\nTerá de a mudar ao entrar.\n`)
}

// análises de originalidade que ficaram a meio
await contentor.servicos.integridade.retomar()
// traduções automáticas que faltem (conteúdos publicados antes de haver tradutor)
contentor.servicos.traducoes.completar().catch((e) => console.error(JSON.stringify({ nivel: 'erro', mensagem: 'Traduções', erro: e.message })))

// os anos lectivos anteriores ao actual ficam fechados (só consulta e impressão); nos sistemas internos
if (!['online', 'site'].includes(config.sistema)) {
  contentor.servicos.administracaoEscolar?.anosLetivos?.fecharAnteriores().then((f) => { if (f.length) console.log(`Anos lectivos fechados (anteriores ao actual): ${f.join(', ')}.`) }).catch((e) => console.error(JSON.stringify({ nivel: 'erro', mensagem: 'Fechar os anos anteriores', erro: e.message })))
}

// Centro de segurança: grava os eventos, carrega os bloqueios e envia os alertas
contentor.servicos.seguranca.iniciar()

// sistemas separados: os gatilhos da fila e as trocas com o servidor online (nos internos)
if (contentor.replicacao) {
  await contentor.replicacao.preparar()
  contentor.replicacao.iniciar()
  console.log(`Sistema ${config.sistema}: replicação ${config.sistema === 'online' ? `à espera de ${config.replicacao.pares.join(', ')}` : `com ${config.replicacao.url || '(sem REPLICACAO_URL)'}`}.`)
}

// o Sistema de Cibersegurança vigia todos os sistemas de minuto a minuto (a disponibilidade e as mudanças de estado)
if (config.sistema === 'ciberseguranca') {
  contentor.servicos.monitorizacao.iniciarVigilancia(60)
  console.log('Sistema de Cibersegurança: a vigiar os sistemas de minuto a minuto.')
}

// o Sistema do Comandante: de 5 em 5 minutos vê se há assuntos novos por decidir e avisa o Comandante no telemóvel
if (config.sistema === 'comandante') {
  const vigiar = () => contentor.servicos.comandante.vigiar().catch((e) => console.error(JSON.stringify({ nivel: 'erro', mensagem: 'Vigiar os assuntos por decidir', erro: e.message })))
  vigiar()
  setInterval(vigiar, 5 * 60_000).unref()
}

const app = criarApp(contentor)
const servidor = app.listen(config.porta, config.anfitriao || undefined, () => {
  console.log(`API ESGFAA a correr em http://${config.anfitriao || 'localhost'}:${config.porta}`)
})
servidor.headersTimeout = 30_000
servidor.requestTimeout = 10 * 60_000 // envios de vídeos grandes

// lembretes de prazo (24 h antes) de 15 em 15 minutos; limpeza das notificações antigas uma vez por dia
const comunicacao = contentor.servicos.comunicacao
const tarefa = (nome, f) => () => f().catch((e) => console.error(JSON.stringify({ nivel: 'erro', mensagem: `Tarefa ${nome} falhou`, erro: e.message })))
const lembretes = setInterval(tarefa('lembretes', () => comunicacao.lembrarPrazos()), 15 * 60_000)
const limpeza = setInterval(tarefa('limpeza', () => contentor.repositorios.comunicacao.limparAntigas(new Date(Date.now() - 90 * 86_400_000))), 24 * 3_600_000)
// prazos de conservação dos dados pessoais (Lei n.º 22/11): uma vez por dia, e logo no arranque
// biblioteca: lembrete 2 dias antes do prazo e aviso dos atrasos, uma vez por dia
const biblioteca = setInterval(tarefa('biblioteca', () => contentor.servicos.biblioteca.circulacao.lembrarDevolucoes()), 24 * 3_600_000)
biblioteca.unref()
const conservacao = setInterval(tarefa('conservacao', () => contentor.servicos.privacidade.aplicarConservacao()), 24 * 3_600_000)
tarefa('conservacao', () => contentor.servicos.privacidade.aplicarConservacao())()
conservacao.unref()
lembretes.unref()
limpeza.unref()
// a conta do Comandante vinda do Pessoal (entra com o NIP) nos sistemas que não a recebem por envio: no arranque e de 10 em 10 minutos
if (['site', 'biblioteca', 'ciberseguranca'].includes(config.sistema)) {
  const comandante = tarefa('comandante', () => contentor.servicos.utilizadores.garantirComandante())
  setTimeout(comandante, 20_000).unref()
  setInterval(comandante, 10 * 60_000).unref()
}
if (!contentor.correio.real) console.warn('[aviso] SMTP_URL não definido — as notificações ficam só no portal (sem e-mail).')

// desligar com cuidado: termina os pedidos em curso e fecha a base de dados
let aDesligar = false
function desligar(sinal) {
  if (aDesligar) return
  aDesligar = true
  console.log(`\n${sinal} recebido — a desligar…`)
  servidor.close(async () => {
    await comunicacao.esvaziar()
    await contentor.servicos.integridade.esvaziar()
    await contentor.servicos.traducoes.esvaziar()
    await contentor.fechar()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGTERM', () => desligar('SIGTERM'))
process.on('SIGINT', () => desligar('SIGINT'))
