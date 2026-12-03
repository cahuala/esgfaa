/*
  A paginação da revista, feita no próprio navegador com as letras verdadeiras: o texto de um artigo é uma lista de
  blocos (parágrafos, subtítulos, citações, figuras) que se vão pondo numa caixa do tamanho da área da página, em
  duas colunas; quando um bloco já não cabe, a página fecha — o parágrafo parte-se pela última palavra que cabe e o
  resto continua na página seguinte; um subtítulo nunca fica sozinho no fundo da página. Assim os números das
  páginas (o sumário) são os do papel.
*/
export const escapar = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
// o negrito (**…**) e o itálico (*…*) dentro do texto, já escapado
export const emLinha = (s) => escapar(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+?)\*/g, '<em>$1</em>')
/*
  Um parágrafo partido entre páginas não deixa um negrito ou um itálico aberto: fecha-se no fim da primeira parte e
  reabre-se no princípio da segunda. Devolve [primeira, segunda].
*/
export function partirMarcas(primeira, segunda) {
  const negritos = (primeira.match(/\*\*/g) ?? []).length
  const italicos = (primeira.replace(/\*\*/g, '').match(/\*/g) ?? []).length
  let a = primeira
  let b = segunda
  if (italicos % 2) { a += '*'; b = `*${b}` }
  if (negritos % 2) { a += '**'; b = `**${b}` }
  return [a, b]
}

// o texto em marcação simples → blocos
export function blocosDe(texto, imagens = {}) {
  const blocos = []
  for (const bruto of String(texto ?? '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const t = bruto.trim()
    if (!t) continue
    const fig = /^!\[([^\]]*)\]\(img:([^)]+)\)$/.exec(t)
    if (fig) { if (imagens[fig[2]]) blocos.push({ tipo: 'fig', src: imagens[fig[2]], legenda: fig[1] }); continue }
    if (t.startsWith('## ')) blocos.push({ tipo: 'h3', texto: t.slice(3).trim() })
    else if (t.startsWith('>')) blocos.push({ tipo: 'q', texto: t.split('\n').map((l) => l.replace(/^>\s?/, '')).join(' ').trim() })
    else blocos.push({ tipo: 'p', texto: t.replace(/\s*\n\s*/g, ' ') })
  }
  const primeiro = blocos.find((b) => b.tipo === 'p')
  if (primeiro) primeiro.capitular = true
  const ultimo = [...blocos].reverse().find((b) => b.tipo === 'p')
  if (ultimo) ultimo.fim = true
  return blocos
}

export function htmlDoBloco(b) {
  if (b.tipo === 'h3') return `<h3>${emLinha(b.texto)}</h3>`
  if (b.tipo === 'q') return `<blockquote class="rv-cit"><span class="rv-aspas">“</span>${emLinha(b.texto)}</blockquote>`
  if (b.tipo === 'fig') return `<figure class="rv-fig"><img src="${escapar(b.src)}" alt=""/>${b.legenda ? `<figcaption>${escapar(b.legenda)}</figcaption>` : ''}</figure>`
  if (b.tipo === 'html') return b.html
  const cls = [b.capitular && 'rv-capitular', b.cont && 'rv-cont', b.fim && 'rv-fim'].filter(Boolean).join(' ')
  return `<p${cls ? ` class="${cls}"` : ''}>${emLinha(b.texto)}</p>`
}

// a caixa de medir: do tamanho exacto da área (em px), com as mesmas classes que a página
function caixa(raiz, { largura, altura, colunas, classe }) {
  const c = document.createElement('div')
  c.className = `rv-colunas ${colunas === 1 ? 'rv-uma' : ''} ${classe ?? ''}`
  c.style.width = `${largura}px`
  c.style.height = `${altura}px`
  raiz.appendChild(c)
  return c
}
const transborda = (c) => {
  const u = c.lastElementChild
  if (!u) return false
  const r = c.getBoundingClientRect()
  const b = u.getBoundingClientRect()
  return c.scrollWidth > c.clientWidth + 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1
}
const juntar = (c, html) => { const t = document.createElement('template'); t.innerHTML = html; const el = t.content.firstElementChild; c.appendChild(el); return el }

/*
  blocos → páginas: area(k) dá a área da k-ésima página deste texto ({ largura, altura, colunas }) em px.
  Devolve [[blocos da página 1], [blocos da página 2], …].
*/
export function paginar(raiz, blocos, area) {
  const paginas = []
  const fila = blocos.map((b) => ({ ...b }))
  for (let k = 0; fila.length && k < 400; k++) {
    const c = caixa(raiz, area(k))
    const dentro = []
    while (fila.length) {
      const b = fila[0]
      const el = juntar(c, htmlDoBloco(b))
      if (!transborda(c)) { dentro.push(b); fila.shift(); continue }
      el.remove()
      if (b.tipo === 'p') {
        // a última palavra que ainda cabe (procura binária)
        const palavras = b.texto.split(' ')
        let lo = 0
        let hi = palavras.length - 1
        while (lo < hi) {
          const meio = Math.ceil((lo + hi) / 2)
          const t = juntar(c, htmlDoBloco({ ...b, texto: palavras.slice(0, meio).join(' '), fim: false }))
          const cabe = !transborda(c)
          t.remove()
          if (cabe) lo = meio; else hi = meio - 1
        }
        if (lo >= 4 && palavras.length - lo >= 3) {
          const [antes, depois] = partirMarcas(palavras.slice(0, lo).join(' '), palavras.slice(lo).join(' '))
          dentro.push({ ...b, texto: antes, fim: false })
          fila[0] = { ...b, texto: depois, capitular: false, cont: true }
        }
      }
      break
    }
    // um subtítulo nunca fica no fundo da página: passa com o texto
    while (dentro.length > 1 && dentro[dentro.length - 1].tipo === 'h3') fila.unshift(dentro.pop())
    // um bloco maior do que uma página inteira (uma figura enorme): vai sozinho
    if (!dentro.length && fila.length) dentro.push(fila.shift())
    paginas.push(dentro)
    c.remove()
  }
  return paginas
}

// mede a altura (px) de um pedaço de HTML com a largura dada
export function alturaDe(raiz, html, largura, classe = '') {
  const d = document.createElement('div')
  d.className = classe
  d.style.width = `${largura}px`
  d.innerHTML = html
  raiz.appendChild(d)
  const h = d.getBoundingClientRect().height
  d.remove()
  return h
}
