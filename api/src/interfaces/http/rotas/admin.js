import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { TIPOS } from '../../../infraestrutura/ficheiros/armazenamento.js'
import { limparTexto } from '../../../dominio/comum/texto.js'
import { COOKIE_PAINEL, autenticar } from '../middlewares/autenticacao.js'
import { limitar } from '../middlewares/limites.js'
import { fluxoEventos } from '../../../aplicacao/tempoReal.js'
import { contextoAnonimo } from '../middlewares/pedido.js'
import { validar } from '../middlewares/validar.js'
import { absolutizar, baseUrl } from '../apresentacao.js'
import * as E from '../esquemas.js'
import { rotasSecretaria } from './secretaria.js'
import { rotasBiblioteca } from './biblioteca.js'
import { rotasRevistaPainel } from './revista.js'
import { rotasIntegridade } from './integridade.js'
import { rotasTraducoes } from './traducoes.js'
import { criarPorAprovar } from './porAprovar.js'
import { sessaoEmCookie } from '../middlewares/sessaoCookie.js'
import { provaRobo } from '../middlewares/provaRobo.js'
import { otimizarImagem } from '../../../infraestrutura/ficheiros/imagens.js'
import { DoisFatoresPorAtivar, ErroValidacao } from '../../../dominio/comum/erros.js'

const pColecao = z.object({ colecao: E.colecao })
const pItem = z.object({ colecao: E.colecao, id: E.id })
const pId = z.object({ id: E.id })
const pNumero = z.object({ id: E.idNumerico })
const pPagina = z.object({ chave: z.string().max(40) })

// nomes de ficheiros enviados pelo navegador chegam em latin1 (multer); repõe-se o UTF-8
const nomeOriginal = (n) => limparTexto(Buffer.from(n, 'latin1').toString('utf8')).slice(0, 200)

