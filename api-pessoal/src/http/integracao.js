import crypto from 'node:crypto'
import express from 'express'
import { z } from 'zod'
import { semSeloCiber } from './ciberseguranca.js'
import * as E from './esquemas.js'
import { PAPEIS } from '../aplicacao/sessao.js'

/*
  Entrada dos outros sistemas da rede interna (a Gestão Escolar e a Biblioteca) para consultar a ficha de quem
  precisam — só o Pessoal guarda os dados pessoais. Cada pedido vem assinado com a chave partilhada
  (INTEGRACAO_CHAVE): HMAC-SHA256 de "<data>.<corpo>", com a data (segundos) a menos de 5 minutos.
  Só lê; cada consulta fica na auditoria.
*/
const JANELA_S = 300
const pedido = z.object({ contaIds: z.array(z.number().int().positive()).max(2000).default([]), pessoaIds: z.array(z.number().int().positive()).max(2000).default([]) })

export function rotasIntegracao({ servicos, config }) {
  const r = express.Router()
  // o pedido assinado (chave partilhada, data a menos de 5 minutos) e o corpo validado; null = já respondeu com o erro
  const receber = (esquema) => [express.raw({ type: 'application/json', limit: '200kb' }), (req, res, next) => {
    const chave = config.portal?.chave
    if (!chave) return res.status(404).json({ erro: 'Endereço não encontrado.', codigo: 'nao_encontrado' })
    // só o que passou pela Cibersegurança (com CIBERSEGURANCA_CHAVE)
    const recusa = semSeloCiber(config.ciberseguranca?.chave, req)
    if (recusa) return res.status(403).json(recusa)
    const data = String(req.get('x-esg-data') || '')
    const assinatura = String(req.get('x-esg-assinatura') || '')
    const bruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const esperada = crypto.createHmac('sha256', chave).update(`${data}.`).update(bruto).digest()
    const recebida = /^[0-9a-f]{64}$/.test(assinatura) ? Buffer.from(assinatura, 'hex') : Buffer.alloc(0)
    const atual = /^\d{10}$/.test(data) && Math.abs(Date.now() / 1000 - Number(data)) <= JANELA_S
    if (!atual || recebida.length !== esperada.length || !crypto.timingSafeEqual(recebida, esperada)) return res.status(401).json({ erro: 'Assinatura inválida ou fora de prazo.', codigo: 'nao_autenticado' })
    try { req.dados = esquema.parse(JSON.parse(bruto.toString('utf8'))) } catch { return res.status(400).json({ erro: 'Pedido mal formado.', codigo: 'validacao' }) }
    req.sistema = String(req.get('x-esg-sistema') || '').slice(0, 40)
    res.set('Cache-Control', 'no-store')
    next()
  }]
  const pessoa = z.object({ pessoaId: z.number().int().positive() })
  // o efectivo da Escola (só a identificação e a impressão do NIP/BI) para os outros sistemas criarem os utilizadores
  r.post('/efectivo', ...receber(z.object({}).passthrough()), async (req, res, next) => { try { res.json(await servicos.consultaFichas.efectivoParaUtilizadores(req.sistema, req.ip)) } catch (e) { next(e) } })
  r.post('/fichas', ...receber(pedido), async (req, res, next) => { try { res.json(await servicos.consultaFichas.fichas(req.dados, req.sistema, req.ip)) } catch (e) { next(e) } })
  // a ficha (Identificação, Militar, Formação e Carreira) e a fotografia, para a Biblioteca
  // a ficha do docente que a Administração Escolar completa (a Gestão Escolar mostra e grava aqui; nada fica lá)
  r.post('/ficha-docente', ...receber(z.object({ ref: z.string().regex(/^pessoal-\d{1,9}$/) })), async (req, res, next) => { try { res.json(await servicos.consultaFichas.fichaDocente(req.dados.ref, req.sistema, req.ip)) } catch (e) { next(e) } })
  r.post('/ficha-docente/editar', ...receber(z.object({ ref: z.string().regex(/^pessoal-\d{1,9}$/), quem: z.string().max(120).default(''), dados: E.editarPessoa })), async (req, res, next) => {
    try {
      // só os campos que vieram no pedido (o esquema da ficha põe valores por omissão nos que faltam)
      const enviados = Object.keys(JSON.parse(req.body.toString('utf8')).dados ?? {})
      const dados = Object.fromEntries(enviados.filter((k) => k in req.dados.dados).map((k) => [k, req.dados.dados[k]]))
      res.json(await servicos.consultaFichas.editarDocente(req.dados.ref, dados, req.dados.quem, req.sistema, req.ip))
    } catch (e) { next(e) }
  })
  r.post('/ficha', ...receber(pessoa), async (req, res, next) => { try { res.json(await servicos.consultaFichas.ficha(req.dados.pessoaId, req.sistema, req.ip)) } catch (e) { next(e) } })
  r.post('/foto', ...receber(pessoa), async (req, res, next) => {
    try {
      const f = await servicos.consultaFichas.foto(req.dados.pessoaId)
      if (!f) return res.status(404).json({ erro: 'Sem fotografia.', codigo: 'nao_encontrado' })
      // o tipo pelo conteúdo (as fotografias guardam-se em JPEG, PNG ou WEBP)
      res.type(f.subarray(0, 4).toString('latin1') === 'RIFF' ? 'image/webp' : f[0] === 0x89 ? 'image/png' : 'image/jpeg').send(f)
    } catch (e) { next(e) }
  })
  /*
    A caixa do Comandante no Pessoal (o Sistema do Comandante, instalado na Escola, junta aqui o que é do Pessoal):
    os despachos à espera dele (Secretária digital), o retrato do efectivo, as contas do sistema e a actividade.
    Decide em nome da conta de Comandante deste sistema; fica na auditoria como «(pelo Sistema do Comandante)».
  */
  const doComandante = (req, res, next) => (req.sistema === 'comandante' ? next() : res.status(403).json({ erro: 'Só o Sistema do Comandante.', codigo: 'sem_permissao' }))
  const comandante = async () => {
    const c = await servicos.sessao.bd.utilizador.findFirst({ where: { papel: 'comandante', ativo: true, aguardaDespacho: false }, orderBy: { id: 'asc' } })
    return { ...(c ?? { id: null, papel: 'comandante', permissoes: null }), nome: `${c?.nome ?? 'Comandante'} (pelo Sistema do Comandante)`, email: `${c?.email ?? 'comandante'} (pelo Sistema do Comandante)` }
  }
  const DECISOES = [{ valor: 'deferido', rotulo: 'Deferir' }, { valor: 'indeferido', rotulo: 'Indeferir', motivo: true }]
  r.post('/comandante/pendentes', ...receber(z.object({}).passthrough()), doComandante, async (req, res, next) => {
    try {
      const l = await servicos.despachos.pendentesDe({})
      res.json({ sistema: 'pessoal', nome: 'Pessoal e Quadros', itens: l.map((x) => ({ colecao: 'despacho', id: String(x.id), titulo: `${x.tipoNome}: ${x.resumo}`, resumo: x.pessoa ? `${x.pessoa.nome}${x.pessoa.nip ? ` · NIP ${x.pessoa.nip}` : ''}` : '', pedidoPor: x.pedidoPor, pedidoEm: x.pedidoEm, decisoes: DECISOES })) })
    } catch (e) { next(e) }
  })
  r.post('/comandante/decidir', ...receber(z.object({ colecao: z.literal('despacho'), id: z.string().regex(/^\d{1,9}$/), decisao: z.enum(['deferido', 'indeferido']), motivo: z.string().max(2000).optional() })), doComandante, async (req, res, next) => {
    try { res.json(await servicos.despachos.decidir(await comandante(), Number(req.dados.id), { decisao: req.dados.decisao, despacho: req.dados.motivo ?? '' })) } catch (e) { next(e) }
  })
  // o retrato do efectivo (os números do painel do Pessoal; nada de dados pessoais)
  r.post('/comandante/resumo', ...receber(z.object({}).passthrough()), doComandante, async (req, res, next) => {
    try {
      const d = await servicos.painel.resumo(await comandante())
      const g = d.graficos ?? {}
      const so = (l) => (l ?? []).map((x) => ({ rotulo: x.rotulo, valor: x.valor }))
      res.json({ sistema: 'pessoal', pessoal: { totais: d.totais, academicos: { estudantes: d.academicos?.estudantes ?? 0, colaboradores: d.academicos?.colaboradores ?? 0, docentesEfectivos: d.academicos?.docentesEfectivos ?? 0, anoLetivo: d.academicos?.anoLetivo ?? '', cursos: so(d.academicos?.cursos), porAno: d.academicos?.porAno ?? [] }, ramo: so(g.ramo), categoria: so(g.categoria), situacao: so(g.situacao), vinculo: so(g.vinculo) }, saude: { copia: servicos.copias.estadoAutomatica(), teste: servicos.copias.estadoEnsaio(), sincronizacao: null } })
    } catch (e) { next(e) }
  })
  r.post('/comandante/utilizadores', ...receber(z.object({}).passthrough()), doComandante, async (req, res, next) => {
    try {
      const l = await servicos.sessao.listar(await comandante())
      res.json({ papeis: Object.entries(PAPEIS).map(([id, p]) => ({ id, nome: p.nome })), utilizadores: l.map((u) => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel, nomePapel: u.papelNome ?? u.papel, ativo: u.ativo, ultimoAcesso: u.ultimoAcesso ?? null, aprovacao: Boolean(u.aguardaDespacho) })) })
    } catch (e) { next(e) }
  })
  // bloquear, desbloquear ou mudar o papel: é a decisão do Comandante (vale logo e obriga a conta a entrar de novo)
  r.post('/comandante/utilizadores/accao', ...receber(z.object({ id: z.number().int().positive(), accao: z.enum(['bloquear', 'desbloquear', 'papel']), papel: z.string().max(60).optional() })), doComandante, async (req, res, next) => {
    try {
      const c = await comandante()
      const { id, accao, papel } = req.dados
      if (c.id === id) return res.status(400).json({ erro: 'A conta do Comandante não se bloqueia daqui.', codigo: 'validacao' })
      if (accao === 'papel' && !PAPEIS[papel]) return res.status(400).json({ erro: 'Papel desconhecido.', codigo: 'validacao' })
      const g = await servicos.sessao.aplicarDespacho(id, accao === 'papel' ? { papel } : { ativo: accao === 'desbloquear' })
      await servicos.auditoria.registar(c, accao === 'papel' ? 'mudar_papel_comandante' : `${accao}_utilizador_comandante`, g.email, accao === 'papel' ? { papel } : {})
      res.json(g)
    } catch (e) { next(e) }
  })
  r.post('/comandante/actividade', ...receber(z.object({ limite: z.number().int().min(1).max(200).optional() }).passthrough()), doComandante, async (req, res, next) => {
    try {
      const l = await servicos.auditoria.listar(await comandante(), {})
      res.json({ total: l.length, actividade: l.slice(0, req.dados.limite ?? 80).map((x) => ({ em: x.quando, quem: x.utilizador, acao: x.acao, alvo: x.alvo ?? '', colecao: '', ip: x.ip ?? '' })) })
    } catch (e) { next(e) }
  })
  return r
}
