import crypto from 'node:crypto'

/*
  Pedido único: as gravações feitas sem ligação ao servidor ficam numa fila no navegador e enviam-se quando ele volta,
  cada uma com um identificador (cabeçalho X-Id-Pedido). Se o envio chegou mas a resposta se perdeu, a página volta a
  enviá-lo: aqui responde-se o mesmo que da primeira vez, sem gravar outra vez. Só as respostas de sucesso se guardam
  (24 horas, até 5000), e só para a mesma sessão (o identificador junta-se à impressão do cookie ou do token).
  Se o mesmo pedido chegar enquanto o primeiro ainda se grava, responde 425 (a página tenta mais tarde).
*/
export function pedidoUnico({ maximo = 5000, validadeMs = 86_400_000, agora = () => Date.now() } = {}) {
  const vistos = new Map()
  const emCurso = new Set()
  const guardar = (chave, estado, corpo) => {
    vistos.set(chave, { estado, corpo, em: agora() })
    if (vistos.size > maximo) vistos.delete(vistos.keys().next().value)
  }
  return (req, res, next) => {
    const id = req.get('X-Id-Pedido')
    if (!id || req.method === 'GET' || req.method === 'OPTIONS' || !/^[\w-]{8,80}$/.test(id)) return next()
    const sessao = crypto.createHash('sha256').update(`${req.get('cookie') ?? ''}|${req.get('authorization') ?? ''}`).digest('hex').slice(0, 24)
    const chave = `${id}|${sessao}`
    const antes = vistos.get(chave)
    if (antes && agora() - antes.em < validadeMs) {
      res.set('X-Pedido-Repetido', '1')
      return antes.estado === 204 ? res.status(204).end() : res.status(antes.estado).json(antes.corpo ?? null)
    }
    if (emCurso.has(chave)) return res.status(425).set('Retry-After', '5').json({ erro: 'Este pedido ainda está a ser gravado.', codigo: 'pedido_em_curso' })
    emCurso.add(chave)
    res.on('close', () => emCurso.delete(chave))
    const json = res.json.bind(res)
    res.json = (corpo) => { if (res.statusCode >= 200 && res.statusCode < 300) guardar(chave, res.statusCode, corpo); return json(corpo) }
    res.on('finish', () => { if (res.statusCode === 204) guardar(chave, 204, undefined) })
    next()
  }
}