// Rotas do painel de administração: /api/admin/…
export function rotasAdmin({ servicos, config, armazenamento, privados, correio = null }) {
  const r = Router()
  const ctx = (req) => req.contexto
  r.use(sessaoEmCookie({ nome: COOKIE_PAINEL, caminho: `${config.prefixo ?? ''}/api/admin`, caminhos: ['/entrar', '/entrar-comandante', '/eu/senha'], seguro: config.producao, entreSites: config.sessaoEntreSites }))
  const enviar = (req, res, dados, estado = 200) => res.status(estado).json(absolutizar(dados, baseUrl(req, config)))

  // ---------- sessão ----------

  // «Não sou um robô»: o desafio que o navegador resolve antes de entrar
  const robo = provaRobo({ config, servicos })
  r.get('/desafio', limitar(config.limites.entrarIp), robo.desafio)
  r.post(
    '/entrar',
    limitar(config.limites.entrarIp, { mensagem: 'Demasiadas tentativas a partir deste endereço. Aguarde 15 minutos.' }),
    robo.exigir,
    limitar(config.limites.entrar, {
      mensagem: 'Demasiadas tentativas. Aguarde 15 minutos.',
      chave: (req) => String(req.body?.email || '').trim().toLowerCase().slice(0, 254),
    }),
    validar({ body: E.entrar }),
    async (req, res) => {
      res.json(await servicos.sessao.entrar(contextoAnonimo(req), req.dados.body))
    },
  )

  // a entrada do Comandante pelo Sistema do Comandante (código de uso único, válido 1 minuto)
  r.post('/entrar-comandante', limitar(config.limites.entrarIp), validar({ body: z.object({ codigo: z.string().min(20).max(80) }) }), async (req, res) => {
    res.json(await servicos.sessao.entrarComCodigo(contextoAnonimo(req), req.dados.body.codigo))
  })

  // tudo o que está abaixo exige sessão
  r.use(limitar(config.limites.semSessao))
  r.use(autenticar(servicos.sessao))
  // por conta (o pessoal da Escola sai pelo mesmo IP)
  r.use(limitar(config.limites.admin, { chave: (req) => req.contexto.actor.id }))
  // avisos instantâneos: contadores e listas do painel atualizam-se sem recarregar
  r.get('/eventos', (req, res) => fluxoEventos(req, res, (enviar) => servicos.tempoReal.ouvir('painel', enviar, { conta: req.contexto.actor.id })))

  // com as decisões que o Comandante lhe delegou (o menu mostra «Por aprovar» a quem as recebeu)
  r.get('/eu', async (req, res) => res.json({ ...(await servicos.sessao.eu(ctx(req))), delegacoes: await servicos.delegacoes.doActor(ctx(req)).catch(() => []) }))
  r.get('/eu/privacidade', async (req, res) => res.json(await servicos.privacidade.avisoUtilizador(ctx(req))))
  r.post('/eu/privacidade', async (req, res) => res.json(await servicos.privacidade.aceitarUtilizador(ctx(req))))
  r.get('/privacidade/pedidos', async (req, res) => res.json(await servicos.privacidade.listarPedidos(ctx(req))))
  r.put('/privacidade/pedidos/:id', validar({ params: pId, body: E.respostaPedidoDados }), async (req, res) => res.json(await servicos.privacidade.responder(ctx(req), req.dados.params.id, req.dados.body)))
  r.post('/traduzir', validar({ body: E.traduzirTextos }), async (req, res) => res.json(await servicos.traducaoDados.traduzir(ctx(req), req.dados.body)))

  r.post('/sair', async (req, res) => {
    await servicos.sessao.sair(ctx(req))
    res.status(204).end()
  })

  r.put('/eu/senha', validar({ body: E.mudarSenha }), async (req, res) => {
    res.json(await servicos.sessao.mudarSenha(ctx(req), req.dados.body))
  })

  // verificação em dois passos (aplicação de autenticação)
  const df = servicos.doisFatores
  r.get('/eu/2fa', async (req, res) => res.json(await df.estado(ctx(req))))
  r.post('/eu/2fa/iniciar', async (req, res) => res.json(await df.iniciar(ctx(req))))
  r.post('/eu/2fa/confirmar', validar({ body: E.codigo2fa }), async (req, res) => res.json(await df.confirmar(ctx(req), req.dados.body)))
  r.post('/eu/2fa/codigos', validar({ body: E.codigo2fa }), async (req, res) => res.json(await df.novosCodigos(ctx(req), req.dados.body)))
  r.post('/eu/2fa/desligar', validar({ body: E.desligar2fa }), async (req, res) => {
    const u = await servicos.sessao.utilizadores.porId(ctx(req).actor.id)
    res.json(await df.desligar(ctx(req), req.dados.body, (senha) => servicos.sessao.cifra.verificar(senha, u.senha)))
  })
  // papéis que a exigem: enquanto não a ligar, só o perfil, a palavra-passe, a privacidade e sair
  const LIVRES_2FA = new Set(['/eu', '/eu/2fa', '/eu/2fa/iniciar', '/eu/2fa/confirmar', '/eu/senha', '/eu/privacidade', '/sair', '/traduzir'])
  r.use(async (req, res, next) => {
    const a = ctx(req).actor
    if (!config.doisFatoresDesligado && !LIVRES_2FA.has(req.path) && df.obrigatorio(a.papel) && !(await df.ativo(a.id))) return next(new DoisFatoresPorAtivar())
    next()
  })
  r.post('/utilizadores/:id/2fa/repor', validar({ params: pNumero }), async (req, res) => res.json(await df.repor(ctx(req), req.dados.params.id)))

  // ---------- avisos neste aparelho (telemóvel ou computador), mesmo com o sistema fechado ----------
  const av = servicos.avisosEquipa
  const subscricao = z.object({ endpoint: z.string().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }), aparelho: z.string().max(80).optional() }).passthrough()
  r.get('/avisos', async (req, res) => res.json(await av.estado(ctx(req))))
  r.get('/avisos/chave', async (req, res) => res.json(av.chave()))
  r.post('/avisos/subscricao', validar({ body: subscricao }), async (req, res) => res.json(await av.subscrever(ctx(req), req.dados.body)))
  r.delete('/avisos/subscricao', validar({ body: z.object({ endpoint: z.string().max(1000) }) }), async (req, res) => res.json(await av.cancelar(ctx(req), req.dados.body)))
  r.post('/avisos/experimentar', async (req, res) => res.json(await av.experimentar(ctx(req))))

  // ---------- painel e estatísticas ----------

  r.get('/painel', async (req, res) => res.json(await servicos.estatisticas.painel(ctx(req))))
  // a pesquisa em todo o sistema: cada área só entra se a conta a puder ver
  r.get('/procurar', validar({ query: z.object({ q: z.string().max(100), anoLetivo: z.string().regex(/^\d{4}\/\d{4}$/).optional() }) }), async (req, res) => res.json(await servicos.procuraGeral.procurar(ctx(req), req.dados.query.q, req.dados.query.anoLetivo)))

  // ---------- à espera do Comandante: o site, os avisos e inquéritos do portal, as contas do painel ----------
  const avisosGerais = servicos.administracaoEscolar.avisos
  const inqueritos = servicos.qualidade.inqueritos
  const aprovacoesEnsino = servicos.administracaoEscolar.aprovacoes
  const porAprovar = criarPorAprovar(servicos)
  // o Sistema do Comandante: as ligações aos sistemas, o que espera por ele em todos e as decisões
  if (['comandante', 'completo'].includes(config.sistema ?? 'completo')) {
    const cmd = servicos.comandante
    r.get('/comandante/ligacoes', async (req, res) => res.json(await cmd.ligacoes(ctx(req))))
    r.put('/comandante/ligacoes', validar({ body: z.object({ sistemas: z.array(z.object({ sistema: z.string().max(20), api: z.string().max(300).default(''), painel: z.string().max(300).default('') })).max(10) }) }), async (req, res) => res.json(await cmd.guardarLigacoes(ctx(req), req.dados.body.sistemas)))
    r.get('/comandante/pendentes', async (req, res) => res.json(await cmd.pendentes(ctx(req))))
    r.post('/comandante/detectar', async (req, res) => res.json(await cmd.detectar(ctx(req))))
    r.get('/comandante/geral', async (req, res) => res.json(await cmd.geral(ctx(req))))
    const pSis = z.object({ sistema: z.string().max(20) })
    r.get('/comandante/:sistema/estudantes', validar({ params: pSis, query: z.object({ anoLetivo: z.string().regex(/^\d{4}\/\d{4}$/).optional(), turmaId: z.coerce.number().int().positive().optional() }) }), async (req, res) => res.json(await cmd.estudantes(ctx(req), req.dados.params.sistema, req.dados.query)))
    r.get('/comandante/:sistema/anexo', validar({ params: pSis, query: z.object({ colecao: z.string().max(40), id: z.string().max(20) }) }), async (req, res) => {
      const f = await cmd.anexo(ctx(req), req.dados.params.sistema, req.dados.query)
      res.set({ 'Content-Type': /^(application\/pdf|image\/(jpeg|png|webp))$/.test(f.tipo) ? f.tipo : 'application/octet-stream', 'Content-Disposition': `inline; filename="${String(f.nome).replace(/[^\w.-]/g, '_')}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(f.dados)
    })
    r.get('/comandante/:sistema/utilizadores', validar({ params: pSis }), async (req, res) => res.json(await cmd.utilizadores(ctx(req), req.dados.params.sistema)))
    r.post('/comandante/:sistema/utilizadores', validar({ params: pSis, body: z.object({ id: z.number().int().positive(), accao: z.enum(['bloquear', 'desbloquear', 'papel']), papel: z.string().max(60).optional() }) }), async (req, res) => res.json(await cmd.accaoUtilizador(ctx(req), req.dados.params.sistema, req.dados.body)))
    r.get('/comandante/:sistema/actividade', validar({ params: pSis }), async (req, res) => res.json(await cmd.actividade(ctx(req), req.dados.params.sistema)))
    r.post('/comandante/:sistema/entrar', validar({ params: pSis }), async (req, res) => res.json(await cmd.entrar(ctx(req), req.dados.params.sistema)))
    r.get('/comandante/delegacoes', async (req, res) => res.json(await cmd.delegacoes(ctx(req))))
    r.put('/comandante/:sistema/delegacoes', validar({ params: pSis, body: z.record(z.string().max(40), z.string().max(60)) }), async (req, res) => res.json(await cmd.guardarDelegacoes(ctx(req), req.dados.params.sistema, req.dados.body)))
    r.post('/comandante/decidir', validar({ body: z.object({ sistema: z.string().max(20), colecao: z.string().max(40), id: z.string().max(200), decisao: z.string().max(30), motivo: z.string().max(2000).optional() }) }), async (req, res) => res.json(await cmd.decidir(ctx(req), req.dados.body)))
  }
  r.get('/publicacoes', async (req, res) => {
    const c = ctx(req)
    // o Director de Ensino (academico.conselho / academico.distribuir) vê aqui o que é dele
    if (!c.actor.pode('utilizadores.aprovar') && !c.actor.pode('academico.homologar') && !c.actor.pode('academico.conselho') && !c.actor.pode('academico.distribuir') && !(await servicos.delegacoes.doActor(c)).length) c.actor.exigir('publicacoes.aprovar')
    enviar(req, res, await porAprovar.listar(c))
  })
  // o que o Comandante decide e o que delega (só o Comandante)
  r.get('/delegacoes', async (req, res) => res.json(await servicos.delegacoes.ler(ctx(req))))
  r.put('/delegacoes', validar({ body: z.record(z.string().max(40), z.string().max(60)) }), async (req, res) => res.json(await servicos.delegacoes.guardar(ctx(req), req.dados.body)))
  r.get('/publicacoes/contagem', async (req, res) => {
    const c = ctx(req)
    const site = c.actor.pode('publicacoes.aprovar') ? (await servicos.conteudos.contarParaAprovar(c)) + (await servicos.paginas.contarParaAprovar(c)) : 0
    const portal = (await servicos.biblioteca.catalogo.contarParaAprovar(c)) + (await servicos.biblioteca.agendamentos.contarParaAprovar(c)) + (await avisosGerais.contarParaAprovar(c)) + (await inqueritos.contarParaAprovar(c)) + (await aprovacoesEnsino.contarParaAprovar(c))
    const contas = await servicos.utilizadores.contarPorAprovar(c)
    const comentarios = await servicos.interacoes.contarParaAprovar(c)
    // com decisões delegadas, conta-se o que está na lista de cada um (o Comandante deixa de contar o que delegou)
    const delegadas = Object.keys(await servicos.delegacoes.mapa()).length > 0
    const pendentes = delegadas ? (await porAprovar.listar(c).catch(() => [])).length : site + portal + contas + comentarios
    res.json({ pendentes, site, portal, contas, comentarios })
  })
  r.post('/publicacoes/:colecao/:id/decisao', validar({ params: z.object({ colecao: z.string().max(40), id: z.string().max(200) }), body: E.decisaoPublicacao }), async (req, res) => {
    const { colecao, id } = req.dados.params
    enviar(req, res, await porAprovar.decidir(ctx(req), colecao, id, req.dados.body))
  })

  r.get('/estatisticas', validar({ query: E.dias }), async (req, res) => {
    res.json(await servicos.estatisticas.relatorio(ctx(req), req.dados.query.dias))
  })

  // ---------- coleções ----------

  r.get('/colecoes/:colecao', validar({ params: pColecao }), async (req, res) => {
    enviar(req, res, await servicos.conteudos.listar(ctx(req), req.dados.params.colecao))
  })

  r.get('/colecoes/:colecao/:id', validar({ params: pItem }), async (req, res) => {
    const { colecao, id } = req.dados.params
    enviar(req, res, await servicos.conteudos.ler(ctx(req), colecao, id))
  })

  r.post('/colecoes/:colecao', validar({ params: pColecao, body: E.corpoConteudo }), async (req, res) => {
    enviar(req, res, await servicos.conteudos.criar(ctx(req), req.dados.params.colecao, req.dados.body), 201)
  })

  r.put('/colecoes/:colecao/:id', validar({ params: pItem, body: E.corpoConteudo }), async (req, res) => {
    const { colecao, id } = req.dados.params
    enviar(req, res, await servicos.conteudos.editar(ctx(req), colecao, id, req.dados.body))
  })

  r.delete('/colecoes/:colecao/:id', validar({ params: pItem }), async (req, res) => {
    const { colecao, id } = req.dados.params
    await servicos.conteudos.apagar(ctx(req), colecao, id)
    res.status(204).end()
  })

  r.put('/ordem/:colecao', validar({ params: pColecao, body: E.ordem }), async (req, res) => {
    await servicos.conteudos.reordenar(ctx(req), req.dados.params.colecao, req.dados.body.ids)
    res.status(204).end()
  })

  // ---------- páginas ----------

  r.get('/paginas/:chave', validar({ params: pPagina }), async (req, res) => {
    enviar(req, res, await servicos.paginas.ler(ctx(req), req.dados.params.chave))
  })

  r.put('/paginas/:chave', validar({ params: pPagina, body: E.pagina }), async (req, res) => {
    enviar(req, res, await servicos.paginas.guardar(ctx(req), req.dados.params.chave, req.dados.body))
  })

  // ---------- ficheiros ----------

  if (armazenamento) {
    const upload = multer({
      storage: multer.diskStorage({
        destination: (req, f, cb) => cb(null, armazenamento.pastaDoMes()),
        filename: (req, f, cb) => cb(null, armazenamento.nomeNovo(f.mimetype)),
      }),
      limits: { fileSize: config.tamanhoMaximoUpload, files: 20, fields: 5, parts: 25 },
      fileFilter: (req, f, cb) => cb(null, Boolean(TIPOS[f.mimetype])),
    }).array('ficheiros', 20)

    r.post(
      '/ficheiros',
      (req, res, next) => {
        servicos.ficheiros.garantirPodeEnviar(ctx(req)) // antes de receber qualquer byte
        req.limiteUpload = config.tamanhoMaximoUpload
        next()
      },
      upload,
      async (req, res) => {
        const enviados = req.files || []
        if (!enviados.length) return res.status(400).json({ erro: 'Nenhum ficheiro válido (aceites: imagens JPG, PNG, WebP, GIF, vídeos MP4/WebM e PDF).', codigo: 'validacao' })
        const ficheiros = await servicos.ficheiros.registar(ctx(req), enviados.map((f) => ({
          caminho: f.path, nome: nomeOriginal(f.originalname), tipo: f.mimetype, tamanho: f.size,
        })))
        enviar(req, res, ficheiros, 201)
      },
    )
  }

  // ---------- o meu perfil (fotografia, nome, telefone, cargo) ----------

  r.put('/eu/ano-trabalho', validar({ body: z.object({ anoTrabalho: z.string().max(9) }) }), async (req, res) => res.json(await servicos.sessao.mudarAnoTrabalho(ctx(req), req.dados.body.anoTrabalho)))
  r.put('/eu/perfil', validar({ body: z.object({ nome: z.string().max(100).optional(), telefone: z.string().max(30).nullable().optional(), cargo: z.string().max(120).nullable().optional() }) }), async (req, res) => {
    res.json(await servicos.sessao.atualizarPerfil(ctx(req), req.dados.body))
  })
  if (armazenamento) {
    const FOTOS = new Set(['image/jpeg', 'image/png', 'image/webp'])
    const foto = multer({
      storage: multer.diskStorage({
        destination: (req, f, cb) => cb(null, armazenamento.pastaDoMes()),
        filename: (req, f, cb) => cb(null, armazenamento.nomeNovo(f.mimetype)),
      }),
      limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, parts: 3 },
      fileFilter: (req, f, cb) => cb(null, FOTOS.has(f.mimetype)),
    }).single('foto')
    const apagarAnterior = (url) => { const c = armazenamento.caminhoDeUrl(url); if (c) armazenamento.apagar(c) }
    r.post('/eu/foto', foto, async (req, res) => {
      const f = req.file
      if (!f) return res.status(400).json({ erro: 'Escolha uma fotografia JPG, PNG ou WebP até 2 MB.', codigo: 'validacao' })
      if (!armazenamento.confirmarTipo(f.path, f.mimetype)) {
        armazenamento.apagar(f.path)
        return res.status(400).json({ erro: 'O ficheiro não é uma fotografia válida.', codigo: 'validacao' })
      }
      const o = await otimizarImagem({ caminho: f.path, tipo: f.mimetype, tamanho: f.size }).catch(() => ({ caminho: f.path }))
      res.json(await servicos.sessao.mudarFoto(ctx(req), armazenamento.urlRelativa(o.caminho), apagarAnterior))
    })
    r.delete('/eu/foto', async (req, res) => res.json(await servicos.sessao.mudarFoto(ctx(req), null, apagarAnterior)))
  }

  // ---------- Centro de segurança ----------

  r.get('/seguranca', async (req, res) => res.json(await servicos.seguranca.painel(ctx(req))))
  // a passagem da Cibersegurança: o que passou entre os sistemas e o que foi recusado
  r.get('/seguranca/passagens', (req, res) => { ctx(req).actor.exigir('seguranca.ver'); res.json(servicos.passagem.resumo()) })
  // o centro de cibersegurança e monitorização de todos os sistemas
  // cópias de segurança: a lista, fazer uma agora, carregar uma de fora, restaurar e descarregar (o ficheiro cifrado)
  const nomeCopia = z.object({ nome: z.string().max(120) })
  // o correio (SMTP): se está configurado e um e-mail de experiência (configura-se com CONFIGURAR-CORREIO no servidor)
  r.get('/correio', async (req, res) => {
    ctx(req).actor.exigir('seguranca.gerir')
    const c = correio
    res.json({ configurado: Boolean(c?.real), servidor: c?.servidor ?? '', remetente: c?.remetente ?? config.remetente ?? '' })
  })
  r.post('/correio/experimentar', validar({ body: z.object({ para: z.string().email().max(150) }) }), async (req, res) => {
    const c = ctx(req)
    c.actor.exigir('seguranca.gerir')
    if (!correio?.real) throw new ErroValidacao('O correio ainda não está configurado neste servidor: corra CONFIGURAR-CORREIO no servidor.')
    try {
      await correio.experimentar(req.dados.body.para)
    } catch (e) {
      throw new ErroValidacao(`O servidor de correio recusou: ${String(e.message).slice(0, 300)}`)
    }
    await servicos.auditoria.registar(c, { acao: 'experimentar_correio', colecao: 'correio', alvoTitulo: req.dados.body.para })
    res.json({ enviado: true })
  })
  r.get('/copias', async (req, res) => res.json(await servicos.copiasSeguranca.listar(ctx(req))))
  r.post('/copias', async (req, res) => res.json(await servicos.copiasSeguranca.fazer(ctx(req))))
  r.post('/copias/carregar', async (req, res) => res.json(await servicos.copiasSeguranca.carregar(ctx(req), String(req.query.nome ?? ''), req)))
  r.post('/copias/:nome/restaurar', validar({ params: nomeCopia, body: z.object({ confirmacao: z.string().max(200) }) }), async (req, res) => res.json(await servicos.copiasSeguranca.restaurar(ctx(req), req.dados.params.nome, req.dados.body)))
  r.post('/copias/:nome/ensaiar', validar({ params: nomeCopia }), async (req, res) => res.json(await servicos.copiasSeguranca.ensaiar(ctx(req), req.dados.params.nome)))
  r.get('/copias/:nome', validar({ params: nomeCopia }), async (req, res) => {
    const f = await servicos.copiasSeguranca.ficheiro(ctx(req), req.dados.params.nome)
    res.download(f, req.dados.params.nome, { dotfiles: 'deny' })
  })
  r.get('/monitorizacao', async (req, res) => res.json(await servicos.monitorizacao.painel(ctx(req))))
  r.put('/monitorizacao/sistemas', validar({ body: z.object({ sistemas: z.array(z.object({ id: z.string().max(40).optional(), nome: z.string().max(80), tipo: z.string().max(20), dominio: z.string().max(120), endereco: z.string().max(200) })).max(20) }) }), async (req, res) => res.json(await servicos.monitorizacao.guardarLista(ctx(req), req.dados.body.sistemas)))
  r.post('/seguranca/bloqueios', validar({ body: z.object({ ip: z.string().max(45), horas: z.number().optional(), motivo: z.string().max(300).optional() }) }), async (req, res) => {
    res.status(201).json(await servicos.seguranca.bloquear(ctx(req), req.dados.body, req.ip))
  })
  r.put('/seguranca/protecao', validar({ body: z.object({ nivel: z.string().max(20).optional(), desligados: z.array(z.string().max(30)).max(20).optional(), automatico: z.boolean().optional(), bloquearRobosIA: z.boolean().optional(), confianca: z.array(z.string().max(50)).max(50).optional(), motivo: z.string().max(300).optional() }) }), async (req, res) => {
    res.json(await servicos.seguranca.mudarProtecao(ctx(req), req.dados.body))
  })
  r.post('/seguranca/simular', async (req, res) => res.json(await servicos.seguranca.simularAtaque(ctx(req))))
  r.delete('/seguranca/bloqueios/:ip', validar({ params: z.object({ ip: z.string().max(45) }) }), async (req, res) => {
    await servicos.seguranca.desbloquear(ctx(req), req.dados.params.ip)
    res.status(204).end()
  })

  // ---------- ferramentas externas (LTI 1.3) ----------

  const lti = servicos.ensino.lti
  r.get('/academico/lti', async (req, res) => res.json(await lti.listar(ctx(req), baseUrl(req, config))))
  r.post('/academico/lti', validar({ body: E.ferramentaLti }), async (req, res) => res.status(201).json(await lti.criar(ctx(req), req.dados.body)))
  r.put('/academico/lti/:id', validar({ params: pNumero, body: E.ferramentaLti }), async (req, res) => res.json(await lti.atualizar(ctx(req), req.dados.params.id, req.dados.body)))
  r.delete('/academico/lti/:id', validar({ params: pNumero }), async (req, res) => { await lti.apagar(ctx(req), req.dados.params.id); res.status(204).end() })

  // ---------- mensagens do formulário de contacto ----------

  r.get('/contactos', async (req, res) => res.json(await servicos.contactos.listar(ctx(req))))
  r.get('/contactos/novas', async (req, res) => res.json({ novas: await servicos.contactos.contarNovas(ctx(req)) }))
  r.get('/contactos/:id', validar({ params: pNumero }), async (req, res) => res.json(await servicos.contactos.abrir(ctx(req), req.dados.params.id)))
  r.patch('/contactos/:id', validar({ params: pNumero, body: E.atualizarContacto }), async (req, res) => res.json(await servicos.contactos.atualizar(ctx(req), req.dados.params.id, req.dados.body)))
  r.delete('/contactos/:id', validar({ params: pNumero }), async (req, res) => {
    await servicos.contactos.apagar(ctx(req), req.dados.params.id)
    res.status(204).end()
  })

  // ---------- comentários ----------

  r.get('/comentarios', async (req, res) => res.json(await servicos.interacoes.listarComentarios(ctx(req))))
  r.get('/comentarios/contagem', async (req, res) => res.json({ porRever: await servicos.interacoes.contarPorRever(ctx(req)) }))
  // 1.º passo da aprovação: a equipa de comunicação (aprovado, vai ao Comandante)
  r.post('/comentarios/:id/revisao', validar({ params: pNumero, body: E.decisaoPublicacao }), async (req, res) => {
    res.json(await servicos.interacoes.rever(ctx(req), req.dados.params.id, req.dados.body))
  })

  r.delete('/comentarios/:id', validar({ params: pNumero }), async (req, res) => {
    await servicos.interacoes.apagarComentario(ctx(req), req.dados.params.id)
    res.status(204).end()
  })

  // ---------- gestão académica (Secretaria) ----------
  r.use('/academico', rotasSecretaria({ servicos, config, privados }))
  r.use('/biblioteca', rotasBiblioteca({ servicos, config, privados }))
  r.use('/revista', rotasRevistaPainel({ servicos, config, privados }))
  r.use('/integridade', rotasIntegridade({ servicos, config, privados }))
  r.use('/traducoes', rotasTraducoes({ servicos }))


  // ---------- papéis ----------

  r.get('/papeis', async (req, res) => res.json(await servicos.papeis.listar(ctx(req))))

  r.post('/papeis', validar({ body: E.papel }), async (req, res) => {
    res.status(201).json(await servicos.papeis.criar(ctx(req), req.dados.body))
  })

  r.put('/papeis/:id', validar({ params: pId, body: E.papel }), async (req, res) => {
    await servicos.papeis.editar(ctx(req), req.dados.params.id, req.dados.body)
    res.status(204).end()
  })

  r.delete('/papeis/:id', validar({ params: pId }), async (req, res) => {
    await servicos.papeis.apagar(ctx(req), req.dados.params.id)
    res.status(204).end()
  })

  // ---------- utilizadores ----------

  r.get('/utilizadores', async (req, res) => res.json(await servicos.utilizadores.listar(ctx(req))))

  // os utilizadores a partir do efectivo do Sistema de Pessoal (como lá): a lista e a criação
  r.get('/utilizadores/efectivo', async (req, res) => res.json(await servicos.utilizadores.efectivoDoPessoal(ctx(req))))
  r.get('/utilizadores/efectivo/:id/foto', validar({ params: pNumero }), async (req, res) => {
    const f = await servicos.utilizadores.fotoDoEfectivo(ctx(req), req.dados.params.id)
    if (!f) return res.status(404).json({ erro: 'Sem fotografia.', codigo: 'nao_encontrado' })
    res.set('Cache-Control', 'private, max-age=300').type(f.tipo).send(f.dados)
  })
  r.post('/utilizadores/do-pessoal', validar({ body: z.object({ ref: z.string().regex(/^pessoal-\d{1,9}$/), papel: z.string().max(60) }) }), async (req, res) => {
    res.status(201).json(await servicos.utilizadores.criarDoPessoal(ctx(req), req.dados.body))
  })

  r.post('/utilizadores', validar({ body: E.novoUtilizador }), async (req, res) => {
    res.status(201).json(await servicos.utilizadores.criar(ctx(req), req.dados.body))
  })

  // o Comandante escolhe o que a conta pode fazer (null = as do papel); vale logo
  r.put('/utilizadores/:id/permissoes', validar({ params: pNumero, body: z.object({ permissoes: z.union([z.array(z.string().max(60)).max(200), z.null()]) }) }), async (req, res) => {
    res.json(await servicos.utilizadores.definirPermissoes(ctx(req), req.dados.params.id, req.dados.body.permissoes))
  })

  r.put('/utilizadores/:id', validar({ params: pNumero, body: E.editarUtilizador }), async (req, res) => {
    res.json(await servicos.utilizadores.editar(ctx(req), req.dados.params.id, req.dados.body))
  })

  // ---------- atividades ----------

  r.get('/atividades', validar({ query: E.filtrosAtividades }), async (req, res) => {
    res.json(await servicos.auditoria.listar(ctx(req), req.dados.query))
  })
  r.get('/acontecimentos', validar({ query: z.object({ dias: z.coerce.number().int().min(1).max(90).default(7).catch(7) }) }), async (req, res) => {
    res.json(await servicos.auditoria.acontecimentos(ctx(req), { dias: req.dados.query.dias }))
  })

  // quem exportou que tabela (Excel ou PDF), com quantas linhas e com que filtro
  r.post('/exportacao', validar({ body: E.exportacao }), async (req, res) => {
    const { tabela, formato, linhas, filtro } = req.dados.body
    await servicos.auditoria.registar(ctx(req), { acao: 'exportar_tabela', alvoTitulo: tabela, detalhes: `${formato === 'pdf' ? 'PDF' : 'Excel'} · ${linhas} linha(s)${filtro ? ` · ${filtro}` : ''}` })
    res.status(204).end()
  })

  return r
}
