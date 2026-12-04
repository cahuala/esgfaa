import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { idPedido, registoPedidos, semCache } from './middlewares/pedido.js'
import { naoEncontrado, tratarErros } from './middlewares/erros.js'
import { rotasAdmin } from './rotas/admin.js'
import { rotasPublicas } from './rotas/publico.js'
import { rotasRevistaPublicas } from './rotas/revista.js'
import { rotasPortal } from './rotas/portal.js'
import { rotasPacotes } from './rotas/pacotes.js'
import { rotasLti } from './rotas/lti.js'
import { rotasIntegracao } from './rotas/integracao.js'
import { rotasComandante } from './rotas/comandante.js'
import { rotasReplicacao } from './rotas/replicacao.js'
import { pedidoDeMonitorValido } from '../../aplicacao/monitorizacao.js'
import { criarCacheConteudo } from './cacheConteudo.js'
import { soRedeInterna } from './middlewares/redeInterna.js'
import { pedidoUnico } from './middlewares/pedidoUnico.js'
import { semSeloCiber } from '../../aplicacao/passagem.js'

// Aplicação Express (sem arrancar o servidor: os testes usam-na diretamente)
export function criarApp(contentor, { registarErro } = {}) {
  const { config, servicos, armazenamento, privados } = contentor
  const app = express()

  // atrás de um proxy (Render, Nginx…) o IP real vem no cabeçalho X-Forwarded-For
  app.set('trust proxy', config.confiarProxy)
  app.disable('x-powered-by')
  app.set('etag', false)

  app.use(idPedido)

  // Centro de segurança: endereços bloqueados ficam por aqui; os outros pedidos são contados e classificados à saída
  const seguranca = servicos.seguranca
  app.use((req, res, next) => {
    if (seguranca.estaBloqueado(req.ip)) {
      seguranca.registarBloqueado(req.ip, req.originalUrl)
      return res.status(403).json({ erro: 'Este endereço está bloqueado por motivos de segurança. Se for um engano, contacte a Escola.', codigo: 'bloqueado' })
    }
    const inicio = process.hrtime.bigint()
    res.on('finish', () => seguranca.registarPedido({ ip: req.ip, metodo: req.method, url: req.originalUrl, estado: res.statusCode, ms: Number((process.hrtime.bigint() - inicio) / 1_000_000n) }))
    next()
  })
  if (config.registos === 'json') app.use(registoPedidos())

  app.use(helmet({
    // as imagens/vídeos carregados são mostrados pelo site, que está noutro domínio
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], imgSrc: ["'self'"], mediaSrc: ["'self'"], frameAncestors: ["'none'"] } },
    strictTransportSecurity: config.producao ? { maxAge: 31536000, includeSubDomains: true } : false,
  }))

  app.use(cors({
    origin: (origem, cb) => cb(null, !origem || config.origens.includes(origem)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Sessao', 'X-Id-Pedido'],
    credentials: true, // o cookie da sessão (HttpOnly) vai nos pedidos das páginas da Escola
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 600,
  }))
  // defesa activa: os serviços desligados (pelo nível de protecção ou à mão) respondem 503 — depois do CORS,
  // para o navegador mostrar a mensagem (e a verificação OPTIONS do navegador passa sempre)
  app.use((req, res, next) => {
    const fechado = req.method === 'OPTIONS' ? null : seguranca.decidir({ metodo: req.method, caminho: req.path, ip: req.ip })
    if (!fechado) return next()
    res.status(fechado.estado).set('Retry-After', '600').json({ erro: fechado.erro, codigo: fechado.codigo, servico: fechado.servico })
  })
  // o Sistema de Gestão de Pessoal assina o corpo tal como vem: esta rota lê-o antes do express.json
  // o que cada instalação serve: completo = tudo; escolar, site, biblioteca e ciberseguranca = o painel (rede interna); online = o site e o portal
  const sistema = config.sistema ?? 'completo'
  const tem = (...s) => sistema === 'completo' || s.includes(sistema)
  // a troca entre os sistemas separados (o servidor online recebe; o corpo assina-se tal como vem)
  // quem recebe de outro sistema: com CIBERSEGURANCA_CHAVE, só o que passou pela Cibersegurança (traz o selo dela)
  const soPelaCiber = (req, res, next) => {
    const recusa = semSeloCiber(config.ciberseguranca?.chave, req)
    if (!recusa) return next()
    servicos.seguranca.monitor?.evento({ tipo: 'passagem_bloqueada', ip: req.ip, exemplo: `sem o selo da Cibersegurança · ${req.method} ${req.originalUrl}` })
    res.status(403).json(recusa)
  }
  // a passagem: no Sistema de Cibersegurança (e na instalação completa), só a partir das redes internas
  if (tem('ciberseguranca')) {
    app.post('/api/passagem', soRedeInterna(config.painelRedes), express.raw({ type: () => true, limit: '64mb' }), async (req, res, next) => {
      try {
        const r = await servicos.passagem.passar({ de: req.ip, destino: req.get('x-esg-destino'), cabecalhos: req.headers, bruto: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0) })
        res.status(r.estado).set('Cache-Control', 'no-store').type(r.tipo).send(r.corpo)
      } catch (e) { next(e) }
    })
  }
  if (sistema === 'online') app.use('/api/replicacao', semCache, soPelaCiber, rotasReplicacao({ contentor }))
  // o Sistema de Pessoal: as contas e as assinaturas para a Gestão Escolar; o efectivo e o «nada consta» para a Biblioteca
  // a caixa do Comandante deste sistema, para o Sistema do Comandante (pedido assinado com INTEGRACAO_CHAVE)
  if (sistema !== 'online' && sistema !== 'comandante') app.use('/api/integracao/comandante', semCache, soPelaCiber, rotasComandante({ servicos, config, sistema, contentor }))
  if (tem('escolar', 'biblioteca')) app.use('/api/integracao', semCache, soPelaCiber, rotasIntegracao({ servicos, config, escolar: tem('escolar'), biblioteca: tem('biblioteca') }))
  app.use(express.json({ limit: '2mb', strict: true }))
  // as gravações da fila sem ligação não se repetem (X-Id-Pedido)
  app.use(pedidoUnico())
  // ataques no conteúdo dos pedidos: ferramentas de ataque, robôs de IA, injecções no corpo, phishing
  app.use((req, res, next) => {
    const recusa = seguranca.inspecionar({ metodo: req.method, caminho: req.path, ip: req.ip, agente: req.get('user-agent'), corpo: req.body, consulta: req.query })
    if (!recusa) return next()
    res.status(recusa.estado).json({ erro: recusa.erro, codigo: recusa.codigo })
  })

  // ficheiros carregados (imagens, vídeos, PDF)
  if (config.pastaUploads) {
    app.use('/uploads', express.static(config.pastaUploads, { maxAge: '30d', immutable: true, index: false, dotfiles: 'deny', redirect: false }))
  }

  app.get('/api/saude', (req, res) => res.json({ ok: true, sistema }))
  // o estado deste sistema para o centro de monitorização de outro (pedido assinado com a chave partilhada)
  app.get('/api/monitor/estado', semCache, async (req, res, next) => {
    try {
      if (!pedidoDeMonitorValido(config.replicacao?.chave, req.get('x-sistema'), req.get('x-data'), req.get('x-assinatura'))) return res.status(401).json({ erro: 'Pedido não assinado.' })
      res.json(await servicos.monitorizacao.estadoLocal())
    } catch (e) { next(e) }
  })
  // o conteúdo do site fica alguns segundos em memória; uma alteração no painel apaga-o (e os comentários e gostos também)
  const cache = criarCacheConteudo()
  const apagarSeMudou = (req, res, next) => {
    if (req.method !== 'GET') res.on('finish', () => { if (res.statusCode < 400) cache.limpar() })
    next()
  }
  app.use('/api/publico', apagarSeMudou, rotasPublicas({ servicos, config, cache, privados }))
  // o Sistema da Revista: a página pública (enviar um texto, ver o estado) e o painel da equipa (na internet)
  if (tem('revista')) app.use('/api/revista', semCache, rotasRevistaPublicas({ servicos, config, privados }))
  if (tem('escolar', 'site', 'biblioteca', 'ciberseguranca', 'revista', 'comandante')) app.use('/api/admin', soRedeInterna(config.painelRedes), semCache, apagarSeMudou, rotasAdmin({ servicos, config, armazenamento, privados, correio: contentor.correio }))
  if (tem('online')) {
    app.use('/api/pacotes', rotasPacotes({ servicos, config }))
    app.use('/api/lti', semCache, rotasLti({ servicos, config }))
    app.use('/api/portal', semCache, rotasPortal({ servicos, config, privados }))
  }

  app.use(naoEncontrado)
  app.use(tratarErros(registarErro ?? ((e) => console.error(JSON.stringify({ t: new Date().toISOString(), id: e.id, erro: e.erro?.stack || String(e.erro) })))))
  return app
}
