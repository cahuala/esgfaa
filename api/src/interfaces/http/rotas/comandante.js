import crypto from 'node:crypto'
import express from 'express'
import { z } from 'zod'
import { Actor } from '../../../dominio/identidade/actor.js'
import { TODAS, permissoesDoSistema } from '../../../dominio/identidade/permissoes.js'
import { criarPorAprovar } from './porAprovar.js'

/*
  A caixa do Comandante neste sistema, para o Sistema do Comandante (que junta num só lugar o que o Comandante
  decide em todos os sistemas). O pedido vem assinado com a chave partilhada dos sistemas (INTEGRACAO_CHAVE):
  HMAC-SHA256 de "<data>.<corpo>", com a data a menos de 5 minutos (e, havendo Cibersegurança, com o selo dela).
  Decide-se aqui, em nome do Comandante deste sistema (a conta com o papel de Comandante): fica na auditoria como
  «<nome> (pelo Sistema do Comandante)».
    POST /pendentes  { }                                   → { sistema, nome, itens: [{ colecao, id, titulo, … decisoes }] }
    POST /decidir    { colecao, id, decisao, motivo? }     → o resultado da decisão
*/
const JANELA_S = 300
const DECISOES = {
  normal: [{ valor: 'aprovar', rotulo: 'Aprovar' }, { valor: 'recusar', rotulo: 'Recusar', motivo: true }],
  distribuicao_docente: [{ valor: 'aprovar', rotulo: 'Aprovar' }, { valor: 'refazer', rotulo: 'Mandar mudar', motivo: true }, { valor: 'rejeitar', rotulo: 'Rejeitar', motivo: true }],
  revista: [{ valor: 'aprovar', rotulo: 'Aprovar' }, { valor: 'correcoes', rotulo: 'Pedir correcções', motivo: true }, { valor: 'recusar', rotulo: 'Recusar', motivo: true }],
}
const NOMES = { completo: 'Gestão (todos)', escolar: 'Gestão Escolar', site: 'Gestão do Site', biblioteca: 'Biblioteca', revista: 'Revista', ciberseguranca: 'Cibersegurança' }

export function rotasComandante({ servicos, config, sistema, contentor }) {
  const r = express.Router()
  const receber = (esquema) => [express.raw({ type: 'application/json', limit: '100kb' }), (req, res, next) => {
    const chave = config.chaveIntegracaoPessoal
    if (!chave) return res.status(404).json({ erro: 'Endereço não encontrado.', codigo: 'nao_encontrado' })
    const data = String(req.get('x-esg-data') || '')
    const assinatura = String(req.get('x-esg-assinatura') || '')
    const bruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const esperada = crypto.createHmac('sha256', chave).update(`${data}.`).update(bruto).digest()
    const recebida = /^[0-9a-f]{64}$/.test(assinatura) ? Buffer.from(assinatura, 'hex') : Buffer.alloc(0)
    const atual = /^\d{10}$/.test(data) && Math.abs(Date.now() / 1000 - Number(data)) <= JANELA_S
    if (!atual || recebida.length !== esperada.length || !crypto.timingSafeEqual(recebida, esperada)) return res.status(401).json({ erro: 'Assinatura inválida ou fora de prazo.', codigo: 'nao_autenticado' })
    try { req.dados = esquema.parse(JSON.parse(bruto.toString('utf8') || '{}')) } catch { return res.status(400).json({ erro: 'Pedido mal formado.', codigo: 'validacao' }) }
    res.set('Cache-Control', 'no-store')
    next()
  }]
  // o Comandante deste sistema (a conta activa com o papel de Comandante); sem ela, decide-se como «Comandante»
  const comandante = async () => {
    const u = (await contentor.repositorios.utilizadores.listar()).find((x) => x.papel === 'comandante' && x.ativo)
    const actor = new Actor({ id: u?.id ?? null, nome: `${u?.nome ?? 'Comandante'} (pelo Sistema do Comandante)`, email: u?.email ?? '', papel: 'comandante', departamento: '', permissoes: permissoesDoSistema(TODAS, sistema) })
    return { actor, ip: '', agente: 'Sistema do Comandante', temConta: Boolean(u) }
  }
  const porAprovar = sistema === 'revista' ? null : criarPorAprovar(servicos)

  r.post('/pendentes', ...receber(z.object({}).passthrough()), async (req, res, next) => {
    try {
      const c = await comandante()
      let itens = []
      // na Revista, o Comandante decide como director: precisa da conta dele no Sistema da Revista
      if (sistema === 'revista' && !c.temConta) itens = []
      else if (sistema === 'revista') {
        const l = await servicos.revista.listar(c, { estado: 'em_decisao' })
        itens = l.textos.filter((t) => !t.euDecidi).map((t) => ({ colecao: 'revista_texto', id: String(t.id), tipo: 'revista', titulo: `${t.titulo} (${t.codigo})`, resumo: [t.tipo, t.instituicao, t.pareceres && `pareceres ${t.pareceres}`, `${t.aprovacoes} aprovação(ões)`].filter(Boolean).join(' · '), pedidoEm: t.atualizadoEm, ligacao: `/revista/textos/${t.id}`, decisoes: DECISOES.revista }))
      } else if (sistema !== 'ciberseguranca') {
        itens = (await porAprovar.listar(c)).map((x) => ({ ...x, decisoes: DECISOES[x.colecao] ?? DECISOES.normal }))
      }
      res.json({ sistema, nome: NOMES[sistema] ?? sistema, painel: config.urlPainel || '', itens })
    } catch (e) { next(e) }
  })
  r.post('/decidir', ...receber(z.object({ colecao: z.string().max(40), id: z.string().max(200), decisao: z.string().max(30), motivo: z.string().max(2000).optional() })), async (req, res, next) => {
    try {
      const c = await comandante()
      const { colecao, id, decisao, motivo } = req.dados
      if (sistema === 'revista') {
        if (!c.temConta) return res.status(409).json({ erro: 'O Sistema da Revista ainda não tem a conta do Comandante (papel «Comandante»).', codigo: 'conflito' })
        if (colecao !== 'revista_texto' || !['aprovar', 'correcoes', 'recusar'].includes(decisao)) return res.status(400).json({ erro: 'Decisão desconhecida.', codigo: 'validacao' })
        return res.json(await servicos.revista.decidir(c, Number(id), { decisao, motivo: motivo ?? '' }))
      }
      if (!['aprovar', 'recusar', 'refazer', 'rejeitar'].includes(decisao)) return res.status(400).json({ erro: 'Decisão desconhecida.', codigo: 'validacao' })
      res.json(await porAprovar.decidir(c, colecao, id, { decisao, motivo }))
    } catch (e) { next(e) }
  })
  return r
}
