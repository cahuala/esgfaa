import crypto from 'node:crypto'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

export const RAIZ_API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SEGREDO_DESENVOLVIMENTO = 'desenvolvimento-apenas-nao-usar-em-producao'
// PostgreSQL do docker-compose.yml (só para desenvolvimento)
export const URL_DESENVOLVIMENTO = 'postgresql://esgfaa:esgfaa_dev@localhost:5434/esgfaa'

const lista = (padrao) => z.string().default(padrao).transform((s) => s.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean))
const inteiro = (padrao, min, max) => z.coerce.number().int().min(min).max(max).default(padrao)

const ESQUEMA = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // «Não sou um robô» na entrada (vazio = ligado, menos nos testes automáticos; 0 = desligado)
  VERIFICAR_ROBO: z.enum(['', '0', '1']).default(''),
  PORT: inteiro(3001, 1, 65535),
  // endereço onde a API escuta (127.0.0.1: só nesta máquina, com o Caddy à frente; vazio: todos)
  // (o que não for um IP — p. ex. o nome da máquina que alguns terminais põem em HOST — ignora-se)
  HOST: z.string().default(''),
  DATA_DIR: z.string().default('dados'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'DATABASE_URL deve ser postgresql://…').optional(),
  // e-mails das contas do portal académico (vazio = qualquer domínio)
  // um ou vários, separados por vírgulas (ex.: portal.esg.emfaa.gov.ao,esg.emfaa.gov.ao)
  EMAIL_DOMINIO_ESCOLA: z.string().regex(/^$|^[a-z0-9.-]+\.[a-z]{2,}(\s*,\s*[a-z0-9.-]+\.[a-z]{2,})*$/i, 'EMAIL_DOMINIO_ESCOLA deve ser um domínio ou vários separados por vírgulas (ex.: portal.esg.emfaa.gov.ao)').default('esgfaa.gov.ao'),
  FUSO_HORARIO: z.string().regex(/^[A-Za-z_]+\/[A-Za-z_]+$|^UTC$/).default('Africa/Luanda'),
  PUBLIC_URL: z.union([z.literal(''), z.url()]).default(''),
  // endereço do painel de gestão (https://DOMINIO/ADMIN_PATH/): o Pessoal mostra-o ao Comandante, com o que o espera
  PAINEL_URL: z.union([z.literal(''), z.url()]).default(''),
  CORS_ORIGINS: lista('http://localhost:5173,http://localhost:4173,https://cahuala.github.io'),
  JWT_SECRET: z.string().default(''),
  // chave da encriptação dos dados pessoais na base de dados (32 bytes: 64 hex ou base64); NUNCA a perca
  DADOS_CHAVE: z.string().default(''),
  // papéis do painel que têm de usar a verificação em dois passos (em produção, por omissão, o administrador)
  DOIS_FATORES_PAPEIS: z.string().optional(),
  // nao = sem verificação em dois passos neste sistema (nem pedida na entrada, nem obrigatória). Retirada em todos
  // os sistemas (decisão da Escola, 30/11/2026): só volta com DOIS_FATORES=sim
  DOIS_FATORES: z.enum(['sim', 'nao']).default('nao'),
  // a API num domínio diferente do das páginas (ex.: páginas em esgfaa.gov.ao, API noutro alojamento)
  SESSAO_ENTRE_SITES: z.enum(['sim', 'nao']).default('nao'),
  SESSION_TTL: z.string().regex(/^\d+[smhd]$/, 'SESSION_TTL deve ser como 8h, 30m ou 1d').default('8h'),
  MAX_UPLOAD_MB: inteiro(80, 1, 1024),
  // ligações simultâneas à base de dados (suba com o número de pessoas ao mesmo tempo e o que o PostgreSQL aguentar)
  DB_POOL: inteiro(10, 2, 200),
  TRUST_PROXY: z.string().default(''),
  ADMIN_NAME: z.string().default('Administrador'),
  ADMIN_EMAIL: z.string().default('admin@esgfaa.gov.ao'),
  ADMIN_PASSWORD: z.string().default(''),
  LOG: z.enum(['json', 'nenhum']).optional(),
  SMTP_URL: z.union([z.literal(''), z.string().regex(/^smtps?:\/\//, 'SMTP_URL deve ser smtp://… ou smtps://…')]).default(''),
  EMAIL_REMETENTE: z.string().default('Portal Académico ESG <portal@esgfaa.gov.ao>'),
  // para onde vai o aviso de cada mensagem do formulário de contacto do site (vazio: só no painel)
  CONTACTOS_EMAIL: z.union([z.literal(''), z.email()]).default(''),
  // quem recebe o alerta quando o Centro de segurança deteta um ataque (precisa do SMTP_URL)
  SEGURANCA_EMAIL: z.union([z.literal(''), z.email()]).default(''),
  // servidor Jitsi das salas de videoconferência do portal (o ideal é um servidor da Escola; meet.jit.si limita as salas incorporadas)
  JITSI_URL: z.url().default('https://meet.jit.si'),
  PORTAL_URL: z.union([z.literal(''), z.url()]).default(''),
  // o Comandante aprova a distribuição dos docentes pelas cadeiras (e as contas dos docentes) e cada publicação
  // de notas; «nao» desliga (só os testes antigos, que não passam por ele)
  APROVACAO_COMANDANTE: z.enum(['sim', 'nao']).default('sim'),
  PAINEL_REDES: z.string().max(1000).default(''),
  // o prefixo do endereço quando este sistema está atrás de um caminho (ex.: /sistema-revista no servidor do site): o cookie
  // da sessão do painel fica nesse caminho (/sistema-revista/api/admin), senão o navegador não o envia
  API_PREFIXO: z.union([z.literal(''), z.string().regex(/^\/[a-z0-9-]{1,40}$/)]).default(''),
  // sistemas separados (cada um com a sua base de dados): completo = tudo num só (desenvolvimento, servidor de teste);
  // escolar = Gestão Escolar (interno); site = Gestão do Site (interno); biblioteca = Biblioteca (interna);
  // online = o site público e o Portal (internet)
  // revista = o Sistema da Revista (no servidor do site, com a sua base de dados; não troca dados com os outros)
  SISTEMA: z.enum(['completo', 'escolar', 'site', 'biblioteca', 'online', 'ciberseguranca', 'revista', 'comandante']).default('completo'),
  // chave partilhada entre os sistemas (a mesma nos três) e, nos internos, o endereço do servidor online
  REPLICACAO_CHAVE: z.union([z.literal(''), z.string().min(32, 'REPLICACAO_CHAVE deve ter pelo menos 32 caracteres.')]).default(''),
  REPLICACAO_URL: z.union([z.literal(''), z.url()]).default(''),
  // a volta periódica (o que se faz aqui troca logo, pelo aviso do PostgreSQL)
  REPLICACAO_INTERVALO_S: inteiro(3, 2, 3600),
  // no servidor online: os sistemas internos que trocam com ele
  REPLICACAO_PARES: z.string().default('escolar,site,biblioteca'),
  // chave partilhada com o Sistema de Gestão de Pessoal (rede interna), que envia os docentes e estudantes; vazio = desligado
  INTEGRACAO_CHAVE: z.union([z.literal(''), z.string().min(32, 'INTEGRACAO_CHAVE deve ter pelo menos 32 caracteres.')]).default(''),
  // o Sistema de Pessoal na rede interna: a Gestão Escolar e a Biblioteca consultam-lhe a ficha das pessoas (só ele guarda os dados pessoais)
  PESSOAL_API_URL: z.union([z.literal(''), z.url()]).default(''),
  // a Biblioteca na rede interna (sistemas separados): o «nada consta» dos estudantes antes dos diplomas
  BIBLIOTECA_API_URL: z.union([z.literal(''), z.url()]).default(''),
  // a passagem da Cibersegurança: quem envia manda os pedidos a outros sistemas por ela (CIBERSEGURANCA_URL); quem
  // recebe só aceita o que traz o selo dela (CIBERSEGURANCA_CHAVE); no Sistema de Cibersegurança, os destinos permitidos
  CIBERSEGURANCA_URL: z.union([z.literal(''), z.url()]).default(''),
  CIBERSEGURANCA_CHAVE: z.union([z.literal(''), z.string().min(32, 'CIBERSEGURANCA_CHAVE deve ter pelo menos 32 caracteres.')]).default(''),
  CIBERSEGURANCA_DESTINOS: z.string().default(''),
  // anti-plágio: pesquisa na internet (Brave Search) e avaliação de IA / traduções (Claude)
  BRAVE_API_KEY: z.string().default(''),
  PESQUISAS_WEB_POR_DOCUMENTO: inteiro(8, 0, 40),
  ANTHROPIC_API_KEY: z.string().default(''),
  // Lei n.º 22/11: enviar dados pessoais para serviços fora de Angola (IA da Anthropic, pesquisa Brave) só com
  // autorização da Escola (e da APD). Sem "sim", esses serviços ficam desligados mesmo com chave.
  DADOS_FORA_DE_ANGOLA: z.enum(['sim', 'nao']).default('nao'),
  // anti-plágio: publicações científicas (OpenAlex e Crossref, sem chave; CORE com chave gratuita). Envia só frases
  // dos trabalhos (sem nomes), mas para fora de Angola: liga-se quando a Escola autorizar (sim)
  FONTES_CIENTIFICAS: z.enum(['sim', 'nao']).default('nao'),
  CORE_API_KEY: z.string().default(''),
  PESQUISAS_CIENTIFICAS_POR_DOCUMENTO: inteiro(6, 0, 30),
  // prazos de conservação (meses) dos registos técnicos com dados pessoais
  CONSERVAR_CONTACTOS_MESES: z.coerce.number().int().min(1).max(600).default(24),
  CONSERVAR_ATIVIDADES_MESES: z.coerce.number().int().min(1).max(600).default(60),
  CONSERVAR_SEGURANCA_MESES: z.coerce.number().int().min(1).max(600).default(12),
  CONSERVAR_ACESSOS_MESES: z.coerce.number().int().min(1).max(600).default(24),
  CONSERVAR_IP_COMENTARIOS_MESES: z.coerce.number().int().min(1).max(600).default(1),
  ANTHROPIC_MODELO: z.string().regex(/^[a-z0-9.-]+$/).default('claude-sonnet-5-5'),
  // tradutor automático gratuito (LibreTranslate no servidor da Escola), usado se não houver chave da IA
  LIBRETRANSLATE_URL: z.union([z.literal(''), z.url()]).default(''),
  LIBRETRANSLATE_CHAVE: z.string().default(''),
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  VAPID_SUBJECT: z.string().default('mailto:geral@esgfaa.gov.ao'),
})

// "1" -> 1 (n.º de proxies), "loopback" -> 'loopback', "" -> false
const proxy = (v) => (!v ? false : /^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v)

/*
  Lê e valida a configuração do ambiente (falha no arranque se algo estiver errado).
  Em testes passa-se um objeto com os valores pretendidos.
*/
export function criarConfig(env = process.env, extras = {}) {
  const r = ESQUEMA.safeParse(env)
  if (!r.success) {
    const p = r.error.issues[0]
    throw new Error(`Configuração inválida (${p.path.join('.')}): ${p.message}`)
  }
  const e = r.data
  const producao = e.NODE_ENV === 'production'

  let segredoJwt = e.JWT_SECRET
  if (!segredoJwt) {
    if (producao) throw new Error('Defina JWT_SECRET no ambiente antes de arrancar a API em produção.')
    segredoJwt = SEGREDO_DESENVOLVIMENTO
  } else if (producao && segredoJwt.length < 32) {
    throw new Error('JWT_SECRET demasiado curto: use pelo menos 32 caracteres aleatórios.')
  }

  if (!['completo', 'revista', 'comandante'].includes(e.SISTEMA) && !e.REPLICACAO_CHAVE) throw new Error(`O sistema ${e.SISTEMA} precisa de REPLICACAO_CHAVE (a mesma nos três sistemas).`)
  if (['escolar', 'site', 'biblioteca'].includes(e.SISTEMA) && !e.REPLICACAO_URL && producao) throw new Error(`O sistema ${e.SISTEMA} precisa de REPLICACAO_URL (o endereço do servidor online).`)
  if (producao && !e.DADOS_CHAVE) throw new Error('Defina DADOS_CHAVE (32 bytes aleatórios: openssl rand -hex 32) antes de arrancar em produção: encripta os dados pessoais.')
  if (!e.DATABASE_URL && producao) throw new Error('Defina DATABASE_URL (PostgreSQL) antes de arrancar a API em produção.')
  const pastaDados = path.resolve(RAIZ_API, e.DATA_DIR)

  return {
    ambiente: e.NODE_ENV,
    producao,
    verificarRobo: e.VERIFICAR_ROBO === '' ? e.NODE_ENV !== 'test' : e.VERIFICAR_ROBO === '1',
    porta: e.PORT,
    anfitriao: net.isIP(e.HOST) ? e.HOST : '',
    pastaDados,
    urlBaseDados: e.DATABASE_URL || URL_DESENVOLVIMENTO,
    fuso: e.FUSO_HORARIO,
    pastaUploads: path.join(pastaDados, 'uploads'),
    // materiais, entregas e documentos do portal: fora da pasta pública
    pastaPrivada: path.join(pastaDados, 'privado'),
    dominioEmail: e.EMAIL_DOMINIO_ESCOLA.toLowerCase(),
    urlPublico: e.PUBLIC_URL.replace(/\/$/, ''),
    urlPainel: e.PAINEL_URL,
    origens: e.CORS_ORIGINS,
    segredoJwt,
    sessaoEntreSites: e.SESSAO_ENTRE_SITES === 'sim',
    doisFatoresDesligado: e.DOIS_FATORES === 'nao',
    doisFatoresPapeis: (e.DOIS_FATORES_PAPEIS ?? (producao ? 'administrador,comandante,director_ensino' : '')).split(',').map((x) => x.trim()).filter(Boolean),
    // em desenvolvimento e testes, uma chave fixa (os dados de demonstração não são reais)
    chaveDados: e.DADOS_CHAVE || crypto.createHash('sha256').update('portal-desenvolvimento-dados').digest('hex'),
    segredoDesenvolvimento: segredoJwt === SEGREDO_DESENVOLVIMENTO,
    duracaoSessao: e.SESSION_TTL,
    tamanhoMaximoUpload: e.MAX_UPLOAD_MB * 1024 * 1024,
    ligacoesBaseDados: e.DB_POOL,
    confiarProxy: proxy(e.TRUST_PROXY),
    administrador: { nome: e.ADMIN_NAME, email: e.ADMIN_EMAIL, senha: e.ADMIN_PASSWORD },
    registos: e.LOG ?? (e.NODE_ENV === 'test' ? 'nenhum' : 'json'),
    // e-mails das notificações; sem SMTP_URL ficam só no portal
    smtp: e.SMTP_URL,
    remetente: e.EMAIL_REMETENTE,
    emailContactos: e.CONTACTOS_EMAIL,
    emailSeguranca: e.SEGURANCA_EMAIL,
    jitsiUrl: e.JITSI_URL.replace(/\/$/, ''),
    // endereço do portal usado nas ligações dos e-mails (ex.: https://escola.ao/portal/)
    urlPortal: e.PORTAL_URL.replace(/\/$/, ''),
    chaveIntegracaoPessoal: e.INTEGRACAO_CHAVE,
    urlPessoal: e.PESSOAL_API_URL.replace(/\/$/, ''),
    urlBiblioteca: e.BIBLIOTECA_API_URL.replace(/\/$/, ''),
    ciberseguranca: { url: e.CIBERSEGURANCA_URL.replace(/\/$/, ''), chave: e.CIBERSEGURANCA_CHAVE, destinos: e.CIBERSEGURANCA_DESTINOS.split(',').map((x) => x.trim()).filter(Boolean) },
    aprovacaoComandante: e.APROVACAO_COMANDANTE === 'sim',
    // o painel de gestão só abre a partir destas redes (a rede interna da Escola), ex.: «10.0.0.0/8,192.168.0.0/16»;
    // vazio = de qualquer lado. O site, o Portal Académico e a ligação do Pessoal continuam na internet.
    sistema: e.SISTEMA,
    prefixo: e.API_PREFIXO,
    replicacao: { chave: e.REPLICACAO_CHAVE, url: e.REPLICACAO_URL.replace(/\/$/, ''), intervaloS: e.REPLICACAO_INTERVALO_S, pares: e.REPLICACAO_PARES.split(',').map((x) => x.trim()).filter(Boolean) },
    painelRedes: String(e.PAINEL_REDES ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    // serviços externos opcionais (sem chave ficam desligados)
    pesquisaWeb: { chave: e.BRAVE_API_KEY, porDocumento: e.PESQUISAS_WEB_POR_DOCUMENTO },
    ia: { chave: e.ANTHROPIC_API_KEY, modelo: e.ANTHROPIC_MODELO },
    dadosForaDeAngola: e.DADOS_FORA_DE_ANGOLA === 'sim',
    fontesCientificas: { ativas: e.FONTES_CIENTIFICAS === 'sim', coreChave: e.CORE_API_KEY, porDocumento: e.PESQUISAS_CIENTIFICAS_POR_DOCUMENTO },
    conservacao: { contactos: e.CONSERVAR_CONTACTOS_MESES, atividades: e.CONSERVAR_ATIVIDADES_MESES, seguranca: e.CONSERVAR_SEGURANCA_MESES, acessos: e.CONSERVAR_ACESSOS_MESES, ipComentarios: e.CONSERVAR_IP_COMENTARIOS_MESES },
    tradutor: { url: e.LIBRETRANSLATE_URL, chave: e.LIBRETRANSLATE_CHAVE },
    // avisos no telemóvel (Web Push): sem chaves, o servidor cria-as e guarda-as na pasta de dados
    push: { publica: e.VAPID_PUBLIC_KEY, privada: e.VAPID_PRIVATE_KEY, assunto: e.VAPID_SUBJECT },
    // limites de pedidos por janela (os testes podem alterá-los)
    limites: {
      entrar: { janelaMs: 15 * 60_000, maximo: 10 },
      // tentativas por IP, qualquer que seja o e-mail (contra "password spraying"); alto porque a rede da Escola sai por um só IP
      entrarIp: { janelaMs: 15 * 60_000, maximo: 150 },
      // pedidos sem sessão por IP (antes de verificar o token) e, depois de entrar, por conta
      semSessao: { janelaMs: 60_000, maximo: 10_000 },
      admin: { janelaMs: 60_000, maximo: 600 },
      publico: { janelaMs: 60_000, maximo: 300 },
      gosto: { janelaMs: 60_000, maximo: 30 },
      comentario: { janelaMs: 60_000, maximo: 4 },
      contacto: { janelaMs: 10 * 60_000, maximo: 3 },
      // visitas à biblioteca marcadas no site: poucos pedidos por endereço
      agendamento: { janelaMs: 30 * 60_000, maximo: 5 },
      // pacotes SCORM/H5P: cada um carrega centenas de ficheiros, e uma turma pode estar atrás do mesmo endereço
      pacotes: { janelaMs: 60_000, maximo: 6000 },
      visita: { janelaMs: 60_000, maximo: 60 },
      impressao: { janelaMs: 60_000, maximo: 120 },
      clique: { janelaMs: 60_000, maximo: 30 },
      // mensagens privadas por IP e por conta (contra abusos)
      mensagens: { janelaMs: 60_000, maximo: 30 },
      entrarPortal: { janelaMs: 15 * 60_000, maximo: 10 },
      // uma turma inteira entra ao mesmo tempo a partir da rede da Escola (o limite por e-mail continua a 10)
      entrarPortalIp: { janelaMs: 15 * 60_000, maximo: 600 },
      portal: { janelaMs: 60_000, maximo: 600 },
    },
    ...extras,
  }
}
