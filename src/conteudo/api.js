// Endereço da API (definido no build: VITE_API_URL). Sem ele, o site usa só os conteúdos locais.
// «mesma-origem»: a API está no mesmo endereço das páginas (/api), seja qual for o domínio — é o que leva o
// pacote de instalação da Escola, que só conhece o domínio na instalação.
const URL_BUILD = import.meta.env.VITE_API_URL || ''
const BASE = (URL_BUILD === 'mesma-origem' ? (typeof window === 'undefined' ? '' : window.location.origin) : URL_BUILD).replace(/\/$/, '')
// o Sistema da Revista no servidor do site: o painel abre em /sistema-revista/ e a API dele está em /sistema-revista/api
// (o /Revista do site é a página de leitura das revistas)
const NA_REVISTA = typeof window !== 'undefined' && /^\/sistema-revista(\/|$)/.test(window.location.pathname)
// o Sistema do Comandante, do mesmo modo, em /sistema-comandante/
const NO_COMANDANTE = typeof window !== 'undefined' && /^\/sistema-comandante(\/|$)/.test(window.location.pathname)
export const API_URL = NA_REVISTA && BASE ? `${window.location.origin}/sistema-revista` : NO_COMANDANTE && BASE ? `${window.location.origin}/sistema-comandante` : BASE

export async function pedido(caminho, opcoes = {}) {
  if (!API_URL) throw new Error('API não configurada')
  const resposta = await fetch(`${API_URL}${caminho}`, {
    ...opcoes,
    // com ficheiros (FormData) o navegador põe o tipo e a fronteira
    headers: { ...(typeof FormData !== 'undefined' && opcoes.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...opcoes.headers },
  })
  if (resposta.status === 204) return null
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) {
    const erro = new Error(dados.erro || `Erro ${resposta.status}`)
    erro.estado = resposta.status
    erro.campo = dados.campo // campo do formulário com o problema (quando a API o indica)
    throw erro
  }
  return dados
}

// identificador anónimo e persistente deste navegador (para os gostos)
export function idVisitante() {
  try {
    let id = localStorage.getItem('esgfaa-visitante')
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem('esgfaa-visitante', id)
    }
    return id
  } catch {
    return 'anonimo-sem-armazenamento'
  }
}
