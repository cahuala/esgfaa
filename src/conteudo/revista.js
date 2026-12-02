/*
  O Sistema da Revista está no mesmo servidor do site, em /sistema-revista (com a sua própria base de dados): o site
  envia-lhe os textos das instituições (a página «Enviar um texto») e lê dele os números publicados. Noutro
  endereço, define-se no build VITE_REVISTA_URL.
*/
const URL_BUILD = import.meta.env.VITE_REVISTA_URL || ''
export const REVISTA_URL = (URL_BUILD || (typeof window === 'undefined' ? '' : `${window.location.origin}/sistema-revista`)).replace(/\/$/, '')

export async function pedirRevista(caminho, opcoes = {}) {
  const r = await fetch(`${REVISTA_URL}/api/revista${caminho}`, opcoes)
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`)
  return j
}

// os números publicados no Sistema da Revista, no formato das revistas do site (capa, PDF, sumário com as páginas)
export async function numerosPublicados(lingua = 'pt') {
  const l = await pedirRevista(`/numeros?lingua=${encodeURIComponent(lingua)}`)
  return l.map((n) => ({
    slug: n.slug, numero: `N.º ${n.numero}`, titulo: n.titulo, data: n.data, resumo: n.resumo, sumario: n.sumario,
    capa: n.temCapa ? `${REVISTA_URL}/api/revista/numeros/${n.id}/capa` : '', pdf: `${REVISTA_URL}/api/revista/numeros/${n.id}/pdf?lingua=${n.lingua}`,
    _lingua: n.lingua, doSistema: true,
  }))
}
