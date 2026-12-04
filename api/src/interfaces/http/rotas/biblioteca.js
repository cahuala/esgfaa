import { Router } from 'express'
import { z } from 'zod'
import { validar } from '../middlewares/validar.js'
import { enviarFicheiro, receberFicheiro } from '../middlewares/ficheirosPrivados.js'
import * as E from '../esquemas.js'

const pId = z.object({ id: E.idNumerico })

// Biblioteca no painel: /api/admin/biblioteca/… (já autenticado)
export function rotasBiblioteca({ servicos, config, privados }) {
  const r = Router()
  const { catalogo, circulacao, leitura, doacoes, relatorios } = servicos.biblioteca
  const ctx = (req) => req.contexto
  const ficheiro = privados ? receberFicheiro({ privados, config }) : (req, res, next) => next()

  r.get('/', async (req, res) => res.json(await catalogo.resumo(ctx(req))))
  r.get('/obras', validar({ query: E.filtrosObras }), async (req, res) => res.json(await catalogo.listar(ctx(req), req.dados.query)))
  r.post('/obras', ficheiro, validar({ body: E.obra }), async (req, res) => res.status(201).json(await catalogo.criar(ctx(req), req.dados.body, req.ficheiro)))
  r.get('/obras/:id', validar({ params: pId }), async (req, res) => res.json(await catalogo.obra(ctx(req), req.dados.params.id)))
  r.put('/obras/:id', ficheiro, validar({ params: pId, body: E.obra }), async (req, res) => res.json(await catalogo.atualizar(ctx(req), req.dados.params.id, req.dados.body, req.ficheiro)))
  r.delete('/obras/:id', validar({ params: pId }), async (req, res) => { await catalogo.apagar(ctx(req), req.dados.params.id); res.status(204).end() })
  r.get('/obras/:id/digital', validar({ params: pId }), async (req, res) => enviarFicheiro(req, res, await catalogo.digitalPainel(ctx(req), req.dados.params.id)))
  r.post('/obras/:id/exemplares', validar({ params: pId, body: E.exemplares }), async (req, res) => res.status(201).json(await catalogo.adicionarExemplares(ctx(req), req.dados.params.id, req.dados.body)))
  r.put('/exemplares/:id', validar({ params: pId, body: E.exemplar }), async (req, res) => res.json(await catalogo.editarExemplar(ctx(req), req.dados.params.id, req.dados.body)))
  r.delete('/exemplares/:id', validar({ params: pId }), async (req, res) => res.json(await catalogo.apagarExemplar(ctx(req), req.dados.params.id)))
  r.get('/exportar', async (req, res) => {
    const xml = await catalogo.exportar(ctx(req))
    res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': 'attachment; filename="catalogo-dublin-core.xml"' }).send(xml)
  })

  r.get('/emprestimos', validar({ query: E.filtrosEmprestimos }), async (req, res) => res.json(await circulacao.listar(ctx(req), req.dados.query)))
  r.post('/emprestimos', validar({ body: E.emprestar }), async (req, res) => res.status(201).json(await circulacao.emprestar(ctx(req), req.dados.body)))
  r.post('/devolucoes', validar({ body: E.devolver }), async (req, res) => res.json(await circulacao.devolver(ctx(req), req.dados.body)))
  r.post('/emprestimos/:id/renovar', validar({ params: pId }), async (req, res) => res.json(await circulacao.renovar(ctx(req), req.dados.params.id)))
  r.post('/avisar-atrasos', async (req, res) => res.json(await circulacao.avisarAtrasados(ctx(req))))
  r.get('/reservas', async (req, res) => res.json(await circulacao.reservas(ctx(req))))
  r.post('/reservas/:id/preparar', validar({ params: pId }), async (req, res) => res.json(await circulacao.prepararReserva(ctx(req), req.dados.params.id)))
  r.post('/reservas/:id/cancelar', validar({ params: pId }), async (req, res) => res.json(await circulacao.cancelarReserva(ctx(req), req.dados.params.id)))
  r.get('/leitores', validar({ query: E.procurarLeitor }), async (req, res) => res.json(await circulacao.leitores(ctx(req), req.dados.query)))
  // a fotografia do leitor ao balcão: a da conta do portal (estudantes e docentes) ou a do Sistema de Pessoal (efectivo)
  r.get('/leitores/:id/foto', validar({ params: pId, query: z.object({ externo: z.enum(['0', '1']).optional() }) }), async (req, res) => {
    if (req.dados.query.externo === '1') {
      const f = await circulacao.fotoDoPessoal(ctx(req), req.dados.params.id)
      if (!f) return res.status(404).json({ erro: 'Sem fotografia.', codigo: 'nao_encontrado' })
      return res.set('Cache-Control', 'private, no-store').type(f.tipo).send(f.dados)
    }
    ctx(req).actor.exigir('biblioteca.ver')
    enviarFicheiro(req, res, await servicos.pessoal.registo.fotoDaConta(ctx(req), req.dados.params.id, { propria: true }), { soLeitura: true })
  })
  r.get('/leitores/:id', validar({ params: pId, query: z.object({ externo: z.enum(['0', '1']).optional() }) }), async (req, res) => res.json(await circulacao.leitor(ctx(req), req.dados.params.id, { externo: req.dados.query.externo === '1' })))

  // catálogo: importar do Excel e os dados de um livro pelo ISBN
  const linhas = z.array(z.record(z.string().max(60), z.union([z.string().max(5000), z.number(), z.null()]))).max(20_000)
  r.post('/importar', validar({ body: z.object({ linhas, simular: z.boolean().default(true) }) }), async (req, res) => res.json(await catalogo.importar(ctx(req), req.dados.body)))
  r.post('/obras/:id/portal', validar({ params: pId }), async (req, res) => res.json(await catalogo.pedirPortal(ctx(req), req.dados.params.id)))
  r.delete('/obras/:id/portal', validar({ params: pId }), async (req, res) => res.json(await catalogo.retirarPortal(ctx(req), req.dados.params.id)))
  r.get('/isbn/:isbn', validar({ params: z.object({ isbn: z.string().max(20) }) }), async (req, res) => res.json(await catalogo.porIsbn(ctx(req), req.dados.params.isbn)))

  // leitores da biblioteca (pessoal da Escola, externos, visitantes)
  const leitorB = z.object({ tipo: z.string().max(20).optional(), nome: z.string().max(200).optional(), documento: z.string().max(60).optional(), nip: z.string().max(30).optional(), instituicao: z.string().max(200).optional(), contacto: z.string().max(60).optional(), email: z.string().max(200).optional(), validoAte: z.string().max(30).nullable().optional(), ativo: z.boolean().optional(), observacoes: z.string().max(600).optional() })
  // a ficha do pessoal da Escola (igual à do Sistema de Pessoal, sem o sensível) e a fotografia: consultadas ao vivo
  r.get('/leitores-biblioteca/:id/ficha', validar({ params: pId }), async (req, res) => res.json(await circulacao.fichaDoPessoal(ctx(req), req.dados.params.id)))
  r.get('/leitores-biblioteca/:id/foto', validar({ params: pId }), async (req, res) => {
    const f = await circulacao.fotoDoPessoal(ctx(req), req.dados.params.id)
    if (!f) return res.status(404).json({ erro: 'Sem fotografia.', codigo: 'nao_encontrado' })
    res.set('Cache-Control', 'private, no-store').type(f.tipo).send(f.dados)
  })
  r.get('/leitores-biblioteca', validar({ query: z.object({ q: z.string().max(100).default(''), tipo: z.string().max(20).default('') }) }), async (req, res) => res.json(await leitura.leitores(ctx(req), req.dados.query)))
  r.post('/leitores-biblioteca', validar({ body: leitorB }), async (req, res) => res.status(201).json(await leitura.criarLeitor(ctx(req), req.dados.body)))
  r.put('/leitores-biblioteca/:id', validar({ params: pId, body: leitorB }), async (req, res) => res.json(await leitura.editarLeitor(ctx(req), req.dados.params.id, req.dados.body)))
  r.post('/leitores-biblioteca/importar', validar({ body: z.object({ linhas: linhas.max(5000), tipo: z.string().max(20).default('efectivo'), simular: z.boolean().default(true) }) }), async (req, res) => res.json(await leitura.importarLeitores(ctx(req), req.dados.body)))

  // salas de leitura: as salas, quem lá está, entradas, saídas e os livros lidos lá dentro
  const periodo = z.object({ abre: z.string().max(5), fecha: z.string().max(5) })
  const horario = z.object({ semana: z.record(z.string().regex(/^[0-6]$/), z.array(periodo).max(4)), encerramentos: z.array(z.object({ de: z.string().max(10), ate: z.string().max(10).optional(), motivo: z.string().max(200).optional() })).max(60).default([]), nota: z.string().max(600).default('') })
  const sala = z.object({ nome: z.string().max(100).optional(), lugares: z.coerce.number().int().optional(), descricao: z.string().max(400).optional(), ativa: z.boolean().optional(), ordem: z.coerce.number().int().optional(), horario: horario.nullable().optional() })
  // o horário (configurado pelo bibliotecário) e a planta (estantes e prateleiras)
  r.get('/horario', async (req, res) => res.json(await leitura.horario(ctx(req))))
  r.put('/horario', validar({ body: horario }), async (req, res) => res.json(await leitura.guardarHorario(ctx(req), req.dados.body)))
  const estante = z.object({ codigo: z.string().max(20).optional(), nome: z.string().max(100).optional(), local: z.string().max(100).optional(), prateleiras: z.coerce.number().int().optional(), assuntos: z.string().max(150).optional(), ordem: z.coerce.number().int().optional() })
  r.get('/estantes', async (req, res) => res.json(await leitura.estantes(ctx(req))))
  r.post('/estantes', validar({ body: estante }), async (req, res) => res.status(201).json(await leitura.guardarEstante(ctx(req), null, req.dados.body)))
  r.put('/estantes/:id', validar({ params: pId, body: estante }), async (req, res) => res.json(await leitura.guardarEstante(ctx(req), req.dados.params.id, req.dados.body)))
  r.get('/estantes/:id/exemplares', validar({ params: pId }), async (req, res) => res.json(await leitura.exemplaresDaEstante(ctx(req), req.dados.params.id)))
  r.get('/exemplares-procurar', validar({ query: z.object({ q: z.string().max(100).default('') }) }), async (req, res) => res.json(await leitura.procurarExemplares(ctx(req), req.dados.query.q)))
  r.post('/estantes/:id/arrumar', validar({ params: pId, body: z.object({ codigo: z.string().max(60).optional(), exemplarId: E.idNumerico.optional(), prateleira: z.coerce.number().int().optional(), tirar: z.boolean().optional() }) }), async (req, res) => res.json(await leitura.arrumar(ctx(req), req.dados.params.id, req.dados.body)))
  r.delete('/estantes/:id', validar({ params: pId }), async (req, res) => res.json(await leitura.apagarEstante(ctx(req), req.dados.params.id)))
  r.get('/salas', async (req, res) => res.json(await leitura.salas(ctx(req))))
  r.post('/salas', validar({ body: sala }), async (req, res) => res.status(201).json(await leitura.criarSala(ctx(req), req.dados.body)))
  r.put('/salas/:id', validar({ params: pId, body: sala }), async (req, res) => res.json(await leitura.editarSala(ctx(req), req.dados.params.id, req.dados.body)))
  r.post('/entradas', validar({ body: z.object({ salaId: E.idNumerico, contaId: E.idNumerico.nullable().optional(), leitorId: E.idNumerico.nullable().optional(), nome: z.string().max(200).optional(), documento: z.string().max(60).optional(), motivo: z.string().max(200).optional(), lugar: z.string().max(30).optional() }) }), async (req, res) => res.status(201).json(await leitura.entrar(ctx(req), req.dados.body)))
  r.post('/entradas/:id/saida', validar({ params: pId }), async (req, res) => res.json(await leitura.sair(ctx(req), req.dados.params.id)))
  r.post('/entradas/:id/consultas', validar({ params: pId, body: z.object({ codigo: z.string().max(60) }) }), async (req, res) => res.status(201).json(await leitura.consultar(ctx(req), req.dados.params.id, req.dados.body)))
  r.post('/consultas/devolver', validar({ body: z.object({ consultaId: E.idNumerico.optional(), codigo: z.string().max(60).optional() }) }), async (req, res) => res.json(await leitura.devolverConsulta(ctx(req), req.dados.body)))
  r.get('/visitas', validar({ query: z.object({ de: z.string().max(30).optional(), ate: z.string().max(30).optional() }) }), async (req, res) => res.json(await leitura.visitas(ctx(req), req.dados.query)))

  // visitas marcadas no site: a lista (com a verificação dos livros), encaminhar ao Comandante, «chegou» e «faltou»
  const ag = servicos.biblioteca.agendamentos
  r.get('/agendamentos/contagem', async (req, res) => res.json({ porVerificar: await ag.contarPorVerificar(ctx(req)) }))
  // os e-mails que recebem cada pedido novo (além dos avisos no telemóvel de quem os ligou)
  r.get('/agendamentos/avisos', async (req, res) => res.json(await ag.configAvisos(ctx(req))))
  r.put('/agendamentos/avisos', validar({ body: z.object({ emails: z.array(z.string().max(150)).max(10) }) }), async (req, res) => res.json(await ag.guardarConfigAvisos(ctx(req), req.dados.body)))
  r.get('/agendamentos', validar({ query: z.object({ de: z.string().max(10).optional(), ate: z.string().max(10).optional(), estado: z.string().max(20).default('') }) }), async (req, res) => res.json(await ag.listar(ctx(req), req.dados.query)))
  r.post('/agendamentos/:id/encaminhar', validar({ params: pId, body: z.object({ parecer: z.string().max(900).optional(), livros: z.array(z.object({ titulo: z.string().max(250), temos: z.boolean(), nota: z.string().max(250).optional() })).max(10).optional() }) }), async (req, res) => res.json(await ag.encaminhar(ctx(req), req.dados.params.id, req.dados.body)))
  r.get('/agendamentos/:id/credencial', validar({ params: pId }), async (req, res) => enviarFicheiro(req, res, await ag.credencial(ctx(req), req.dados.params.id)))
  r.post('/agendamentos/:id/faltou', validar({ params: pId }), async (req, res) => res.json(await ag.faltou(ctx(req), req.dados.params.id)))
  r.post('/agendamentos/:id/chegou', validar({ params: pId, body: z.object({ salaId: E.idNumerico }) }), async (req, res) => res.status(201).json(await ag.chegou(ctx(req), req.dados.params.id, req.dados.body)))

  // sugestões de aquisição, inventário e relatórios
  r.get('/sugestoes', validar({ query: z.object({ estado: z.string().max(20).default('') }) }), async (req, res) => res.json(await leitura.sugestoes(ctx(req), req.dados.query)))
  r.put('/sugestoes/:id', validar({ params: pId, body: z.object({ estado: z.string().max(20), resposta: z.string().max(1200).optional() }) }), async (req, res) => res.json(await leitura.responderSugestao(ctx(req), req.dados.params.id, req.dados.body)))
  r.get('/inventario', async (req, res) => res.json(await leitura.inventario(ctx(req))))
  r.post('/inventario', validar({ body: z.object({ notas: z.string().max(400).optional() }) }), async (req, res) => res.json(await leitura.iniciarInventario(ctx(req), req.dados.body)))
  r.post('/inventario/verificar', validar({ body: z.object({ codigo: z.string().max(60) }) }), async (req, res) => res.json(await leitura.verificar(ctx(req), req.dados.body)))
  r.post('/inventario/terminar', validar({ body: z.object({ marcarPerdidos: z.boolean().default(false) }) }), async (req, res) => res.json(await leitura.terminarInventario(ctx(req), req.dados.body)))
  r.get('/relatorio', validar({ query: z.object({ de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }), async (req, res) => res.json(await leitura.relatorio(ctx(req), req.dados.query)))
  // ofertas de acervo à Escola e a catalogação automática
  const dataOpc = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
  const doacao = z.object({ doador: z.string().max(200), tipoDoador: z.enum(['instituicao', 'particular']).optional(), contacto: z.string().max(200).optional(), data: dataOpc, documento: z.string().max(200).optional(), observacoes: z.string().max(2000).optional() })
  const txt = (n) => z.union([z.string().max(n), z.number()]).optional().transform((v) => (v == null ? undefined : String(v)))
  const entrada = z.object({ isbn: txt(20), titulo: txt(500), autores: z.union([z.string().max(1000), z.array(z.string().max(200)).max(20)]).optional(), ano: z.union([z.number(), z.string().max(10)]).optional(), editora: txt(300), assuntos: z.union([z.string().max(1000), z.array(z.string().max(100)).max(20)]).optional(), idioma: z.string().max(5).optional(), quantidade: z.union([z.number(), z.string().max(5)]).optional() })
  const catalogar = z.object({ entradas: z.array(entrada).min(1).max(2000), estanteId: z.union([z.number().int(), z.null()]).optional(), prateleira: z.string().max(20).optional(), simular: z.boolean().optional() })
  r.get('/doacoes', async (req, res) => res.json(await doacoes.listar(ctx(req))))
  r.post('/doacoes', validar({ body: doacao }), async (req, res) => res.status(201).json(await doacoes.guardar(ctx(req), null, req.dados.body)))
  r.get('/doacoes/:id', validar({ params: pId }), async (req, res) => res.json(await doacoes.doacao(ctx(req), req.dados.params.id)))
  r.put('/doacoes/:id', validar({ params: pId, body: doacao }), async (req, res) => res.json(await doacoes.guardar(ctx(req), req.dados.params.id, req.dados.body)))
  r.post('/doacoes/:id/catalogar', validar({ params: pId, body: catalogar }), async (req, res) => res.json(await doacoes.catalogar(ctx(req), req.dados.params.id, req.dados.body)))
  // quem assina (do Pessoal) e os relatórios para imprimir
  r.get('/assinantes', async (req, res) => res.json(await doacoes.assinantes(ctx(req))))
  r.get('/relatorios/:tipo', validar({ params: z.object({ tipo: z.string().max(30) }), query: z.object({ de: dataOpc, ate: dataOpc }) }), async (req, res) => res.json(await relatorios.relatorio(ctx(req), req.dados.params.tipo, req.dados.query)))
  return r
}
