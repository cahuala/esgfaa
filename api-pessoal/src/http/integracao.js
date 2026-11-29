import crypto from 'node:crypto'
import express from 'express'
import { z } from 'zod'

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
  r.post('/fichas', express.raw({ type: 'application/json', limit: '200kb' }), async (req, res, next) => {
    try {
      const chave = config.portal?.chave
      if (!chave) return res.status(404).json({ erro: 'Endereço não encontrado.', codigo: 'nao_encontrado' })
      const data = String(req.get('x-esg-data') || '')
      const assinatura = String(req.get('x-esg-assinatura') || '')
      const bruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
      const esperada = crypto.createHmac('sha256', chave).update(`${data}.`).update(bruto).digest()
      const recebida = /^[0-9a-f]{64}$/.test(assinatura) ? Buffer.from(assinatura, 'hex') : Buffer.alloc(0)
      const atual = /^\d{10}$/.test(data) && Math.abs(Date.now() / 1000 - Number(data)) <= JANELA_S
      if (!atual || recebida.length !== esperada.length || !crypto.timingSafeEqual(recebida, esperada)) return res.status(401).json({ erro: 'Assinatura inválida ou fora de prazo.', codigo: 'nao_autenticado' })
      let d
      try { d = pedido.parse(JSON.parse(bruto.toString('utf8'))) } catch { return res.status(400).json({ erro: 'Pedido mal formado.', codigo: 'validacao' }) }
      const sistema = String(req.get('x-esg-sistema') || '').slice(0, 40)
      res.set('Cache-Control', 'no-store').json(await servicos.consultaFichas.fichas(d, sistema, req.ip))
    } catch (e) { next(e) }
  })
  return r
}
