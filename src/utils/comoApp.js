/*
  O sistema como aplicação no telemóvel (painel de gestão e Sistema de Pessoal; o portal tem o seu): o manifesto
  (nome, ícone, ecrã inteiro), a cor da barra, o ícone do iPhone e o service worker que permite «Instalar» /
  «Adicionar ao ecrã principal». Os endereços são relativos à página: servem tanto em /admin/ e /pessoal/ como na
  raiz (o Pessoal instalado na Escola abre na raiz).
*/
export function comoApp({ titulo }) {
  if (typeof document === 'undefined') return
  const base = new URL('./', window.location.href.split('#')[0])
  const juntar = (tag, atributos) => {
    const e = document.createElement(tag)
    Object.entries(atributos).forEach(([k, v]) => e.setAttribute(k, v))
    document.head.appendChild(e)
  }
  juntar('link', { rel: 'manifest', href: new URL('manifest.webmanifest', base).href })
  juntar('link', { rel: 'apple-touch-icon', href: new URL('icones/apple-180.png', base).href })
  juntar('meta', { name: 'theme-color', content: '#14100e' })
  juntar('meta', { name: 'mobile-web-app-capable', content: 'yes' })
  juntar('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
  juntar('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' })
  juntar('meta', { name: 'apple-mobile-web-app-title', content: titulo })
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register(new URL('sw.js', base).href, { scope: base.pathname }).catch(() => {})
  }
}
