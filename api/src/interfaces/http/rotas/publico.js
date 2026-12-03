import { Router } from 'express'
import { z } from 'zod'
import { limitar } from '../middlewares/limites.js'
import { fluxoEventos } from '../../../aplicacao/tempoReal.js'
import { validar } from '../middlewares/validar.js'
import { absolutizar, baseUrl } from '../apresentacao.js'
import * as E from '../esquemas.js'
import { provaRobo } from '../middlewares/provaRobo.js'
import { receberFicheiro } from '../middlewares/ficheirosPrivados.js'

const pItem = z.object({ colecao: z.string().max(40), id: E.id })
const pBanner = z.object({ id: E.id })

// Rotas do site público: /api/publico/…
export function rotasPublicas({ servicos, config, cache, privados = null }) {
  const r = Router()
  const L = config.limites
  r.use(limitar(L.publico))

  // calendário assinado (iCal): o endereço secreto substitui a sessão
  r.get('/calendario/:token', validar({ params: z.object({ token: z.string().max(80) }) }), async (req, res) => {
    const ics = await servicos.ensino.calendario.ical(req.dados.params.token.replace(/\.ics$/, ''))
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="esg.ics"', 'Cache-Control': 'private, max-age=900' }).send(ics)
  })
  // verificação pública de um certificado do portal pelo código
  r.get('/certificados/:codigo', validar({ params: z.object({ codigo: z.string().max(40) }) }), async (req, res) => res.json(await servicos.ensino.progresso.verificarCertificado(req.dados.params.codigo)))

  // todo o conteúdo do site num só pedido (o site é pequeno e assim abre mais depressa)
  r.get('/conteudo', async (req, res) => {
    const base = baseUrl(req, config)
    const montar = async () => JSON.stringify(absolutizar({
      paginas: await servicos.paginas.todas(),
      traducoes: await servicos.traducoes.publicas(),
      estatisticas: await servicos.interacoes.contagens(),
      ...(await servicos.conteudos.todosPublicados()),
    }, base))
    const json = cache ? await cache.obter(base, montar) : await montar()
    res.set({ 'Cache-Control': 'no-cache', 'Content-Type': 'application/json; charset=utf-8' }).send(json)
  })

  // destaques e actividades realizadas (eventos já passados; notícias em destaque, recentes ou com vídeo), para o Portal
  r.get('/videos-curtos', async (req, res) => {
    const todos = await servicos.conteudos.todosPublicados()
    const hoje = new Date().toISOString().slice(0, 10)
    const media = (l = []) => l.filter((b) => ['imagem', 'galeria', 'video'].includes(b?.tipo))
    const temVideo = (x) => x.videosCurtos?.length || media(x.conteudo).some((b) => b.tipo === 'video' && b.src)
    const resumir = (x, chave) => ({ [chave]: x[chave], titulo: x.titulo, categoria: x.categoria, data: x.data, capa: x.capa, resumo: x.resumo, videosCurtos: x.videosCurtos, nosDestaques: x.nosDestaques, conteudo: media(x.conteudo) })
    const eventos = [
      ...(todos.eventos || []).filter((e) => e.data && e.data <= hoje).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 15),
      ...(todos.eventos || []).filter((e) => e.nosDestaques === 'sempre' && !(e.data && e.data <= hoje)),
    ]
    res.set('Cache-Control', 'public, max-age=300').json(absolutizar({
      eventos: eventos.map((e) => resumir(e, 'id')),
      noticias: [...(todos.noticias || [])].sort((a, b) => (b.data || '').localeCompare(a.data || ''))
        .filter((n, i) => i < 6 || n.destaque || n.nosDestaques === 'sempre' || temVideo(n)).map((n) => ({ ...resumir(n, 'slug'), destaque: n.destaque })),
    }, baseUrl(req, config)))
  })

  r.get('/interacoes/:colecao/:id', validar({ params: pItem, query: E.consultaVisitante }), async (req, res) => {
    const { colecao, id } = req.dados.params
    res.json(await servicos.interacoes.resumo(colecao, id, req.dados.query.visitante))
  })

  r.post('/interacoes/:colecao/:id/visualizacao', validar({ params: pItem, body: E.corpoVisitante }), async (req, res) => {
    const { colecao, id } = req.dados.params
    await servicos.interacoes.registarVisualizacao(colecao, id, req.dados.body.visitante, req.ip)
    res.status(204).end()
  })

  r.post('/interacoes/:colecao/:id/gosto', limitar(L.gosto), validar({ params: pItem, body: E.corpoVisitante }), async (req, res) => {
    const { colecao, id } = req.dados.params
    res.json(await servicos.interacoes.alternarGosto(colecao, id, req.dados.body.visitante))
  })

  r.post(
    '/interacoes/:colecao/:id/comentarios',
    limitar(L.comentario, { mensagem: 'Está a comentar demasiado depressa. Aguarde um minuto.' }),
    validar({ params: pItem, body: E.comentario }),
    async (req, res) => {
      const { colecao, id } = req.dados.params
      if (req.dados.body.website) return res.status(204).end() // campo escondido: só robôs o preenchem
      res.status(201).json(await servicos.interacoes.comentar(colecao, id, req.dados.body, req.ip))
    },
  )


  // avisos instantâneos: um comentário aprovado aparece logo a quem está a ler a notícia
  r.get('/eventos', (req, res) => fluxoEventos(req, res, (enviar) => servicos.tempoReal.ouvir('publico', enviar)))

  /*
    Visitas à biblioteca marcadas no site (sem conta): o horário e as horas livres de um dia, o pedido (com «não sou
    robô», o campo escondido para robôs e poucos pedidos por endereço), e a consulta e o cancelamento pelo código.
  */
  const robo = provaRobo({ config, servicos })
  const ag = servicos.biblioteca.agendamentos
  r.get('/biblioteca/desafio', limitar(L.contacto), robo.desafio)
  r.get('/biblioteca/espaco', async (req, res) => res.json(await servicos.biblioteca.leitura.espacoPortal()))
  // o catálogo público (só as obras autorizadas pelo Comandante; sem quem as tem) e o calendário do mês
  r.get('/biblioteca/catalogo', validar({ query: z.object({ q: z.string().max(200).default(''), classe: z.string().max(10).default(''), tipo: z.string().max(20).default(''), idioma: z.string().max(10).default(''), decada: z.string().max(4).default(''), disponivel: z.enum(['1', '0', '']).default('').transform((v) => v === '1'), ordem: z.enum(['titulo', 'autor', 'ano', 'novidades']).default('titulo'), pagina: z.coerce.number().int().min(1).max(10_000).default(1) }) }), async (req, res) => res.json(await servicos.biblioteca.catalogo.catalogoPublico(req.dados.query)))
  r.get('/biblioteca/catalogo/:id', validar({ params: z.object({ id: E.idNumerico }) }), async (req, res) => res.json(await servicos.biblioteca.catalogo.obraPublica(req.dados.params.id)))
  r.get('/biblioteca/mes', validar({ query: z.object({ mes: z.string().max(7) }) }), async (req, res) => res.json(await ag.mes(req.dados.query.mes)))
  r.get('/biblioteca/disponibilidade', validar({ query: z.object({ data: z.string().max(10) }) }), async (req, res) => res.json(await ag.disponibilidade(req.dados.query.data)))
  // o pedido vem em JSON ou, com a credencial do estudante, em formulário (os livros e a prova vêm então em texto JSON)
  const credencial = privados ? receberFicheiro({ privados, config }) : (req, res, next) => next()
  const jsonDosCampos = (req, res, next) => {
    for (const k of ['livros', 'prova']) if (typeof req.body?.[k] === 'string') { try { req.body[k] = JSON.parse(req.body[k]) } catch { delete req.body[k] } }
    next()
  }
  // quem já visitou: com o BI, o nome e a instituição da última visita (o telefone e o e-mail escondidos)
  r.get('/biblioteca/visitante', limitar(L.contacto), validar({ query: z.object({ documento: z.string().max(40) }) }), async (req, res) => res.set('Cache-Control', 'no-store').json(await ag.visitante(req.dados.query.documento)))
  r.post('/biblioteca/agendamentos', limitar(L.agendamento, { mensagem: 'Já fez vários pedidos. Aguarde um pouco ou contacte a biblioteca.' }), credencial, jsonDosCampos, robo.exigir,
    validar({ body: z.object({ tipo: z.string().max(20).optional(), nome: z.string().max(200), documento: z.string().max(60), instituicao: z.string().max(200).optional(), email: z.string().max(200).optional(), contacto: z.string().max(40), data: z.string().max(10), hora: z.string().max(5), pessoas: z.coerce.number().int(), motivo: z.string().max(600), livros: z.array(z.object({ obraId: z.coerce.number().int().positive().optional(), titulo: z.string().max(250).optional() })).max(10).optional(), website: z.string().max(200).optional(), prova: z.any().optional() }) }),
    async (req, res) => {
      if (req.dados.body.website) { if (req.ficheiro) privados?.apagar(req.ficheiro.caminho); return res.status(201).json({ ok: true }) } // campo escondido: só robôs o preenchem
      res.status(201).json(await ag.agendar(req.dados.body, req.ficheiro ?? null))
    })
  const pCodigo = z.object({ codigo: z.string().max(12) })
  r.get('/biblioteca/agendamentos/:codigo', limitar(L.contacto), validar({ params: pCodigo }), async (req, res) => res.json(await ag.consultar(req.dados.params.codigo)))
  r.post('/biblioteca/agendamentos/:codigo/cancelar', limitar(L.contacto), validar({ params: pCodigo }), async (req, res) => res.json(await ag.cancelar(req.dados.params.codigo)))

  // formulário de contacto do site
  r.post(
    '/contactos',
    limitar(L.contacto, { mensagem: 'Já enviou várias mensagens. Aguarde alguns minutos.' }),
    validar({ body: E.contacto }),
    async (req, res) => {
      if (req.dados.body.website) return res.status(201).json({ ok: true }) // campo escondido: só robôs o preenchem
      res.status(201).json(await servicos.contactos.enviar(req.dados.body))
      servicos.tempoReal.avisar('painel', { tipo: 'contactos' })
    },
  )

  r.post('/visita', limitar(L.visita), validar({ body: E.visita }), async (req, res) => {
    await servicos.estatisticas.registarVisita(req.dados.body, { agente: req.get('user-agent') || '', origemPedido: req.get('origin') })
    res.status(204).end()
  })

  r.post('/publicidade/:id/impressao', limitar(L.impressao), validar({ params: pBanner }), async (req, res) => {
    await servicos.estatisticas.contarBanner(req.dados.params.id, 'impressao')
    res.status(204).end()
  })

  r.post('/publicidade/:id/clique', limitar(L.clique), validar({ params: pBanner }), async (req, res) => {
    await servicos.estatisticas.contarBanner(req.dados.params.id, 'clique')
    res.status(204).end()
  })

  return r
}
