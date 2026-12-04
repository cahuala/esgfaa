import { api as apiPainel } from './api'

/*
  Avisos neste aparelho (telemóvel ou computador), mesmo com o sistema fechado: o navegador pede autorização uma vez
  e o servidor manda os avisos (Web Push, sem serviço contratado). Usa o service worker do painel (public/admin/sw.js).
  No iPhone só funciona com o sistema instalado no ecrã principal («Partilhar › Adicionar ao ecrã principal»).
*/
const base = () => new URL('./', window.location.href.split('#')[0])
export const eIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const instalado = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
export const avisosPossiveis = () => typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && (!eIphone() || instalado())

const registo = async () => (await navigator.serviceWorker.getRegistration(base().pathname)) || null
const chaveBinaria = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}
const aparelho = () => {
  const ua = navigator.userAgent
  const so = /android/i.test(ua) ? 'Android' : eIphone() ? 'iPhone' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : 'Linux'
  const nav = /edg\//i.test(ua) ? 'Edge' : /firefox/i.test(ua) ? 'Firefox' : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : ''
  return [so, nav].filter(Boolean).join(' · ')
}

// 'indisponivel' | 'bloqueado' | 'ligado' | 'desligado'
export async function estadoAvisos() {
  if (!avisosPossiveis()) return 'indisponivel'
  if (Notification.permission === 'denied') return 'bloqueado'
  const sub = await (await registo())?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'ligado' : 'desligado'
}

// api: a função de pedidos do sistema (o painel por omissão; o Sistema de Pessoal passa a sua)
export async function ligarAvisos(api = apiPainel) {
  if (!avisosPossiveis()) throw new Error('Este aparelho não recebe avisos.')
  if ((await Notification.requestPermission()) !== 'granted') return 'bloqueado'
  const reg = (await registo()) || (await navigator.serviceWorker.register(new URL('sw.js', base()).href, { scope: base().pathname }))
  await navigator.serviceWorker.ready
  const { chave } = await api('/avisos/chave')
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBinaria(chave) }))
  await api('/avisos/subscricao', { metodo: 'POST', corpo: { ...sub.toJSON(), aparelho: aparelho() } })
  return 'ligado'
}

export async function desligarAvisos(api = apiPainel) {
  const sub = await (await registo())?.pushManager.getSubscription()
  if (sub) {
    await api('/avisos/subscricao', { metodo: 'DELETE', corpo: { endpoint: sub.endpoint } }).catch(() => {})
    await sub.unsubscribe()
  }
  return 'desligado'
}
