import { Router } from 'express'
import { z } from 'zod'
import { validar } from '../middlewares/validar.js'
import { enviarFicheiro, receberFicheiro } from '../middlewares/ficheirosPrivados.js'
import { ErroValidacao } from '../../../dominio/comum/erros.js'
import * as E from '../esquemas.js'

const pId = z.object({ id: E.idNumerico })
const curto = (n) => z.string().max(n).optional()
// os campos de um texto (chegam em multipart: os autores vêm em JSON)
const camposTexto = z.object({
  tipo: curto(30), titulo: curto(300), resumo: curto(40_000), palavras: curto(300), lingua: curto(5), seccaoId: z.coerce.number().int().optional(),
  autores: z.string().max(20000).optional(), instituicao: curto(200), contactoNome: curto(150), contactoEmail: curto(200), notas: curto(2000), origem: curto(20),
  // armadilha para robôs: um campo escondido que as pessoas deixam vazio
  site: z.string().max(0, 'Pedido recusado.').optional(),
})
const lerAutores = (t) => { try { const v = JSON.parse(t || '[]'); return Array.isArray(v) ? v : [] } catch { throw new ErroValidacao('Autores mal formados.', { campo: 'autores' }) } }

// o painel da revista: /api/admin/revista/… (já autenticado)
export function rotasRevistaPainel({ servicos, config, privados }) {
  const r = Router()
  const s = servicos.revista
  const ctx = (req) => req.contexto
  const ficheiro = privados ? receberFicheiro({ privados, config }) : (req, res, next) => next()

  r.get('/resumo', async (req, res) => res.json(await s.resumo(ctx(req))))
  r.get('/configuracao', async (req, res) => res.json(await s.configuracao(ctx(req))))
  r.put('/configuracao', validar({ body: z.record(z.string().max(40), z.unknown()) }), async (req, res) => res.json(await s.guardarConfiguracao(ctx(req), req.dados.body)))
  r.post('/configuracao/testar-email', validar({ body: z.object({ para: z.string().max(200) }) }), async (req, res) => res.json(await s.testarEmail(ctx(req), req.dados.body.para)))
  r.get('/equipa', async (req, res) => res.json(await s.equipa(ctx(req))))

  const seccao = z.object({ nome: z.record(z.string().max(5), z.string().max(80)).optional(), cor: curto(7), ativa: z.boolean().optional(), ordem: z.number().int().optional(), tipos: z.array(z.string().max(30)).max(20).optional() })
  r.get('/seccoes', async (req, res) => res.json(await s.seccoes(ctx(req))))
  // os tipos de peça (artigo, entrevista, recensão…): mudam-se como as secções
  r.get('/tipos', async (req, res) => res.json(await s.tipos()))
  r.put('/tipos', validar({ body: z.object({ tipos: z.array(z.object({ chave: z.string().max(40).optional(), nome: z.string().max(80) })).max(40) }) }), async (req, res) => res.json(await s.guardarTipos(ctx(req), req.dados.body.tipos)))
  r.post('/seccoes', validar({ body: seccao }), async (req, res) => res.status(201).json(await s.guardarSeccao(ctx(req), null, req.dados.body)))
  r.put('/seccoes/ordem', validar({ body: z.object({ ids: z.array(E.idNumerico).max(100) }) }), async (req, res) => res.json(await s.ordenarSeccoes(ctx(req), req.dados.body.ids)))
  r.put('/seccoes/:id', validar({ params: pId, body: seccao }), async (req, res) => res.json(await s.guardarSeccao(ctx(req), req.dados.params.id, req.dados.body)))
  r.delete('/seccoes/:id', validar({ params: pId }), async (req, res) => res.json(await s.apagarSeccao(ctx(req), req.dados.params.id)))

  r.get('/textos', validar({ query: z.object({ estado: z.string().max(20).default(''), q: z.string().max(100).default('') }) }), async (req, res) => res.json(await s.listar(ctx(req), req.dados.query)))
  // a secretaria regista o texto que chegou por e-mail (ou entregue em mão)
  r.post('/textos', ficheiro, validar({ body: camposTexto }), async (req, res) => res.status(201).json(await s.receber(ctx(req), { ...req.dados.body, autores: lerAutores(req.dados.body.autores) }, req.ficheiro)))
  r.get('/textos/:id', validar({ params: pId }), async (req, res) => res.json(await s.ficha(ctx(req), req.dados.params.id)))
  r.put('/textos/:id', validar({ params: pId, body: z.object({ titulo: curto(300), tipo: curto(30), seccaoId: z.number().int().nullable().optional(), notas: curto(4000) }) }), async (req, res) => res.json(await s.editar(ctx(req), req.dados.params.id, req.dados.body)))
  r.get('/textos/:id/ficheiros/:ficheiro', validar({ params: z.object({ id: E.idNumerico, ficheiro: E.idNumerico }) }), async (req, res) => enviarFicheiro(req, res, await s.ficheiro(ctx(req), req.dados.params.id, req.dados.params.ficheiro)))
  r.post('/textos/:id/encaminhar', validar({ params: pId, body: z.object({ acao: z.enum(['avaliar', 'decisao', 'recusar']), avaliadores: z.array(E.idNumerico).max(10).optional(), prazo: z.string().max(10).nullable().optional(), motivo: curto(2000) }) }), async (req, res) => res.json(await s.encaminhar(ctx(req), req.dados.params.id, req.dados.body)))
  r.delete('/textos/:id/avaliacoes/:avaliacao', validar({ params: z.object({ id: E.idNumerico, avaliacao: E.idNumerico }) }), async (req, res) => res.json(await s.tirarAvaliador(ctx(req), req.dados.params.id, req.dados.params.avaliacao)))
  r.post('/textos/:id/decisao', validar({ params: pId, body: z.object({ decisao: z.enum(['aprovar', 'correcoes', 'recusar']), motivo: curto(4000) }) }), async (req, res) => res.json(await s.decidir(ctx(req), req.dados.params.id, req.dados.body)))

  r.get('/avaliacoes', async (req, res) => res.json(await s.minhasAvaliacoes(ctx(req))))
  r.get('/avaliacoes/:id', validar({ params: pId }), async (req, res) => res.json(await s.avaliacao(ctx(req), req.dados.params.id)))
  r.post('/avaliacoes/:id', validar({ params: pId, body: z.object({ parecer: z.enum(['aceitar', 'correcoes', 'recusar']).optional(), paraAutor: curto(8000), paraEditor: curto(4000), recusar: z.boolean().optional() }) }), async (req, res) => res.json(await s.entregarParecer(ctx(req), req.dados.params.id, req.dados.body)))
  // a montagem dos números
  const nm = servicos.revistaNumeros
  const lingua = z.object({ id: E.idNumerico, lingua: z.string().max(5) })
  r.get('/textos/:id/paginacao', validar({ params: pId }), async (req, res) => res.json(await nm.paginacao(ctx(req), req.dados.params.id)))
  r.post('/textos/:id/extrair', validar({ params: pId }), async (req, res) => res.json(await nm.extrair(ctx(req), req.dados.params.id)))
  r.put('/textos/:id/paginacao/:lingua', validar({ params: lingua, body: z.object({ titulo: curto(300), resumo: curto(4000), texto: z.string().max(400_000).optional() }) }), async (req, res) => res.json(await nm.guardarPaginacao(ctx(req), req.dados.params.id, req.dados.params.lingua, req.dados.body)))
  r.get('/textos/:id/imagens/:nome', validar({ params: z.object({ id: E.idNumerico, nome: z.string().regex(/^imagem\d+\.\w{3,4}$/) }) }), async (req, res) => enviarFicheiro(req, res, await nm.imagem(ctx(req), req.dados.params.id, req.dados.params.nome)))
  r.get('/numeros', async (req, res) => res.json(await nm.listar(ctx(req))))
  r.get('/numeros-disponiveis', async (req, res) => res.json(await nm.disponiveis(ctx(req))))
  const numero = z.object({ numero: z.coerce.number().int().optional(), data: curto(7), titulo: curto(200), capaTitulo: curto(200), capaTexto: curto(400), editorial: z.record(z.string().max(5), z.object({ titulo: curto(200), texto: z.string().max(20_000).optional(), assina: curto(300) })).optional() })
  r.post('/numeros', validar({ body: numero }), async (req, res) => res.status(201).json(await nm.guardar(ctx(req), null, req.dados.body)))
  r.get('/numeros/:id', validar({ params: pId }), async (req, res) => res.json(await nm.numero(ctx(req), req.dados.params.id)))
  r.put('/numeros/:id', validar({ params: pId, body: numero }), async (req, res) => res.json(await nm.guardar(ctx(req), req.dados.params.id, req.dados.body)))
  r.delete('/numeros/:id', validar({ params: pId }), async (req, res) => { await nm.apagar(ctx(req), req.dados.params.id); res.status(204).end() })
  r.put('/numeros/:id/capa', ficheiro, validar({ params: pId }), async (req, res) => res.json(await nm.capa(ctx(req), req.dados.params.id, req.ficheiro)))
  r.get('/numeros/:id/capa', validar({ params: pId }), async (req, res) => enviarFicheiro(req, res, await nm.ficheiroCapa(ctx(req), req.dados.params.id)))
  r.put('/numeros/:id/textos', validar({ params: pId, body: z.object({ ids: z.array(E.idNumerico).max(80) }) }), async (req, res) => res.json(await nm.definirTextos(ctx(req), req.dados.params.id, req.dados.body.ids)))
  r.get('/numeros/:id/montagem/:lingua', validar({ params: lingua }), async (req, res) => res.json(await nm.montagem(ctx(req), req.dados.params.id, req.dados.params.lingua)))
  r.put('/numeros/:id/sumario/:lingua', validar({ params: lingua, body: z.object({ linhas: z.array(z.object({ titulo: curto(300), autor: curto(300), pagina: z.number().int().min(0).max(999), seccao: curto(100) })).max(200), fechar: z.boolean().optional() }) }), async (req, res) => res.json(await nm.guardarSumario(ctx(req), req.dados.params.id, req.dados.params.lingua, req.dados.body)))
  r.put('/numeros/:id/pdf/:lingua', ficheiro, validar({ params: lingua }), async (req, res) => res.json(await nm.guardarPdf(ctx(req), req.dados.params.id, req.dados.params.lingua, req.ficheiro)))
  r.delete('/numeros/:id/pdf/:lingua', validar({ params: lingua }), async (req, res) => res.json(await nm.guardarPdf(ctx(req), req.dados.params.id, req.dados.params.lingua, null)))
  r.post('/numeros/:id/reabrir', validar({ params: pId }), async (req, res) => res.json(await nm.reabrir(ctx(req), req.dados.params.id)))
  return r
}

