import crypto from 'node:crypto'

/*
  O «nada consta» da Biblioteca para a Gestão Escolar: antes dos diplomas, os livros que cada estudante ainda tem.
  Na mesma instalação pergunta-se ao serviço da biblioteca; com os sistemas separados, à Biblioteca da rede interna
  (BIBLIOTECA_API_URL), num pedido assinado com a chave partilhada. Sem resposta, diz que não se pôde saber.
*/
export function criarNadaConsta({ local = null, url = '', chave = '', enviar = fetch, agora = () => Date.now() }) {
  async function remoto(contaIds) {
    const porConta = {}
    for (let i = 0; i < contaIds.length; i += 50) {
      const corpo = JSON.stringify({ contaIds: contaIds.slice(i, i + 50) })
      const data = String(Math.floor(agora() / 1000))
      const r = await enviar(`${url}/api/integracao/pessoal/pendencias`, {
        method: 'POST', body: corpo, signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json', 'X-Pessoal-Data': data, 'X-Pessoal-Assinatura': crypto.createHmac('sha256', chave).update(`${data}.${corpo}`).digest('hex') },
      })
      if (!r.ok) throw new Error(`A Biblioteca respondeu ${r.status}.`)
      Object.assign(porConta, (await r.json()).porConta ?? {})
    }
    return porConta
  }
  return {
    ligada: Boolean(local || (url && chave)),
    // { porConta: { [contaId]: [livros] }, erro }
    async porContas(ids) {
      const lista = [...new Set(ids)].filter((n) => Number.isSafeInteger(n) && n > 0)
      if (!lista.length) return { porConta: {}, erro: null }
      try {
        if (local) return { porConta: (await local({ contaIds: lista })).porConta, erro: null }
        if (url && chave) return { porConta: await remoto(lista), erro: null }
        return { porConta: {}, erro: null, desligada: true }
      } catch (e) {
        return { porConta: {}, erro: `Não se pôde saber os livros por devolver: ${e.message}` }
      }
    },
  }
}
