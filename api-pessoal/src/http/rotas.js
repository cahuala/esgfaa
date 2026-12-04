import fs from 'node:fs'
import path from 'node:path'
import { DIFICULDADE, ProvasUsadas, criarDesafio, verificarProva } from '../dominio/seguranca/robo.js'
import crypto from 'node:crypto'
import express from 'express'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import * as E from './esquemas.js'
import { autenticar, validar } from './middlewares.js'
import { invalido, semPermissao } from '../erros.js'
import { AREAS, MODELOS, podeNaRota } from '../dominio/seguranca/areas.js'
import { exigir, PAPEIS } from '../aplicacao/sessao.js'
import { referencias } from '../dominio/pessoal/referencias.js'
import { origemDe } from '../dominio/pessoal/ficha.js'
import { TIPOS_DOCUMENTO, ESTADOS_PROCESSO } from '../aplicacao/processos.js'
import { TIPOS_EXTRACTO } from '../aplicacao/extractos.js'
import { TIPOS_UNIDADE } from '../aplicacao/organica.js'
import { DECISOES_DESPACHO, CLASSIFICACOES, SENTIDOS, TIPOS_EXPEDIENTE } from '../aplicacao/expediente.js'
import { EVENTOS_MANUAIS, TIPOS_EVENTO } from '../aplicacao/pessoas.js'
import { DESPACHOS_PROPOSTA, ESTADOS_PROPOSTA, TIPOS_PROPOSTA } from '../aplicacao/propostas.js'
import { NOMES_LICENCA } from '../aplicacao/licencas.js'
import { TIPOS_AUSENCIA } from '../aplicacao/ausencias.js'
import { sessaoEmCookie } from './sessaoCookie.js'
import { fluxoEventos } from '../aplicacao/tempoReal.js'
import { COOKIE_PESSOAL } from './middlewares.js'

// assinaturas dos formatos de imagem aceites para a fotografia
const IMAGENS = [['jpg', [0xff, 0xd8, 0xff]], ['png', [0x89, 0x50, 0x4e, 0x47]], ['webp', [0x52, 0x49, 0x46, 0x46]]]
const tipoImagem = (b) => IMAGENS.find(([, m]) => m.every((x, i) => b[i] === x))?.[0]

