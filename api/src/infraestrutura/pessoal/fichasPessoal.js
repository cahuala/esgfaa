import crypto from 'node:crypto'

/*
  A consulta da ficha no Sistema de Pessoal (só ele guarda os dados pessoais). A Gestão Escolar e a Biblioteca
  guardam só a identificação (nome, NIP, posto, ramo, unidade); quando um ecrã ou um documento precisa do resto
  (telefone, data de nascimento, naturalidade, habilitação, função…), pede-o aqui, num pedido assinado com a chave
  partilhada (INTEGRACAO_CHAVE), e junta-o só à resposta — nunca à base de dados. As respostas ficam um minuto em
  memória (a mesma lista impressa duas vezes não pergunta duas vezes). Sem ligação, devolve vazio: as colunas
  saem em branco e o ecrã diz que o Pessoal não respondeu.
*/
export const CAMPOS_DO_PESSOAL = ['telefone', 'genero', 'dataNascimento', 'naturalidade', 'provincia', 'nacionalidade', 'habilitacao', 'areaFormacao', 'funcaoActual', 'especialidade']
const VALIDADE_MS = 60_000

export function criarFichasPessoal({ url, chave, sistema = '', enviar = fetch, agora = () => Date.now() }) {
  const cache = new Map()
  const ligada = Boolean(url && chave)
  async function pedir(corpoObj) {
    const corpo = JSON.stringify(corpoObj)
    const data = String(Math.floor(agora() / 1000))
    const assinatura = crypto.createHmac('sha256', chave).update(`${data}.${corpo}`).digest('hex')
    const r = await enviar(`${url}/api/integracao/fichas`, {
      method: 'POST', body: corpo, signal: AbortSignal.timeout(8_000),
      headers: { 'Content-Type': 'application/json', 'X-Esg-Data': data, 'X-Esg-Assinatura': assinatura, 'X-Esg-Sistema': sistema },
    })
    if (!r.ok) throw new Error(`O Sistema de Pessoal respondeu ${r.status}.`)
    return r.json()
  }
  // ids: as contas do portal (tipo 'conta') ou as pessoas do Pessoal (tipo 'pessoa'); devolve { [id]: campos }
  async function consultar(tipo, ids) {
    const lista = [...new Set(ids.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))]
    if (!ligada || !lista.length) return { dados: {}, ligada, erro: null }
    const t = agora()
    const faltam = lista.filter((id) => !(cache.get(`${tipo}:${id}`)?.ate > t))
    let erro = null
    for (let i = 0; i < faltam.length; i += 1000) {
      const parte = faltam.slice(i, i + 1000)
      try {
        const r = await pedir(tipo === 'conta' ? { contaIds: parte } : { pessoaIds: parte })
        const veio = tipo === 'conta' ? r.porConta ?? {} : r.porPessoa ?? {}
        for (const id of parte) cache.set(`${tipo}:${id}`, { ate: t + VALIDADE_MS, v: veio[id] ?? null })
      } catch (e) { erro = e.message; break }
    }
    if (cache.size > 20_000) cache.clear()
    const dados = {}
    for (const id of lista) { const c = cache.get(`${tipo}:${id}`); if (c?.v) dados[id] = c.v }
    return { dados, ligada, erro }
  }
  return {
    ligada,
    porContas: (ids) => consultar('conta', ids),
    porPessoas: (ids) => consultar('pessoa', ids),
    // junta os campos do Pessoal aos «dados» de cada conta (só na resposta): lista de { id, dados }
    async completarContas(contas, chaveId = 'id') {
      const r = await consultar('conta', contas.map((c) => c?.[chaveId]))
      for (const c of contas) if (c && r.dados[c[chaveId]]) c.dados = { ...(c.dados ?? {}), ...r.dados[c[chaveId]] }
      return { ligada: r.ligada, erro: r.erro }
    },
  }
}
