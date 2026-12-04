/*
  Service worker do painel (e do Sistema de Pessoal): o sistema abre como aplicação no telemóvel e no computador e,
  se o servidor deixar de responder, a página continua a abrir com a última versão guardada neste computador.
  Só guarda a aplicação (páginas, scripts, estilos, imagens, letras); nunca os pedidos à API — os dados lidos e as
  gravações em fila ficam com a própria página (src/utils/filaOffline.js) e apagam-se ao sair.
*/
const CACHE = 'esg-aplicacao-v1'
const ESTATICO = /\.(js|css|woff2?|ttf|png|jpe?g|webp|svg|ico|webmanifest|json|wasm)$/i

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
  await self.clients.claim()
})()))

self.addEventListener('fetch', (e) => {
  const r = e.request
  if (r.method !== 'GET') return
  const url = new URL(r.url)
  if (url.origin !== self.location.origin || /^\/(api|iclock|uploads)\//.test(url.pathname)) return
  if (r.mode === 'navigate') {
    // a página: primeiro a rede (fica sempre a versão nova); sem rede, a guardada
    e.respondWith(fetch(r).then((res) => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(r, copia)) }
      return res
    }).catch(async () => (await caches.match(r)) || (await caches.match(new URL('./', self.registration.scope).href)) || Response.error()))
    return
  }
  if (!ESTATICO.test(url.pathname)) return
  // scripts, estilos e imagens têm o nome com a versão: o guardado serve; o que falta vem da rede e fica
  e.respondWith(caches.match(r).then((guardado) => guardado || fetch(r).then((res) => {
    if (res.ok && res.type === 'basic') { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(r, copia)) }
    return res
  })))
})

// um aviso do sistema (ex.: um pedido de visita à biblioteca), mesmo com o sistema fechado
self.addEventListener('push', (e) => {
  let d
  try { d = e.data ? e.data.json() : {} } catch { d = { titulo: e.data?.text() } }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Escola Superior de Guerra', {
    body: d.texto || '',
    icon: 'icones/icone-192.png',
    data: { ligacao: d.ligacao || '/' },
  }))
})

// tocar no aviso abre o sistema no sítio certo (ou traz para a frente o que já estava aberto)
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const destino = new URL(`./#${e.notification.data?.ligacao || '/'}`, self.registration.scope).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
    const aberta = janelas.find((j) => j.url.startsWith(self.registration.scope))
    if (aberta) return aberta.navigate(destino).then((j) => (j || aberta).focus())
    return self.clients.openWindow(destino)
  }))
})