export function rotas({ servicos: s, config }) {
  const r = express.Router()
  const u = (req) => req.utilizador
  r.use(sessaoEmCookie({ nome: COOKIE_PESSOAL, caminho: '/api', caminhos: ['/entrar', '/mudar-senha'], seguro: config.producao }))
  const ip = (req) => req.ip

  // entrar: no máximo 60 pedidos por minuto por endereço (o pessoal da Escola sai pelo mesmo IP; cada conta bloqueia-se à parte)
  const limiteEntrar = rateLimit({ windowMs: 60_000, limit: config.teste ? 1000 : 60, standardHeaders: 'draft-7', legacyHeaders: false, message: { erro: 'Demasiadas tentativas. Aguarde um minuto.', codigo: 'demasiados_pedidos' } })
  // «Não sou um robô»: o navegador resolve um desafio antes de entrar (mais difícil para quem já errou)
  const provasUsadas = new ProvasUsadas()
  const falhas = new Map() // ip -> [instantes das palavras-passe erradas]
  const suspeito = (x) => (falhas.get(x) || []).filter((t) => t > Date.now() - 5 * 60_000).length >= 3
  r.get('/desafio', limiteEntrar, (req, res) => res.set('Cache-Control', 'no-store').json({ ativo: config.verificarRobo, ...(config.verificarRobo ? criarDesafio(config.segredoJwt, { maximo: suspeito(ip(req)) ? DIFICULDADE.suspeito : DIFICULDADE.normal }) : {}) }))
  const exigirProva = (req, res, next) => (!config.verificarRobo || verificarProva(config.segredoJwt, req.body?.prova, provasUsadas) ? next() : res.status(400).json({ erro: 'Confirme que não é um robô e tente outra vez.', codigo: 'prova_robo' }))
  r.post('/entrar', limiteEntrar, exigirProva, validar({ body: E.entrar }), async (req, res) => {
    try {
      res.json(await s.sessao.entrar(req.dados.body, ip(req), req.get('user-agent')))
    } catch (e) {
      if (e.codigo !== 'codigo_2fa') falhas.set(ip(req), [...(falhas.get(ip(req)) || []).slice(-20), Date.now()])
      throw e
    }
  })

  r.use(autenticar(s.sessao))
  // cada pedido só passa se a conta tiver o ecrã (área) dele: ver nas leituras, alterar nas escritas
  r.use((req, res, next) => (podeNaRota(u(req), req.method, req.path) ? next() : next(semPermissao())))
  // depois de uma gravação bem-sucedida, o painel volta a calcular os números e as páginas abertas atualizam-se
  r.use((req, res, next) => {
    if (req.method !== 'GET') {
      res.on('finish', () => {
        if (res.statusCode >= 400) return
        s.painel.esquecer()
        s.tempoReal.avisar('pessoal', { tipo: 'atualizar' })
      })
    }
    next()
  })
  // avisos instantâneos (mensagens, despachos, avisos): a página volta a pedir o que mudou
  r.get('/eventos', (req, res) => fluxoEventos(req, res, (enviar) => s.tempoReal.ouvir('pessoal', enviar, { conta: u(req).id })))
  r.get('/eu', async (req, res) => res.json(await s.sessao.eu(u(req))))
  // avisos no telemóvel e no computador (cada conta, nos seus aparelhos)
  const subscricao = z.object({ endpoint: z.string().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }), aparelho: z.string().max(80).optional() }).passthrough()
  r.get('/eu/aparelhos', async (req, res) => res.json(await s.avisosAparelhos.estado(u(req))))
  r.get('/eu/aparelhos/chave', async (req, res) => res.json(s.avisosAparelhos.chave()))
  r.post('/eu/aparelhos/subscricao', validar({ body: subscricao }), async (req, res) => res.json(await s.avisosAparelhos.subscrever(u(req), req.dados.body)))
  r.delete('/eu/aparelhos/subscricao', validar({ body: z.object({ endpoint: z.string().max(1000) }) }), async (req, res) => res.json(await s.avisosAparelhos.cancelar(u(req), req.dados.body)))
  r.post('/eu/aparelhos/experimentar', async (req, res) => res.json(await s.avisosAparelhos.experimentar(u(req))))
  // verificação em dois passos (aplicação de autenticação)
  r.get('/eu/2fa', async (req, res) => res.json(await s.doisFatores.estado(u(req))))
  r.post('/eu/2fa/iniciar', async (req, res) => res.json(await s.doisFatores.iniciar(u(req))))
  r.post('/eu/2fa/confirmar', validar({ body: E.codigo2fa }), async (req, res) => res.json(await s.doisFatores.confirmar(u(req), req.dados.body)))
  r.post('/eu/2fa/codigos', validar({ body: E.codigo2fa }), async (req, res) => res.json(await s.doisFatores.novosCodigos(u(req), req.dados.body)))
  r.post('/eu/2fa/desligar', validar({ body: E.desligar2fa }), async (req, res) => res.json(await s.doisFatores.desligar(u(req), req.dados.body, (senha) => s.sessao.cifra.verificar(senha, u(req).senha))))
  r.post('/mudar-senha', validar({ body: E.mudarSenha }), async (req, res) => res.json(await s.sessao.mudarSenha(u(req), req.dados.body, ip(req), req.get('user-agent'))))
  r.post('/sair', async (req, res) => { await s.sessao.sair(u(req)); res.status(204).end() })
  // as sessões abertas da conta (este e outros computadores)
  r.get('/eu/sessoes', async (req, res) => res.json(await s.sessao.sessoes(u(req))))
  r.post('/eu/sessoes/terminar-outras', async (req, res) => res.json(await s.sessao.terminarOutras(u(req))))
  r.delete('/eu/sessoes/:id', validar({ params: z.object({ id: z.string().uuid() }) }), async (req, res) => { await s.sessao.terminarSessao(u(req), req.dados.params.id); res.status(204).end() })
  // protecção de dados pessoais (Lei n.º 22/11)
  r.get('/eu/privacidade', (req, res) => res.json(s.privacidade.aviso(u(req))))
  r.post('/eu/privacidade', async (req, res) => res.json(await s.privacidade.aceitar(u(req))))
  r.get('/eu/dados', async (req, res) => { res.set('Content-Disposition', 'attachment; filename="os-meus-dados.json"'); res.json(await s.privacidade.meusDados(u(req))) })
  r.get('/eu/pedidos-dados', async (req, res) => res.json(await s.privacidade.meusPedidos(u(req))))
  r.post('/eu/pedidos-dados', validar({ body: z.object({ tipo: z.string().max(20), texto: z.string().max(3000) }) }), async (req, res) => res.status(201).json(await s.privacidade.pedir(u(req), req.dados.body)))
  r.get('/privacidade/pedidos', async (req, res) => res.json(await s.privacidade.listar(u(req))))
  r.put('/privacidade/pedidos/:id', validar({ params: E.pId, body: z.object({ estado: z.string().max(20), resposta: z.string().max(3000) }) }), async (req, res) => res.json(await s.privacidade.responder(u(req), req.dados.params.id, req.dados.body)))
  // as tabelas fixas e, por cima, as listas que se mudam em Configurações
  r.get('/referencias', async (req, res) => res.json({ ...referencias(), papeis: PAPEIS, areas: AREAS, modelosAreas: MODELOS, tiposEvento: TIPOS_EVENTO, eventosManuais: EVENTOS_MANUAIS, tiposProposta: TIPOS_PROPOSTA, estadosProposta: ESTADOS_PROPOSTA, tiposLicenca: NOMES_LICENCA, tiposAusencia: TIPOS_AUSENCIA, tiposDocumento: TIPOS_DOCUMENTO, estadosProcesso: ESTADOS_PROCESSO, tiposExtracto: TIPOS_EXTRACTO, tiposUnidade: TIPOS_UNIDADE, tiposExpediente: TIPOS_EXPEDIENTE, classificacoes: CLASSIFICACOES, sentidos: SENTIDOS, decisoesDespacho: DECISOES_DESPACHO, ...(await s.listas.todas()) }))
  // Configurações › Listas do sistema
  r.get('/listas', async (req, res) => res.json(await s.listas.listar(u(req))))
  r.put('/listas/:id', validar({ params: z.object({ id: z.string().max(40) }), body: z.object({ valor: z.union([z.array(z.string().max(200)).max(300), z.record(z.string().max(40), z.string().max(200))]) }) }), async (req, res) => res.json(await s.listas.guardar(u(req), req.dados.params.id, req.dados.body.valor)))
  r.post('/listas/:id/repor', validar({ params: z.object({ id: z.string().max(40) }) }), async (req, res) => res.json(await s.listas.repor(u(req), req.dados.params.id)))

  r.get('/painel', async (req, res) => res.json(await s.painel.resumo(u(req))))

  // fichas
  r.get('/pessoas', validar({ query: E.filtrosPessoas }), async (req, res) => res.json(await s.pessoas.listar(u(req), req.dados.query)))
  r.post('/pessoas', validar({ body: E.pessoa }), async (req, res) => res.status(201).json(await s.pessoas.criar(u(req), req.dados.body)))
  r.get('/pessoas/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.pessoas.perfil(u(req), req.dados.params.id)))
  // «nada consta» da Biblioteca: os livros que a pessoa ainda tem (antes da saída, da transferência, da reserva)
  r.get('/pessoas/:id/nada-consta', validar({ params: E.pId }), async (req, res) => res.json(await s.consultaFichas.nadaConsta(u(req), req.dados.params.id)))
  r.put('/pessoas/:id', validar({ params: E.pId, body: E.editarPessoa }), async (req, res) => res.json(await s.pessoas.editar(u(req), req.dados.params.id, req.dados.body)))
  r.post('/pessoas/:id/cursos', validar({ params: E.pId, body: E.curso }), async (req, res) => res.status(201).json(await s.pessoas.guardarCurso(u(req), req.dados.params.id, null, req.dados.body)))
  r.put('/pessoas/:id/cursos/:sub', validar({ params: E.pIdSub, body: E.curso }), async (req, res) => res.json(await s.pessoas.guardarCurso(u(req), req.dados.params.id, req.dados.params.sub, req.dados.body)))
  r.delete('/pessoas/:id/cursos/:sub', validar({ params: E.pIdSub }), async (req, res) => { await s.pessoas.removerCurso(u(req), req.dados.params.id, req.dados.params.sub); res.status(204).end() })
  r.post('/pessoas/:id/eventos', validar({ params: E.pId, body: E.evento }), async (req, res) => res.status(201).json(await s.pessoas.adicionarEvento(u(req), req.dados.params.id, req.dados.body)))
  r.delete('/pessoas/:id/eventos/:sub', validar({ params: E.pIdSub }), async (req, res) => { await s.pessoas.removerEvento(u(req), req.dados.params.id, req.dados.params.sub); res.status(204).end() })
  r.post('/pessoas/:id/graduacoes/:sub/terminar', validar({ params: E.pIdSub, body: E.fimGraduacao }), async (req, res) => { await s.pessoas.terminarGraduacao(u(req), req.dados.params.id, req.dados.params.sub, req.dados.body); res.status(204).end() })

  // fotografia: guardada fora de qualquer pasta pública, só se vê com sessão
  fs.mkdirSync(config.pastaFotos, { recursive: true })
  const envio = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxFoto, files: 1 } })
  r.put('/pessoas/:id/foto', validar({ params: E.pId }), envio.single('foto'), async (req, res) => {
    exigir(u(req), 'editar')
    const ext = req.file && tipoImagem(req.file.buffer)
    if (!ext) throw invalido('Envie uma fotografia JPG, PNG ou WEBP.', 'foto')
    const nome = `${crypto.randomUUID()}.${ext}`
    await fs.promises.writeFile(path.join(config.pastaFotos, nome), req.file.buffer)
    const antiga = await s.pessoas.guardarFoto(u(req), req.dados.params.id, nome)
    if (antiga) fs.rm(path.join(config.pastaFotos, path.basename(antiga)), { force: true }, () => {})
    res.json({ fotoId: nome })
  })
  r.get('/pessoas/:id/foto', validar({ params: E.pId }), async (req, res) => {
    const f = await s.pessoas.fotoDe(u(req), req.dados.params.id)
    if (!f) return res.status(404).json({ erro: 'Sem fotografia.', codigo: 'nao_encontrado' })
    res.set('Cache-Control', 'private, max-age=300')
    res.sendFile(path.join(config.pastaFotos, path.basename(f)), { dotfiles: 'deny' })
  })

  // importação por Excel, BI, fotos em lote, domiciliares
  r.post('/pessoas/importar', validar({ body: E.importar }), async (req, res) => res.json(await s.importacao.importar(u(req), req.dados.body)))
  r.get('/bi/:numero', validar({ params: z.object({ numero: z.string().max(20) }) }), async (req, res) => res.json(await s.pessoas.consultarBi(u(req), req.dados.params.numero)))
  // fotografias em lote: o nome de cada ficheiro é o NIP ou o n.º de agente (já reduzidas no navegador)
  const lote = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxFoto, files: 500 } })
  r.post('/fotos/lote', lote.array('fotos', 500), async (req, res) => {
    exigir(u(req), 'editar')
    const resultados = []
    for (const f of req.files ?? []) {
      const ident = path.parse(f.originalname).name.trim().toUpperCase()
      const ext = tipoImagem(f.buffer)
      const p = ident && await s.pessoas.porIdentificacao(ident)
      if (!ext || !p) { resultados.push({ ficheiro: f.originalname, ok: false, erro: !ext ? 'Não é uma imagem JPG/PNG/WEBP.' : 'Nenhuma ficha com esse NIP / n.º de agente.' }); continue }
      const nome = `${crypto.randomUUID()}.${ext}`
      await fs.promises.writeFile(path.join(config.pastaFotos, nome), f.buffer)
      const antiga = await s.pessoas.guardarFoto(u(req), p.id, nome)
      if (antiga) fs.rm(path.join(config.pastaFotos, path.basename(antiga)), { force: true }, () => {})
      resultados.push({ ficheiro: f.originalname, ok: true, pessoaId: p.id, nome: p.nome })
    }
    res.json({ resultados })
  })
  r.get('/domiciliares', async (req, res) => res.json(await s.pessoas.domiciliares(u(req))))
  r.get('/pessoas-incompletas', async (req, res) => res.json(await s.pessoas.incompletas(u(req))))
  r.get('/domiciliares/todas', async (req, res) => res.json(await s.pessoas.todasDomiciliares(u(req))))
  r.put('/domiciliares/:id/oficial', validar({ params: E.pId, body: z.object({ nip: z.string().trim().min(1).max(40) }) }), async (req, res) => res.json(await s.pessoas.ligarDomiciliar(u(req), req.dados.params.id, req.dados.body.nip)))

  // processos individuais e documentos digitalizados
  const documento = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxDocumento, files: 10 } })
  const enviarFicheiro = (res, f) => {
    const inline = /^(application\/pdf|image\/)/.test(f.mime ?? '')
    res.set('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.nome || 'documento')}`)
    if (f.mime) res.type(f.mime)
    res.set('Cache-Control', 'private, no-store')
    res.sendFile(f.caminho, { dotfiles: 'deny' })
  }
  r.get('/processos', validar({ query: z.object({ incompletos: z.string().max(5).optional() }) }), async (req, res) => res.json(await s.processos.catalogo(u(req), { incompletos: Boolean(req.dados.query.incompletos) })))
  r.put('/processos/:id', validar({ params: E.pId, body: E.processo }), async (req, res) => res.json(await s.processos.guardar(u(req), req.dados.params.id, req.dados.body)))
  r.get('/pessoas/:id/documentos', validar({ params: E.pId }), async (req, res) => res.json(await s.processos.documentos(u(req), req.dados.params.id)))
  r.post('/pessoas/:id/documentos', validar({ params: E.pId }), documento.single('ficheiro'), async (req, res) => {
    const d = E.documentoPessoal.parse(req.body ?? {})
    res.status(201).json(await s.processos.adicionarDocumento(u(req), req.dados.params.id, d, req.file))
  })
  r.get('/documentos/:id/ficheiro', validar({ params: E.pId }), async (req, res) => enviarFicheiro(res, await s.processos.ficheiro(u(req), req.dados.params.id)))
  r.delete('/documentos/:id', validar({ params: E.pId }), async (req, res) => { await s.processos.removerDocumento(u(req), req.dados.params.id); res.status(204).end() })

  // extractos de ordem (promoção, nomeação, reforma…)
  r.get('/extractos', validar({ query: z.object({ tipo: z.string().max(20).optional(), estado: z.string().max(20).optional() }) }), async (req, res) => res.json(await s.extractos.listar(u(req), req.dados.query)))
  r.post('/extractos', documento.single('ficheiro'), async (req, res) => {
    const d = E.extracto.parse(req.body ?? {})
    res.status(201).json(await s.extractos.criar(u(req), d, req.file))
  })
  r.get('/extractos/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.extractos.obter(u(req), req.dados.params.id)))
  r.get('/extractos/:id/ficheiro', validar({ params: E.pId }), async (req, res) => { const f = await s.extractos.ficheiro(u(req), req.dados.params.id); enviarFicheiro(res, { ...f, mime: f.nome.toLowerCase().endsWith('.pdf') ? 'application/pdf' : undefined }) })
  r.post('/extractos/:id/itens', validar({ params: E.pId, body: E.itemExtracto }), async (req, res) => res.json(await s.extractos.adicionarItem(u(req), req.dados.params.id, req.dados.body)))
  r.put('/extractos/:id/itens/:sub', validar({ params: E.pIdSub, body: E.editarItemExtracto }), async (req, res) => res.json(await s.extractos.editarItem(u(req), req.dados.params.id, req.dados.params.sub, req.dados.body)))
  r.delete('/extractos/:id/itens/:sub', validar({ params: E.pIdSub }), async (req, res) => res.json(await s.extractos.removerItem(u(req), req.dados.params.id, req.dados.params.sub)))
  r.post('/extractos/:id/aplicar', validar({ params: E.pId }), async (req, res) => res.json(await s.extractos.aplicar(u(req), req.dados.params.id)))
  r.delete('/extractos/:id', validar({ params: E.pId }), async (req, res) => { await s.extractos.remover(u(req), req.dados.params.id); res.status(204).end() })

  // orgânica (árvore com o planeamento)
  r.get('/organica', async (req, res) => res.json(await s.organica.arvore(u(req))))
  r.post('/organica/importar', validar({ body: E.importarQuadro }), async (req, res) => res.json(await s.organica.importarQuadro(u(req), req.dados.body)))
  r.get('/organica/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.organica.detalhe(u(req), req.dados.params.id)))

  // expediente entre as áreas
  const anexos = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxDocumento, files: 20 } })
  r.get('/expediente', validar({ query: z.object({ caixa: z.enum(['por_receber', 'na_unidade', 'enviados', 'arquivo', 'todos']).default('por_receber'), de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), sentido: z.enum(['interno', 'entrada', 'saida']).optional(), armario: z.string().max(60).optional() }) }), async (req, res) => res.json(await s.expediente.listar(u(req), req.dados.query)))
  r.get('/expediente/unidades', async (req, res) => res.json(await s.expediente.unidadesDestino(u(req))))
  r.post('/expediente', anexos.array('anexos', 20), async (req, res) => {
    let dados
    try { dados = JSON.parse(req.body?.dados ?? '{}') } catch { throw invalido('Pedido mal formado.') }
    res.status(201).json(await s.expediente.criar(u(req), E.expediente.parse(dados), req.files ?? []))
  })
  r.get('/expediente/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.expediente.obter(u(req), req.dados.params.id)))
  r.post('/expediente/:id/receber', validar({ params: E.pId, body: z.object({ fisico: z.boolean().default(false) }) }), async (req, res) => res.json(await s.expediente.receber(u(req), req.dados.params.id, req.dados.body)))
  r.post('/expediente/:id/encaminhar', validar({ params: E.pId, body: E.encaminhar }), async (req, res) => res.json(await s.expediente.encaminhar(u(req), req.dados.params.id, req.dados.body)))
  r.post('/expediente/:id/movimentos/:sub/entregue', validar({ params: E.pIdSub, body: E.entregue }), async (req, res) => res.json(await s.expediente.entregarFisico(u(req), req.dados.params.id, req.dados.params.sub, req.dados.body)))
  r.post('/expediente/:id/arquivar', validar({ params: E.pId, body: z.object({ armario: z.string().max(60).default(''), prateleira: z.string().max(60).default(''), pasta: z.string().max(100).default('') }).default({}) }), async (req, res) => res.json(await s.expediente.arquivar(u(req), req.dados.params.id, true, req.dados.body)))
  r.post('/expediente/:id/reabrir', validar({ params: E.pId }), async (req, res) => res.json(await s.expediente.arquivar(u(req), req.dados.params.id, false)))
  r.post('/expediente/:id/anexos', validar({ params: E.pId }), anexos.array('anexos', 20), async (req, res) => res.json(await s.expediente.anexar(u(req), req.dados.params.id, req.files ?? [])))
  r.get('/anexos/:id', validar({ params: E.pId }), async (req, res) => enviarFicheiro(res, await s.expediente.anexo(u(req), req.dados.params.id)))
  // Secretária digital: documentos submetidos a despacho do Comandante
  // pedidos que só valem depois do despacho do Comandante (docentes, contas e papéis)
  r.get('/pedidos-despacho', validar({ query: z.object({ estado: z.enum(['pendente', 'deferido', 'indeferido', 'anulado']).optional() }) }), async (req, res) => res.json(await s.despachos.listar(u(req), req.dados.query)))
  r.post('/pedidos-despacho/:id/decidir', validar({ params: E.pId, body: z.object({ decisao: z.enum(['deferido', 'indeferido']), despacho: z.string().max(2000).default('') }) }), async (req, res) => res.json(await s.despachos.decidir(u(req), req.dados.params.id, req.dados.body)))
  r.get('/secretaria/portal', async (req, res) => res.json(await s.sincronizacao.pendentesComandante(u(req))))
  r.get('/secretaria', async (req, res) => res.json({ ...(await s.expediente.secretaria(u(req))), propostas: await s.propostas.aDespacho(u(req)), despachosProposta: DESPACHOS_PROPOSTA }))
  r.post('/propostas/:id/despachar', validar({ params: E.pId, body: z.object({ decisao: z.string().max(30), texto: z.string().max(3000).default('') }) }), async (req, res) => res.json(await s.propostas.despachar(u(req), req.dados.params.id, req.dados.body)))
  r.post('/expediente/:id/despacho', validar({ params: E.pId, body: z.object({ nota: z.string().max(1000).default('') }) }), async (req, res) => res.json(await s.expediente.submeterDespacho(u(req), req.dados.params.id, req.dados.body)))
  r.post('/expediente/:id/despachar', validar({ params: E.pId, body: z.object({ decisao: z.string().max(30), texto: z.string().max(3000).default('') }) }), async (req, res) => res.json(await s.expediente.despachar(u(req), req.dados.params.id, req.dados.body)))

  // os documentos que cada conta guarda na sua Secretária digital (só o dono os vê)
  r.get('/pastas', async (req, res) => res.json(await s.pastas.listar(u(req))))
  r.post('/pastas', anexos.single('ficheiro'), async (req, res) => res.status(201).json(await s.pastas.guardar(u(req), { titulo: req.body?.titulo ?? '', pasta: req.body?.pasta ?? '' }, req.file)))
  r.put('/pastas/:id', validar({ params: E.pId, body: z.object({ titulo: z.string().max(200).optional(), pasta: z.string().max(100).optional() }) }), async (req, res) => res.json(await s.pastas.editar(u(req), req.dados.params.id, req.dados.body)))
  r.get('/pastas/:id/ficheiro', validar({ params: E.pId }), async (req, res) => enviarFicheiro(res, await s.pastas.ficheiro(u(req), req.dados.params.id)))
  r.delete('/pastas/:id', validar({ params: E.pId }), async (req, res) => { await s.pastas.remover(u(req), req.dados.params.id); res.status(204).end() })

  // mensagens internas
  r.get('/mensagens/conversas', async (req, res) => res.json(await s.mensagens.conversas(u(req))))
  r.get('/mensagens/contactos', async (req, res) => res.json(await s.mensagens.contactos(u(req))))
  r.post('/mensagens/directa', validar({ body: z.object({ utilizadorId: E.pId.shape.id }) }), async (req, res) => res.json(await s.mensagens.directa(u(req), req.dados.body.utilizadorId)))
  r.post('/mensagens/grupo', validar({ body: E.grupo }), async (req, res) => res.status(201).json(await s.mensagens.grupo(u(req), req.dados.body)))
  r.get('/mensagens/conversas/:id', validar({ params: E.pId, query: z.object({ depois: z.coerce.number().int().min(0).default(0) }) }), async (req, res) => res.json(await s.mensagens.mensagens(u(req), req.dados.params.id, req.dados.query)))
  r.post('/mensagens/conversas/:id', validar({ params: E.pId }), anexos.single('ficheiro'), async (req, res) => res.status(201).json(await s.mensagens.enviar(u(req), req.dados.params.id, { texto: req.body?.texto ?? '' }, req.file)))
  r.get('/mensagens/anexo/:id', validar({ params: E.pId }), async (req, res) => enviarFicheiro(res, await s.mensagens.anexo(u(req), req.dados.params.id)))

  // reuniões do Comandante com os chefes das repartições (presenciais): convocatória, presenças, documentos, acta
  const R_ = z.object({ titulo: z.string().trim().min(3).max(200), data: z.string().max(40), duracaoMin: z.coerce.number().int().min(15).max(600).default(60), local: z.string().max(200).default(''), ordemTrabalhos: z.string().max(5000).default(''), convocados: z.array(z.number().int().positive()).max(200) })
  r.get('/reunioes', async (req, res) => res.json(await s.reunioes.listar(u(req))))
  r.get('/reunioes/candidatos', async (req, res) => res.json(await s.reunioes.candidatos(u(req))))
  r.post('/reunioes', validar({ body: R_ }), async (req, res) => res.status(201).json(await s.reunioes.marcar(u(req), req.dados.body)))
  r.get('/reunioes/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.reunioes.obter(u(req), req.dados.params.id)))
  r.put('/reunioes/:id', validar({ params: E.pId, body: R_.partial() }), async (req, res) => res.json(await s.reunioes.alterar(u(req), req.dados.params.id, req.dados.body)))
  r.post('/reunioes/:id/responder', validar({ params: E.pId, body: z.object({ resposta: z.enum(['presente', 'ausente', 'representado']), observacao: z.string().max(300).default('') }) }), async (req, res) => res.json(await s.reunioes.responder(u(req), req.dados.params.id, req.dados.body)))
  r.post('/reunioes/:id/documentos', validar({ params: E.pId }), anexos.array('documentos', 20), async (req, res) => res.json(await s.reunioes.juntarDocumentos(u(req), req.dados.params.id, req.files ?? [], String(req.body?.assunto ?? ''))))
  r.get('/reunioes/documentos/:id', validar({ params: E.pId }), async (req, res) => enviarFicheiro(res, await s.reunioes.documento(u(req), req.dados.params.id)))
  r.delete('/reunioes/documentos/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.reunioes.retirarDocumento(u(req), req.dados.params.id)))
  r.post('/reunioes/:id/concluir', validar({ params: E.pId, body: z.object({ acta: z.string().max(20000), apreciacoes: z.record(z.string(), z.string().max(1000)).default({}) }) }), async (req, res) => res.json(await s.reunioes.concluir(u(req), req.dados.params.id, req.dados.body)))
  r.post('/reunioes/:id/cancelar', validar({ params: E.pId, body: z.object({ motivo: z.string().max(500) }) }), async (req, res) => res.json(await s.reunioes.cancelar(u(req), req.dados.params.id, req.dados.body)))

  // contadores do cabeçalho: documentos por receber, mensagens por ler e convocatórias por responder
  r.get('/avisos', async (req, res) => {
    const c = await s.expediente.contadores(u(req))
    // na Secretária digital: os documentos e as propostas à espera do Comandante
    res.json({ ...c, porDespachar: c.porDespachar + (await s.propostas.contarADespacho(u(req))) + (await s.despachos.contarPendentes(u(req))), mensagens: await s.mensagens.naoLidas(u(req)), reunioes: await s.reunioes.porResponder(u(req)), proximaReuniao: await s.reunioes.proxima(u(req)) })
  })

  // carreiras
  r.get('/carreira/antiguidade', validar({ query: z.object({ posto: z.string().max(30).optional(), ramo: z.string().max(3).optional() }) }), async (req, res) => res.json(await s.pessoas.antiguidade(u(req), req.dados.query)))
  r.get('/carreira/elegiveis', validar({ query: z.object({ tipo: z.enum(['militar', 'civil']).default('militar') }) }), async (req, res) => res.json(await s.pessoas.elegiveis(u(req), req.dados.query)))
  r.get('/carreira/reserva', validar({ query: z.object({ anos: z.coerce.number().int().min(1).max(15).default(5) }) }), async (req, res) => res.json(await s.pessoas.projecaoReserva(u(req), req.dados.query)))

  r.get('/propostas/itens', validar({ query: z.object({ estado: z.string().max(20).optional(), tipo: z.string().max(20).optional() }) }), async (req, res) => res.json(await s.propostas.itens(u(req), req.dados.query)))
  r.get('/propostas', validar({ query: z.object({ estado: z.string().max(20).optional(), tipo: z.string().max(20).optional(), pessoaId: z.string().max(10).optional() }) }), async (req, res) => res.json(await s.propostas.listar(u(req), req.dados.query)))
  r.post('/propostas', validar({ body: E.proposta }), async (req, res) => res.status(201).json(await s.propostas.criar(u(req), req.dados.body)))
  r.get('/propostas/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.propostas.obter(u(req), req.dados.params.id)))
  r.put('/propostas/:id', validar({ params: E.pId, body: E.editarProposta }), async (req, res) => res.json(await s.propostas.editar(u(req), req.dados.params.id, req.dados.body)))
  r.post('/propostas/:id/itens', validar({ params: E.pId, body: E.itemProposta }), async (req, res) => res.status(201).json(await s.propostas.adicionarItem(u(req), req.dados.params.id, req.dados.body)))
  r.put('/propostas/:id/itens/:sub', validar({ params: E.pIdSub, body: E.itemProposta.partial().omit({ pessoaId: true }) }), async (req, res) => res.json(await s.propostas.editarItem(u(req), req.dados.params.id, req.dados.params.sub, req.dados.body)))
  r.delete('/propostas/:id/itens/:sub', validar({ params: E.pIdSub }), async (req, res) => res.json(await s.propostas.removerItem(u(req), req.dados.params.id, req.dados.params.sub)))
  // a Escola envia a proposta ao escalão superior; a resposta é o extracto (ou o indeferimento)
  r.post('/propostas/:id/anexos', validar({ params: E.pId }), documento.single('ficheiro'), async (req, res) => res.status(201).json(await s.propostas.juntarAnexo(u(req), req.dados.params.id, { titulo: String(req.body?.titulo ?? '') }, req.file)))
  r.get('/propostas/anexos/:id/ficheiro', validar({ params: E.pId }), async (req, res) => enviarFicheiro(res, await s.propostas.anexo(u(req), req.dados.params.id)))
  r.delete('/propostas/anexos/:id', validar({ params: E.pId }), async (req, res) => { await s.propostas.removerAnexo(u(req), req.dados.params.id); res.status(204).end() })
  r.post('/propostas/:id/submeter', validar({ params: E.pId, body: E.enviarProposta }), async (req, res) => res.json(await s.propostas.submeter(u(req), req.dados.params.id, req.dados.body)))
  r.post('/propostas/:id/indeferir', validar({ params: E.pId, body: E.indeferir }), async (req, res) => res.json(await s.propostas.indeferir(u(req), req.dados.params.id, req.dados.body)))
  r.post('/propostas/:id/devolver', validar({ params: E.pId, body: E.motivo }), async (req, res) => res.json(await s.propostas.devolver(u(req), req.dados.params.id, req.dados.body)))
  r.post('/propostas/:id/cancelar', validar({ params: E.pId, body: E.motivo }), async (req, res) => res.json(await s.propostas.cancelar(u(req), req.dados.params.id, req.dados.body)))

  // licenças
  r.get('/ausencias', validar({ query: z.object({ pessoaId: z.string().max(10).optional(), tipo: z.string().max(30).optional(), de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), emCurso: z.string().max(1).optional() }) }), async (req, res) => res.json(await s.ausencias.listar(u(req), req.dados.query)))
  r.post('/ausencias', validar({ body: E.ausencia }), async (req, res) => res.status(201).json(await s.ausencias.criar(u(req), req.dados.body)))
  r.put('/ausencias/:id', validar({ params: E.pId, body: E.editarAusencia }), async (req, res) => res.json(await s.ausencias.editar(u(req), req.dados.params.id, req.dados.body)))
  r.delete('/ausencias/:id', validar({ params: E.pId }), async (req, res) => { await s.ausencias.remover(u(req), req.dados.params.id); res.status(204).end() })
  // livro de ponto digital (pessoal civil): o dia, o mês, marcações manuais, horário e aparelhos de impressão digital
  const dataQ = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  r.get('/ponto/livro', validar({ query: z.object({ data: dataQ.optional() }) }), async (req, res) => res.json(await s.ponto.livro(u(req), req.dados.query)))
  r.get('/ponto/mes', validar({ query: z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/) }) }), async (req, res) => res.json(await s.ponto.mes(u(req), req.dados.query)))
  r.post('/ponto/marcacoes', validar({ body: z.object({ pessoaId: z.number().int().positive(), data: dataQ, hora: z.string().max(5), justificacao: z.string().max(300) }) }), async (req, res) => res.status(201).json(await s.ponto.marcarManual(u(req), req.dados.body)))
  r.delete('/ponto/marcacoes/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.ponto.apagarMarcacao(u(req), req.dados.params.id)))
  r.post('/ponto/faltas', validar({ body: z.object({ data: dataQ }) }), async (req, res) => res.json(await s.ponto.faltasDoDia(u(req), req.dados.body)))
  r.get('/ponto/horario', async (req, res) => res.json(await s.ponto.horario(u(req))))
  r.put('/ponto/horario', validar({ body: z.object({ entrada: z.string().max(5), saida: z.string().max(5), tolerancia: z.number().int() }) }), async (req, res) => res.json(await s.ponto.definirHorario(u(req), req.dados.body)))
  r.get('/ponto/aparelhos', async (req, res) => res.json(await s.ponto.aparelhos(u(req))))
  r.put('/ponto/aparelhos/:id', validar({ params: E.pId, body: z.object({ nome: z.string().max(80).optional(), local: z.string().max(120).optional(), aprovado: z.boolean().optional() }) }), async (req, res) => res.json(await s.ponto.editarAparelho(u(req), req.dados.params.id, req.dados.body)))
  r.delete('/ponto/aparelhos/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.ponto.apagarAparelho(u(req), req.dados.params.id)))
  r.post('/ponto/aparelhos/:id/enviar-pessoal', validar({ params: E.pId }), async (req, res) => res.json(await s.ponto.enviarPessoal(u(req), req.dados.params.id)))
  r.post('/ponto/aparelhos/:id/digital', validar({ params: E.pId, body: z.object({ pessoaId: z.number().int().positive(), dedo: z.number().int().min(0).max(9).optional() }) }), async (req, res) => res.json(await s.ponto.registarDigital(u(req), req.dados.params.id, req.dados.body)))

  // mapa de efectividade do pessoal civil (controlo de faltas, mês a mês)
  r.get('/faltas-civis', validar({ query: z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/) }) }), async (req, res) => res.json(await s.ausencias.mapaCivis(u(req), req.dados.query)))
  r.put('/faltas-civis', validar({ body: z.object({ pessoaId: z.number().int().positive(), data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), falta: z.boolean() }) }), async (req, res) => res.json(await s.ausencias.marcarFalta(u(req), req.dados.body)))
  r.get('/licencas', validar({ query: z.object({ pessoaId: z.string().max(10).optional(), tipo: z.string().max(30).optional(), estado: z.string().max(20).optional(), ano: z.string().regex(/^\d{4}$/).optional() }) }), async (req, res) => res.json(await s.licencas.listar(u(req), req.dados.query)))
  r.post('/licencas/verificar', validar({ body: E.licenca }), async (req, res) => res.json(await s.licencas.verificar(u(req), req.dados.body)))
  r.post('/licencas', validar({ body: E.licenca }), async (req, res) => res.status(201).json(await s.licencas.criar(u(req), req.dados.body)))
  r.delete('/licencas/:id', validar({ params: E.pId }), async (req, res) => { await s.licencas.remover(u(req), req.dados.params.id); res.status(204).end() })

  // quadro orgânico
  r.get('/unidades', async (req, res) => res.json(await s.organica.unidades(u(req))))
  r.post('/unidades', validar({ body: E.unidade }), async (req, res) => res.status(201).json(await s.organica.guardarUnidade(u(req), null, req.dados.body)))
  r.put('/unidades/:id', validar({ params: E.pId, body: E.unidade }), async (req, res) => res.json(await s.organica.guardarUnidade(u(req), req.dados.params.id, req.dados.body)))
  r.delete('/unidades/:id', validar({ params: E.pId }), async (req, res) => { await s.organica.removerUnidade(u(req), req.dados.params.id); res.status(204).end() })
  r.get('/cargos', validar({ query: z.object({ unidadeId: z.string().max(10).optional() }) }), async (req, res) => res.json(await s.organica.cargos(u(req), req.dados.query)))
  r.post('/cargos', validar({ body: E.cargo }), async (req, res) => res.status(201).json(await s.organica.guardarCargo(u(req), null, req.dados.body)))
  r.put('/cargos/:id', validar({ params: E.pId, body: E.cargo }), async (req, res) => res.json(await s.organica.guardarCargo(u(req), req.dados.params.id, req.dados.body)))
  // pessoal civil nos cargos civis (sem proposta)
  r.post('/cargos/:id/colocar', validar({ params: E.pId, body: z.object({ pessoaId: z.coerce.number().int().positive(), data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }), async (req, res) => res.json(await s.organica.colocarCivil(u(req), req.dados.params.id, req.dados.body)))
  r.post('/cargos/:id/retirar', validar({ params: E.pId, body: z.object({ pessoaId: z.coerce.number().int().positive(), data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }), async (req, res) => res.json(await s.organica.retirarCivil(u(req), req.dados.params.id, req.dados.body)))
  r.delete('/cargos/:id', validar({ params: E.pId }), async (req, res) => { await s.organica.removerCargo(u(req), req.dados.params.id); res.status(204).end() })

  // administração
  r.get('/utilizadores', async (req, res) => res.json(await s.sessao.listar(u(req))))
  r.post('/utilizadores/contas-pessoas', validar({ body: E.contasPessoas }), async (req, res) => res.json(await s.sessao.criarContasPessoas(u(req), req.dados.body)))
  r.post('/utilizadores', validar({ body: E.utilizador }), async (req, res) => res.status(201).json(await s.sessao.criar(u(req), req.dados.body)))
  // documentos pessoais emitidos da ficha (declarações numeradas, guias, fichas) e quem os assina
  r.get('/tabela-salarial', async (req, res) => res.json(await s.tabelaSalarial.ver(u(req))))
  r.put('/tabela-salarial/:posto', validar({ params: z.object({ posto: z.string().max(40) }), body: z.object({ fps: z.string().max(10).default('QP'), base: z.coerce.number().min(1).max(1e8).optional(), condicaoMilitar: z.coerce.number().min(0).max(1e8).nullable().optional(), representacao: z.coerce.number().min(0).max(1e8).nullable().optional(), comandoChefia: z.coerce.number().min(0).max(1e8).nullable().optional() }) }), async (req, res) => res.json(await s.tabelaSalarial.alterarPosto(u(req), req.dados.params.posto, req.dados.body.fps, req.dados.body)))
  r.get('/plano-ferias', validar({ query: z.object({ ano: z.coerce.number().int().min(2000).max(2100), unidadeId: z.string().regex(/^\d+$/).optional(), tipo: z.enum(['militar', 'civil']).optional() }) }), async (req, res) => res.json(await s.planoFerias.ver(u(req), req.dados.query)))
  r.put('/plano-ferias', validar({ body: z.object({ ano: z.number().int().min(2000).max(2100), pessoaId: z.number().int().positive(), mes: z.number().int().min(1).max(12).nullable() }) }), async (req, res) => res.json(await s.planoFerias.definir(u(req), req.dados.body)))
  // as guias de férias de um mês: quem está no plano, com a guia (prontas a imprimir); «preparar» emite as que faltam
  const mesAno = z.object({ ano: z.coerce.number().int().min(2000).max(2100), mes: z.coerce.number().int().min(1).max(12) })
  // o plano de férias de cada área (pelo chefe da área) e o de cada pessoa (a sua conta)
  r.get('/plano-ferias/area', validar({ query: z.object({ ano: z.coerce.number().int().min(2000).max(2100) }) }), async (req, res) => res.json(await s.planoFerias.daArea(u(req), req.dados.query)))
  r.put('/plano-ferias/area', validar({ body: z.object({ ano: z.number().int().min(2000).max(2100), pessoaId: z.number().int().positive(), mes: z.number().int().min(1).max(12).nullable() }) }), async (req, res) => res.json(await s.planoFerias.definirNaArea(u(req), req.dados.body)))
  r.get('/eu/plano-ferias', async (req, res) => res.json(await s.planoFerias.meu(u(req))))
  r.get('/plano-ferias/guias', validar({ query: mesAno }), async (req, res) => res.json(await s.planoFerias.guiasDoMes(u(req), req.dados.query)))
  r.put('/plano-ferias/guias/:id/levantamento', validar({ params: E.pId, body: z.object({ data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }) }), async (req, res) => res.json(await s.planoFerias.registarLevantamento(u(req), req.dados.params.id, req.dados.body.data)))
  r.post('/plano-ferias/guias/imprimir', validar({ body: z.object({ ids: z.array(z.number().int().positive()).min(1).max(500) }) }), async (req, res) => res.json(await s.planoFerias.imprimirGuias(u(req), req.dados.body.ids)))
  r.post('/plano-ferias/guias', validar({ body: mesAno }), async (req, res) => res.json(await s.planoFerias.prepararGuias(u(req), req.dados.body)))
  r.post('/plano-ferias/importar', validar({ body: z.object({ ano: z.number().int().min(2000).max(2100), linhas: z.array(z.object({ identificador: z.union([z.string(), z.number()]).transform(String), mes: z.union([z.string(), z.number()]).transform(String) })).max(5000) }) }), async (req, res) => res.json(await s.planoFerias.importar(u(req), req.dados.body)))
  r.get('/tabela-salarial-civis/cargos', async (req, res) => res.json(await s.tabelaSalarial.verCivisCargos(u(req))))
  r.put('/tabela-salarial-civis/cargos', validar({ body: z.object({ chave: z.string().min(1).max(200), vencimento: z.coerce.number().min(1).max(1e8).nullable() }) }), async (req, res) => res.json(await s.tabelaSalarial.alterarCargoCivil(u(req), req.dados.body.chave, req.dados.body.vencimento)))
  // por categoria (o salário do civil é o da sua categoria, como nas folhas salariais)
  r.get('/tabela-salarial-civis/categorias', async (req, res) => res.json(await s.tabelaSalarial.verCategorias(u(req))))
  r.put('/tabela-salarial-civis/categorias', validar({ body: z.object({ nome: z.string().min(1).max(200), carreira: z.string().max(40).optional(), base: z.coerce.number().min(1).max(1e8).nullable(), subsidioAlimentacao: z.coerce.number().min(0).max(1e7).optional(), subsidioTransporte: z.coerce.number().min(0).max(1e7).optional() }) }), async (req, res) => { await s.tabelaSalarial.alterarCategoria(u(req), req.dados.body.nome, req.dados.body); res.json(await s.tabelaSalarial.verCategorias(u(req))) })
  r.post('/tabela-salarial-civis/categorias/carregar', validar({ body: z.object({ simular: z.boolean().optional(), linhas: z.array(z.object({ categoria: z.string().max(200), base: z.coerce.number().min(0).max(1e8), subsidioAlimentacao: z.coerce.number().min(0).max(1e7).optional(), subsidioTransporte: z.coerce.number().min(0).max(1e7).optional() })).max(20000) }) }), async (req, res) => res.json(await s.tabelaSalarial.carregarCategorias(u(req), req.dados.body.linhas, req.dados.body.simular !== false)))
  r.get('/tabela-salarial-civis', async (req, res) => res.json(await s.tabelaSalarial.verCivis(u(req))))
  r.put('/tabela-salarial-civis/:categoria', validar({ params: z.object({ categoria: z.string().max(40) }), body: z.object({ base: z.coerce.number().min(1).max(1e8) }) }), async (req, res) => res.json(await s.tabelaSalarial.alterarBaseCivil(u(req), req.dados.params.categoria, req.dados.body.base)))
  r.get('/declaracoes', validar({ query: z.object({ q: z.string().max(100).optional(), tipo: z.string().max(40).optional(), de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }), async (req, res) => res.json(await s.documentosEmitidos.declaracoes(u(req), req.dados.query)))
  r.post('/declaracoes/impressoes', validar({ body: z.object({ ids: z.array(z.number().int().positive()).min(1).max(500) }) }), async (req, res) => res.json(await s.documentosEmitidos.registarImpressao(u(req), req.dados.body.ids)))
  r.get('/definicoes/assinaturas', async (req, res) => res.json(await s.documentosEmitidos.assinaturas(u(req))))
  r.put('/definicoes/assinaturas', validar({ body: E.assinaturas }), async (req, res) => res.json(await s.documentosEmitidos.guardarAssinaturas(u(req), req.dados.body)))
  // as províncias, os municípios e as comunas de Angola (para a naturalidade e a morada das fichas)
  r.get('/divisao-administrativa', async (req, res) => res.json(await s.divisao.lista()))
  r.post('/divisao-administrativa/actualizar', async (req, res) => res.json(await s.divisao.actualizar(u(req))))
  // a numeração das declarações (a partir de que número começam no ano) e o salário dos docentes (posto e categoria)
  r.get('/definicoes/numeracao-declaracoes', async (req, res) => res.json(await s.documentosEmitidos.numeracao(u(req))))
  r.put('/definicoes/numeracao-declaracoes', validar({ body: z.object({ inicio: z.coerce.number().int() }) }), async (req, res) => res.json(await s.documentosEmitidos.definirNumeracao(u(req), req.dados.body)))
  r.get('/definicoes/salarios-docentes', async (req, res) => res.json(await s.documentosEmitidos.salariosDocentes(u(req))))
  r.put('/definicoes/salarios-docentes', validar({ body: z.object({ tipo: z.enum(['militar', 'civil']), categoria: z.string().max(60), posto: z.string().max(40).default(''), valor: z.number().nullable() }) }), async (req, res) => res.json(await s.documentosEmitidos.guardarSalarioDocente(u(req), req.dados.body)))
  r.get('/pessoas/:id/documentos-emitidos', validar({ params: E.pId }), async (req, res) => res.json(await s.documentosEmitidos.historico(u(req), req.dados.params.id)))
  r.post('/pessoas/:id/documentos-emitidos', validar({ params: E.pId, body: E.emitirDocumentos }), async (req, res) => res.status(201).json(await s.documentosEmitidos.emitir(u(req), req.dados.params.id, req.dados.body.documentos)))
  r.post('/utilizadores/:id/2fa/repor', validar({ params: E.pId }), async (req, res) => res.json(await s.doisFatores.repor(u(req), req.dados.params.id)))
  // o Comandante escolhe o que a conta pode fazer (vale logo)
  r.put('/utilizadores/:id/permissoes', validar({ params: E.pId, body: z.object({ permissoes: z.union([z.record(z.string().max(40), z.enum(['ver', 'alterar'])), z.null()]) }) }), async (req, res) => res.json(await s.sessao.definirPermissoes(u(req), req.dados.params.id, req.dados.body.permissoes)))
  r.put('/utilizadores/:id', validar({ params: E.pId, body: E.editarUtilizador }), async (req, res) => res.json(await s.sessao.editar(u(req), req.dados.params.id, req.dados.body)))
  // estatísticas das alterações feitas nas fichas (período: de/até; por omissão os últimos 12 meses)
  r.get('/auditoria/estatisticas-fichas', validar({ query: z.object({ de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }), async (req, res) => res.json(await s.estatisticasFichas.calcular(u(req), req.dados.query)))
  r.get('/auditoria', validar({ query: z.object({ de: z.string().max(10).optional(), ate: z.string().max(10).optional(), utilizador: z.string().max(200).optional(), acao: z.string().max(40).optional() }) }), async (req, res) => res.json(await s.auditoria.listar(u(req), req.dados.query)))
  // cada exportação para Excel ou PDF fica registada (quem levou que dados)
  r.post('/auditoria/exportacao', validar({ body: z.object({ tabela: z.string().max(120), formato: z.enum(['excel', 'pdf']), linhas: z.number().int().min(0).max(1_000_000) }) }), async (req, res) => {
    exigir(u(req), 'ver')
    await s.auditoria.registar(u(req), 'exportar', req.dados.body.tabela, { formato: req.dados.body.formato, linhas: req.dados.body.linhas }, ip(req))
    res.status(204).end()
  })
  // cópias de segurança: a lista, fazer uma agora e descarregar uma (o ficheiro cifrado)
  r.get('/copias', async (req, res) => res.json(await s.copias.listar(u(req))))
  r.post('/copias', async (req, res) => res.json(await s.copias.fazer(u(req))))
  r.post('/copias/carregar', async (req, res) => res.json(await s.copias.carregar(u(req), String(req.query.nome ?? ''), req)))
  r.post('/copias/:nome/restaurar', validar({ params: z.object({ nome: z.string().max(120) }), body: z.object({ confirmacao: z.string().max(200) }) }), async (req, res) => res.json(await s.copias.restaurar(u(req), req.dados.params.nome, req.dados.body)))
  r.post('/copias/:nome/ensaiar', validar({ params: z.object({ nome: z.string().max(120) }) }), async (req, res) => res.json(await s.copias.ensaiar(u(req), req.dados.params.nome)))
  r.get('/copias/:nome', validar({ params: z.object({ nome: z.string().max(120) }) }), async (req, res) => {
    const f = await s.copias.ficheiro(u(req), req.dados.params.nome)
    res.download(f, path.basename(f), { dotfiles: 'deny' })
  })
  r.get('/portal', async (req, res) => res.json(await s.sincronizacao.estado(u(req))))
  // estudantes e docentes (também os de fora da ESG), com o estado no portal
  // cada ano lectivo em separado: quantos estudantes e docentes, e de onde vieram
  r.get('/academicos/resumo', async (req, res) => res.json(await s.pessoas.resumoAcademico(u(req))))
  const ANO_LETIVO = z.string().regex(/^\d{4}\/\d{4}$/)
  // os cursos em que o Pessoal matricula os estudantes (com as vagas: chegando a elas, a turma está cheia)
  r.get('/cursos-matricula', validar({ query: z.object({ anoLetivo: ANO_LETIVO }) }), async (req, res) => res.json(await s.cursosMatricula.listar(u(req), req.dados.query.anoLetivo)))
  r.get('/cursos-matricula/:id', validar({ params: E.pId }), async (req, res) => res.json(await s.cursosMatricula.curso(u(req), req.dados.params.id)))
  const cursoM = z.object({ anoLetivo: ANO_LETIVO.optional(), nome: z.string().max(200).optional(), sigla: z.string().max(20).optional(), edicao: z.string().max(10).optional(), vagas: z.coerce.number().int().min(0).max(500).optional() })
  r.post('/cursos-matricula', validar({ body: cursoM }), async (req, res) => res.status(201).json(await s.cursosMatricula.guardar(u(req), null, req.dados.body)))
  r.put('/cursos-matricula/:id', validar({ params: E.pId, body: cursoM }), async (req, res) => res.json(await s.cursosMatricula.guardar(u(req), req.dados.params.id, req.dados.body)))
  r.delete('/cursos-matricula/:id', validar({ params: E.pId }), async (req, res) => { await s.cursosMatricula.apagar(u(req), req.dados.params.id); res.status(204).end() })
  r.post('/cursos-matricula/:id/estudantes', validar({ params: E.pId, body: z.object({ pessoaId: z.number().int().positive() }) }), async (req, res) => res.json(await s.cursosMatricula.inscrever(u(req), req.dados.params.id, req.dados.body.pessoaId)))
  r.delete('/cursos-matricula/:id/estudantes/:sub', validar({ params: E.pIdSub }), async (req, res) => res.json(await s.cursosMatricula.retirar(u(req), req.dados.params.id, req.dados.params.sub)))
  r.post('/pessoas/:id/anos-academicos', validar({ params: E.pId, body: z.object({ anoLetivo: ANO_LETIVO, papel: z.enum(['docente', 'estudante']), curso: z.string().max(200).optional(), tipoDocente: z.enum(['efectivo', 'colaborador']).nullable().optional(), concluido: z.boolean().nullable().optional() }) }), async (req, res) => res.status(201).json(await s.pessoas.marcarAnoAcademico(u(req), req.dados.params.id, req.dados.body)))
  r.delete('/pessoas/:id/anos-academicos/:sub', validar({ params: E.pIdSub }), async (req, res) => { await s.pessoas.tirarAnoAcademico(u(req), req.dados.params.id, req.dados.params.sub); res.status(204).end() })
  // quem já tem ficha (BI, NIP ou n.º de agente) e o estudante que já fez um curso e entra noutro
  r.get('/pessoas-existente', validar({ query: z.object({ bi: z.string().max(20).optional(), nip: z.string().max(20).optional(), numeroAgente: z.string().max(20).optional() }) }), async (req, res) => res.json({ pessoa: await s.pessoas.existente(u(req), req.dados.query) }))
  r.post('/pessoas/:id/novo-curso', validar({ params: E.pId, body: z.object({ anoLetivo: ANO_LETIVO, curso: z.string().trim().min(1).max(200) }) }), async (req, res) => res.json(await s.pessoas.novoCursoDeEstudante(u(req), req.dados.params.id, req.dados.body)))
  // o militar agregado passa a efectivo quando chega a nomeação
  r.post('/pessoas/:id/nomeacao', validar({ params: E.pId, body: z.object({ data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), documento: z.string().trim().max(200).optional() }) }), async (req, res) => res.json(await s.pessoas.nomearAgregado(u(req), req.dados.params.id, req.dados.body)))
  // trocar as fotografias de duas fichas (postas trocadas)
  r.post('/fotos/trocar', validar({ body: z.object({ a: z.number().int().positive(), b: z.number().int().positive() }) }), async (req, res) => res.json(await s.pessoas.trocarFotos(u(req), req.dados.body.a, req.dados.body.b)))
  // anoLetivo: só os docentes (ou estudantes) desse ano lectivo — também os que já saíram ou que hoje têm outro vínculo
  r.get('/academicos', validar({ query: z.object({ tipo: z.enum(['estudante', 'docente']), q: z.string().max(100).optional(), ativo: z.enum(['sim', 'nao', 'todos']).optional(), anoLetivo: z.union([ANO_LETIVO, z.literal('sem')]).optional() }) }), async (req, res) => {
    const { tipo, q, ativo, anoLetivo } = req.dados.query
    let lista
    if (anoLetivo && anoLetivo !== 'sem') lista = await s.pessoas.listar(u(req), { ids: await s.pessoas.pessoasDoAno(anoLetivo, tipo), q, ativo: 'todos' })
    else {
      lista = await s.pessoas.listar(u(req), { vinculo: tipo, q, ativo })
      // «sem ano lectivo»: ainda não estão em nenhuma lista de um ano
      if (anoLetivo === 'sem') { const com = await s.pessoas.anosAcademicosDe(lista.map((p) => p.id)); lista = lista.filter((p) => !(com.get(p.id) ?? []).some((x) => x.papel === tipo)) }
    }
    const estado = await s.sincronizacao.estadoNoPortal(lista.map((p) => p.id))
    const anos = await s.pessoas.anosAcademicosDe(lista.map((p) => p.id))
    res.json({
      portalLigado: s.sincronizacao.ativa,
      pessoas: lista.map((p) => ({
        id: p.id, nome: p.nome, fotoId: p.fotoId, tipo: p.tipo, vinculo: p.vinculo, postoNome: p.postoNome, postoAbreviatura: p.postoAbreviatura, ramo: p.ramo,
        nip: p.nip, numeroAgente: p.numeroAgente, email: p.email, ativo: p.ativo, unidadeNome: p.unidadeNome, unidadeOrigem: p.unidadeOrigem,
        tipoDocente: p.tipoDocente, categoriaDocente: p.categoriaDocente, funcaoActual: p.funcaoActual, docentePendente: p.docentePendente, portal: estado.get(p.id) ?? null,
        // para a pesquisa e as colunas que se escolhem
        bi: p.bi, telefone: p.telefone, nomeGuerra: p.nomeGuerra, genero: p.genero, idade: p.idade, dataNascimento: p.dataNascimento, naturalidade: p.naturalidade, provincia: p.provincia,
        nacionalidade: p.nacionalidade, paisNascimento: p.paisNascimento, habilitacao: p.habilitacao, areaFormacao: p.areaFormacao, especialidade: p.especialidade,
        // de onde vem (FAA, Polícia Nacional, estrangeiro, civil), o posto fora das FAA e os anos lectivos na Escola
        origem: origemDe(p), postoExterno: p.postoExterno, ramoPorConfirmar: p.ramoPorConfirmar, anos: (anos.get(p.id) ?? []).filter((x) => x.papel === tipo),
      })),
    })
  })
  r.post('/fichas-acesso', validar({ body: z.object({ ids: z.array(z.coerce.number().int().positive()).min(1).max(500) }) }), async (req, res) => res.json(await s.sincronizacao.fichasAcesso(u(req), req.dados.body.ids)))
  // ficha de acesso ao portal (palavra-passe inicial nova, só para imprimir)
  r.post('/pessoas/:id/ficha-acesso', validar({ params: E.pId }), async (req, res) => res.json(await s.sincronizacao.fichaAcesso(u(req), req.dados.params.id)))
  r.post('/portal/enviar', async (req, res) => { exigir(u(req), 'administrar'); res.json(await s.sincronizacao.enviarPendentes()) })
  r.post('/portal/emails-acesso', validar({ body: z.object({ simular: z.boolean().optional(), pessoaIds: z.array(z.number().int().positive()).max(5000).optional() }) }), async (req, res) => res.json(await s.sincronizacao.criarEmailsAcesso(u(req), req.dados.body)))
  r.post('/portal/reenviar-todos', async (req, res) => res.json(await s.sincronizacao.reenviarTodos(u(req))))
  return r
}
