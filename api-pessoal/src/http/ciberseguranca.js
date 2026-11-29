import crypto from 'node:crypto'

/*
  A passagem da Cibersegurança (decisão da Escola): o Pessoal manda os pedidos aos outros sistemas pelo Sistema de
  Cibersegurança (CIBERSEGURANCA_URL), que os verifica e só então os entrega; e só aceita as consultas que chegam
  de lá, com o selo dela (CIBERSEGURANCA_CHAVE). É o mesmo esquema de api/src/aplicacao/passagem.js.
*/
const HMAC = (chave, texto) => crypto.createHmac('sha256', chave).update(texto).digest('hex')
const iguais = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
const assinaturaDoRemetente = (h) => String(h['x-pessoal-assinatura'] ?? h['x-esg-assinatura'] ?? h['x-assinatura'] ?? '')

export function viaCiberseguranca(buscar, url) {
  if (!url) return buscar
  const base = url.replace(/\/$/, '')
  return (destino, opcoes = {}) => buscar(`${base}/api/passagem`, { ...opcoes, headers: { ...(opcoes.headers ?? {}), 'X-Esg-Destino': String(destino) } })
}

export function semSeloCiber(chave, req, agora = Date.now()) {
  if (!chave) return null
  const data = String(req.get('x-ciber-data') || '')
  const ass = String(req.get('x-ciber-assinatura') || '')
  const h = { 'x-pessoal-assinatura': req.get('x-pessoal-assinatura'), 'x-esg-assinatura': req.get('x-esg-assinatura'), 'x-assinatura': req.get('x-assinatura') }
  const caminho = (req.originalUrl || '').split('?')[0]
  if (!/^\d{9,12}$/.test(data) || Math.abs(agora / 1000 - Number(data)) > 300 || !iguais(HMAC(chave, `${data}.${caminho}.${assinaturaDoRemetente(h)}`), ass)) {
    return { erro: 'Só se aceitam pedidos que passaram pela Cibersegurança.', codigo: 'sem_ciberseguranca' }
  }
  return null
}
