/*
  Línguas do sistema (site, portal e painel). O português é o original; as outras usam os dicionários
  (interface) e as traduções publicadas (conteúdos do site). O que faltar aparece em português.
  A língua lê-se no arranque; mudar de língua recarrega a página (tudo é desenhado de novo).
*/
export const LINGUAS = [
  { codigo: 'pt', nome: 'Português', curto: 'PT', local: 'pt-PT' },
  { codigo: 'en', nome: 'English', curto: 'EN', local: 'en-GB' },
  { codigo: 'fr', nome: 'Français', curto: 'FR', local: 'fr-FR' },
  { codigo: 'es', nome: 'Español', curto: 'ES', local: 'es-ES' },
  // o russo só na Revista (edição Angola — Rússia): as páginas da revista no site e o Sistema da Revista
  { codigo: 'ru', nome: 'Русский', curto: 'RU', local: 'ru-RU', soRevista: true },
]
const CODIGOS = LINGUAS.map((l) => l.codigo)
// estamos na Revista? (no site, /Revista…; o Sistema da Revista, em /sistema-revista)
export function naRevista() {
  if (typeof window === 'undefined') return false
  const c = window.location.pathname
  return /^\/Revista(\/|$)/i.test(c) || c.includes('/sistema-revista') || window.__ESG_SISTEMA__ === 'revista'
}
// as línguas para escolher aqui (o russo só na Revista)
export const linguasDaqui = () => LINGUAS.filter((l) => !l.soRevista || naRevista())
const CHAVE = 'esgfaa-lingua'

// ?lang=en no endereço ou a escolha anterior; sem isso, português (a língua da Escola)
export function linguaInicial() {
  try {
    const daUrl = new URLSearchParams(window.location.search || window.location.hash.split('?')[1] || '').get('lang')
    const valida = (c) => CODIGOS.includes(c) && (!LINGUAS.find((l) => l.codigo === c).soRevista || naRevista())
    if (valida(daUrl)) return daUrl
    const guardada = localStorage.getItem(CHAVE)
    if (valida(guardada)) return guardada
  } catch { /* sem armazenamento ou fora do navegador */ }
  return 'pt'
}

let atual = typeof window === 'undefined' ? 'pt' : linguaInicial()
let dicionario = {}
let daInterface = new Set()
let daInterfaceSemNumeros = new Set()
// «6 non lue(s)», «0 aujourd'hui · 0 J'aime»: sem os números, cada parte é um texto da interface
const semNumeros = (s) => s.replace(/\{\w+\}/g, '').replace(/[+-]?\d+(?:[.,:]\d+)*\s*%?/g, '').replace(/\s+/g, ' ').trim()

export const linguaAtual = () => atual
// a outra língua de um título bilingue da Revista: em russo, o português; nas outras, o russo
export const outraLingua = (pt, ru) => (atual === 'ru' ? { texto: pt, lang: 'pt' } : { texto: ru, lang: 'ru' })
// texto que já é uma tradução da interface (não vai ao tradutor automático)
export const eTextoDaInterface = (s) => daInterface.has(s) || s.split(/\s+[·|—]\s+/).every((p) => !/\p{L}{2}/u.test(p) || daInterface.has(p) || daInterfaceSemNumeros.has(semNumeros(p)))
export const localAtual = () => LINGUAS.find((l) => l.codigo === atual).local

export function definirLingua(codigo) {
  atual = CODIGOS.includes(codigo) ? codigo : 'pt'
  try { localStorage.setItem(CHAVE, atual) } catch { /* sem armazenamento */ }
  if (typeof document !== 'undefined') document.documentElement.lang = atual
}

// carrega o dicionário da língua atual (antes de desenhar a aplicação)
export async function prepararLingua() {
  definirLingua(atual)
  if (atual === 'pt') { dicionario = {}; return }
  const { dicionarioDe } = await import('./dicionarios')
  dicionario = dicionarioDe(atual)
  daInterface = new Set(Object.values(dicionario))
  daInterfaceSemNumeros = new Set([...daInterface].map(semNumeros).filter(Boolean))
}

// muda de língua e recarrega (sem o ?lang= do endereço, que mandaria na escolha)
export function mudarLingua(codigo) {
  definirLingua(codigo)
  const url = new URL(window.location.href)
  if (!url.searchParams.has('lang')) { window.location.reload(); return }
  // nos painéis (endereços com #) um replace() só com o # igual não recarrega a página
  url.searchParams.delete('lang')
  window.location.replace(url.toString())
}

/*
  Texto da interface na língua atual. A chave é o próprio texto em português;
  {nome} é substituído pelos valores dados: t('Faltam {n} dias', { n: 3 }).
*/
export function t(texto, valores) {
  const r = (atual === 'pt' ? texto : dicionario[texto]) ?? texto
  if (!valores) return r
  const final = String(r).replace(/\{(\w+)\}/g, (m, k) => (k in valores ? String(valores[k]) : m))
  // o texto já traduzido com os valores não volta a ir ao tradutor dos dados
  if (atual !== 'pt' && final !== r) daInterface.add(final)
  return final
}