// a página pública da revista: /api/revista/… (sem sessão) — enviar um texto, ver o estado, enviar a versão corrigida
export function rotasRevistaPublicas({ servicos, config, privados }) {
  const r = Router()
  const s = servicos.revista
  const quem = (req) => ({ actor: null, ip: req.ip, agente: req.get('user-agent') ?? '' })
  const ficheiro = privados ? receberFicheiro({ privados, config }) : (req, res, next) => next()
  r.get('/info', async (req, res) => res.json(await s.infoPublica()))
  r.post('/enviar', ficheiro, validar({ body: camposTexto }), async (req, res) => res.status(201).json(await s.receber(quem(req), { ...req.dados.body, autores: lerAutores(req.dados.body.autores) }, req.ficheiro)))
  r.post('/estado', validar({ body: z.object({ codigo: z.string().max(30), email: z.string().max(200) }) }), async (req, res) => res.json(await s.estadoParaAutor(req.dados.body)))
  // os números publicados (o site mostra-os: a capa, o sumário e o PDF)
  const nm = servicos.revistaNumeros
  const ling = z.object({ lingua: z.string().max(5).optional() })
  r.get('/numeros', validar({ query: ling }), async (req, res) => { res.set('Cache-Control', 'public, max-age=300'); res.json(await nm.publicados(req.dados.query.lingua)) })
  r.get('/numeros/:id/capa', validar({ params: pId }), async (req, res) => enviarFicheiro(req, res, await nm.ficheiroPublico(req.dados.params.id, 'capa'), { soLeitura: true }))
  r.get('/numeros/:id/pdf', validar({ params: pId, query: ling }), async (req, res) => enviarFicheiro(req, res, await nm.ficheiroPublico(req.dados.params.id, 'pdf', req.dados.query.lingua), { soLeitura: req.query.descarregar !== '1' }))
  r.post('/corrigir', ficheiro, validar({ body: z.object({ codigo: z.string().max(30), email: z.string().max(200), nota: curto(1500) }) }), async (req, res) => res.json(await s.corrigir(req.dados.body, req.ficheiro)))
  return r
}
