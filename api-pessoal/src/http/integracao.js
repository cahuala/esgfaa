import crypto from 'node:crypto'
import express from 'express'
import { z } from 'zod'
import { semSeloCiber } from './ciberseguranca.js'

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
  r.post('/ficha', ...receber(pessoa), async (req, res, next) => { try { res.json(await servicos.consultaFichas.ficha(req.dados.pessoaId, req.sistema, req.ip)) } catch (e) { next(e) } })
  r.post('/foto', ...receber(pessoa), async (req, res, next) => {
    try {
      const f = await servicos.consultaFichas.foto(req.dados.pessoaId)
      if (!f) return res.status(404).json({ erro: 'Sem fotografia.', codigo: 'nao_encontrado' })
      // o tipo pelo conteúdo (as fotografias guardam-se em JPEG, PNG ou WEBP)
      res.type(f.subarray(0, 4).toString('latin1') === 'RIFF' ? 'image/webp' : f[0] === 0x89 ? 'image/png' : 'image/jpeg').send(f)
    } catch (e) { next(e) }
  })
  return r
}
