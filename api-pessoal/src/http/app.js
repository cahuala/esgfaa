import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { criarVerificadorRedes } from '../infraestrutura/redes.js'
import { idPedido, semCache, tratarErros } from './middlewares.js'
import { rotas } from './rotas.js'
import { rotasAparelhos } from './aparelhosPonto.js'
import { rotasCertificado } from './certificado.js'
import { pedidoUnico } from './pedidoUnico.js'
import { rotasIntegracao } from './integracao.js'

/*
  Aplicação do Sistema de Gestão de Pessoal (rede interna). Antes de tudo, recusa quem não vem das redes
  internas da Escola: este sistema nunca deve responder a pedidos da internet.
*/
export function criarApp(contentor, { registarErro } = {}) {
  const { config, servicos } = contentor
  const app = express()
  app.set('trust proxy', config.confiarProxy)
  app.disable('x-powered-by')
  app.set('etag', false)

  const interna = criarVerificadorRedes(config.redesInternas)
  app.use((req, res, next) => {
    if (interna(req.ip)) return next()
    servicos.auditoria.registar(null, 'acesso_recusado', req.originalUrl.slice(0, 200), {}, req.ip ?? '').catch(() => {})
    res.status(403).json({ erro: 'O Sistema de Gestão de Pessoal só está disponível na rede interna da Escola.', codigo: 'fora_da_rede' })
  })
  app.use(idPedido)
  // a página do certificado (sem sessão; também por http://IP:8085), antes do helmet: tem cabeçalhos próprios
  app.use(rotasCertificado(config))
  app.use(helmet({
    // worker-src blob:: o Excel dos documentos (write-excel-file) monta o ficheiro num worker criado a partir de um blob
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'], scriptSrc: ["'self'", "'wasm-unsafe-eval'"], workerSrc: ["'self'", 'blob:'], connectSrc: ["'self'"], frameAncestors: ["'none'"], objectSrc: ["'none'"] } },
    strictTransportSecurity: false,
  }))
  app.use(cors({ origin: (o, cb) => cb(null, !o || config.origens.includes(o)), methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization', 'X-Sessao', 'X-Id-Pedido'], credentials: true, maxAge: 600 }))
  // os aparelhos de ponto (impressão digital) falam em texto simples, sem sessão: só contam os aprovados
  app.use('/iclock', express.text({ type: () => true, limit: '2mb' }), rotasAparelhos(servicos.ponto))
  // as consultas da ficha pelos outros sistemas da rede interna (pedido assinado; lê o corpo tal como vem)
  app.use('/api/integracao', semCache, rotasIntegracao({ servicos, config }))
  app.use(express.json({ limit: '2mb', strict: true }))
  // as gravações da fila sem ligação não se repetem (X-Id-Pedido)
  app.use(pedidoUnico())

  app.get('/api/saude', (req, res) => res.json({ ok: true }))
  app.use('/api', semCache, rotas({ servicos, config }))
  app.use('/api', (req, res) => res.status(404).json({ erro: 'Endereço não encontrado.', codigo: 'nao_encontrado' }))

  // a aplicação (dist/pessoal) servida no mesmo endereço; as rotas do navegador (#/...) caem no index.html
  if (config.pastaApp && fs.existsSync(path.join(config.pastaApp, 'index.html'))) {
    // os ficheiros do build (assets/, com o resumo no nome) não mudam: um ano; a página volta sempre a ser pedida
    const cache = (res, f) => res.setHeader('Cache-Control', f.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache')
    app.use(express.static(config.pastaApp, { index: 'index.html', dotfiles: 'deny', setHeaders: cache }))
    app.get(/.*/, (req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(config.pastaApp, 'index.html')) })
  }
  app.use(tratarErros(registarErro ?? ((e) => console.error(JSON.stringify({ t: new Date().toISOString(), id: e.id, erro: e.erro?.stack || String(e.erro) })))))
  return app
}
