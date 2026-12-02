import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, urlDoFicheiro } from '../../../api'
import { useSessao } from '../../../sessaoContexto'
import Emblema from '../../../../assets/emblema-faa.png'
import { alturaDe, blocosDe, escapar as e, htmlDoBloco, paginar } from './paginar'
import { ROTULOS } from './rotulos'
import './papel.css'

/*
  O número montado em papel (210 × 280 mm), numa língua: capa a sangrar com a fotografia e as chamadas, sumário,
  ficha técnica e editorial, os artigos (abertura com a cor da secção, texto em duas colunas, capitular,
  subtítulos, citações, figuras, nota dos autores) e a contracapa. As páginas medem-se com as letras verdadeiras, por
  isso o sumário tem as páginas certas. Vê-se aos pares, como a revista aberta; imprime-se em PDF (A4 não: o
  formato da revista) e guarda-se o sumário para o site.
*/
const FONTES = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,700;0,800;0,900;1,700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=block'
const iniciais = (nomes) => nomes.slice(0, 2).map((n) => n.split(/\s+/).filter(Boolean).map((p) => p[0]).filter((c) => /[A-ZÀ-ÝА-Я]/.test(c)).slice(0, 2).join('')).join('')
const mesAno = (data, l) => { const s = new Intl.DateTimeFormat(l, { month: 'long', year: 'numeric' }).format(new Date(`${data}-15T12:00:00`)); return s.charAt(0).toUpperCase() + s.slice(1) }
const curto = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

async function carregarFontes() {
  if (!document.querySelector(`link[href="${FONTES}"]`)) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONTES; document.head.appendChild(l)
    await new Promise((r) => { l.onload = r; l.onerror = r; setTimeout(r, 4000) })
  }
  await Promise.all(['900 20px "Playfair Display"', '700 20px "Playfair Display"', 'italic 700 20px "Playfair Display"', '400 12px "Source Serif 4"', 'italic 400 12px "Source Serif 4"', '600 12px "Source Serif 4"', '600 10px Inter', '700 10px Inter'].map((f) => document.fonts.load(f).catch(() => null)))
  await document.fonts.ready
}

// todas as páginas do número (HTML de cada uma) e o sumário
function montar(raiz, m, capa, imagens) {
  const L = ROTULOS[m.lingua] ?? ROTULOS.pt
  const R = m.revista
  const N = m.numero
  const pxmm = alturaDe(raiz, '<div style="height:100mm"></div>', 10) / 100
  const W = 174 * pxmm
  const H = 243 * pxmm
  const nomeCurto = `${R.nome.split(/\s+/)[0]} ESG`
  const quando = mesAno(N.data, m.lingua)
  const folio = (n) => `<div class="rv-folio"><span>${e(nomeCurto)} · ${L.numero} ${N.numero} · ${e(quando)}</span><b>${n}</b></div>`
  const colunas = (blocos, altura, largura = W, uma = false) => `<div class="rv-colunas${uma ? ' rv-uma' : ''}" style="width:${largura}px;height:${altura}px">${blocos.map(htmlDoBloco).join('')}</div>`
  const paginas = []
  const juntar = (html, classe = '', estilo = '') => paginas.push({ html, classe, estilo })

  // ---- editorial (págs. 3…) e artigos: paginam-se primeiro, para o sumário saber as páginas ----
  const ed = N.editorial
  const fichaHtml = `<div class="rv-ficha"><div class="rv-marca"><img src="${Emblema}" alt=""/><span>${e(R.nome.split(/\s+/)[0])}</span></div>
    <h4>${L.propriedade}</h4><p>Escola Superior de Guerra<br/>Forças Armadas Angolanas</p>
    <h4>${L.periodicidade}</h4><p>${e(L.periodos[R.periodicidade] ?? R.periodicidade ?? '')}</p>
    ${R.issn ? `<h4>ISSN</h4><p>${e(R.issn)}</p>` : ''}
    ${R.endereco ? `<h4>${L.contacto}</h4><p>${e(R.endereco)}</p>` : ''}
    <h4>${L.linguas}</h4><p>Português · Русский · English · Español · Français</p>
    <p class="rv-legal">${L.legal}</p></div>`
  const edCab = `<div class="rv-ed-cab"><span class="rv-kicker">${L.editorial}</span><h1>${e(ed?.titulo || N.titulo)}</h1></div>`
  const edBlocos = [...blocosDe(ed?.texto ?? ''), ...(ed?.assina ? [{ tipo: 'html', html: `<div class="rv-ass">${e(ed.assina)}</div>` }] : [])]
  const W1 = 116 * pxmm
  const hEdCab = alturaDe(raiz, edCab, W1)
  const edPags = edBlocos.length ? paginar(raiz, edBlocos, (k) => (k === 0 ? { largura: W1, altura: H - hEdCab, colunas: 1 } : { largura: W, altura: H })) : [[]]
  const inicioArtigos = 3 + edPags.length
  const artigos = []
  let pag = inicioArtigos
  for (const t of m.textos) {
    const cor = t.seccao?.cor ?? '#a5121b'
    raiz.style.setProperty('--seccao', cor)
    const autores = t.autores.map((a) => a.nome)
    const insts = [...new Set(t.autores.map((a) => a.instituicao).filter(Boolean))]
    const cab = `<div class="rv-abertura"><div class="rv-faixa"></div><span class="rv-kicker">${e([t.seccao?.nome, L.tipos[t.tipo] ?? t.tipoNome].filter(Boolean).join(' · '))}</span>
      <h1>${e(t.titulo)}</h1>${t.resumo ? `<p class="rv-ent">${e(t.resumo)}</p>` : ''}
      ${t.palavras && t.tipo === 'artigo' && t.lingua === 'pt' ? `<div class="rv-chaves"><b>${L.palavras}</b> · ${e(t.palavras)}</div>` : ''}
      <div class="rv-por"><span class="rv-ini">${e(iniciais(autores))}</span><div><b>${L.por} ${e(autores.join(L.e))}</b><span>${e(insts.join(' · '))}</span></div></div></div>`
    const hCab = alturaDe(raiz, cab, W)
    const sobre = t.autores.length ? [{ tipo: 'html', html: `<div class="rv-autores"><b>${L.sobre}</b>${t.autores.map((a) => `${e(a.nome)}${a.instituicao ? ` — ${e(a.instituicao)}` : ''}`).join('; ')}.</div>` }] : []
    const blocos = [...blocosDe(t.texto, imagens[t.id] ?? {}), ...sobre]
    const pags = paginar(raiz, blocos, (k) => (k === 0 ? { largura: W, altura: H - hCab } : { largura: W, altura: H }))
    artigos.push({ t, cor, cab, hCab, pags, inicio: pag, autores })
    pag += pags.length
  }
  raiz.style.removeProperty('--seccao')
  const sumario = [
    ...(ed?.texto ? [{ titulo: ed.titulo || N.titulo, autor: ed.assina ?? '', pagina: 3, seccao: L.editorial }] : []),
    ...artigos.map((a) => ({ titulo: a.t.titulo, autor: a.autores.join(L.e), pagina: a.inicio, seccao: a.t.seccao?.nome ?? '' })),
  ]

  // ---- 1. capa ----
  const destaque = artigos[0]?.t
  const chamadas = artigos.slice(1, 4).map((a) => `<div><b>${e(a.t.seccao?.nome ?? '')}</b><span>${e(curto(a.t.titulo, 70))}</span></div>`).join('')
  juntar(`${capa ? `<img class="rv-fundo" src="${capa}" alt=""/>` : ''}<div class="rv-veu"></div>
    <div class="rv-z rv-topo"><span>${L.escola}</span><span><b>${L.numero} ${N.numero}</b> · ${e(quando)}</span></div>
    <div class="rv-z rv-cabeca">${e(R.nome.split(/\s+/)[0])}</div>
    <div class="rv-z rv-sob"><span>${e(R.subtitulo ?? '')}</span>${R.edicao ? `<span class="rv-fita">${e(R.edicao)}</span>` : ''}</div>
    <div class="rv-z rv-chamadas">${chamadas}</div>
    <div class="rv-z rv-destaque"><span class="rv-kicker">${e(destaque?.seccao?.nome ?? N.titulo)}</span><h2>${e(N.capaTitulo || destaque?.titulo || N.titulo)}</h2><p>${e(N.capaTexto || curto(destaque?.resumo ?? '', 230))}</p></div>
    <div class="rv-z rv-rodape"><span>${L.edicaoEm}</span>${R.issn ? `<span class="rv-issn">ISSN ${e(R.issn)}</span>` : ''}</div>`, 'rv-capa')

  // ---- 2. sumário ----
  const itens = artigos.map((a) => `<div class="rv-sum-item" style="--seccao:${a.cor}"><div class="rv-n">${String(a.inicio).padStart(2, '0')}</div><div><span class="rv-kicker">${e(a.t.seccao?.nome ?? '')}</span><h3>${e(a.t.titulo)}</h3><p>${e(a.autores.join(L.e))}</p></div></div>`).join('')
  const instituicoes = new Set(m.textos.flatMap((t) => t.autores.map((a) => a.instituicao)).filter(Boolean)).size
  juntar(`<div class="rv-area"><div class="rv-sum-cab"><h1>${L.sumario}</h1><div>${L.numero} ${N.numero}<b>${e(quando)}</b></div></div>
    <p class="rv-sum-tema">${L.nesta}: ${e(N.titulo)}</p><div class="rv-sum-lista">${itens}</div>
    <div class="rv-sum-rodape"><div><b>${m.textos.length}</b><span>${L.textos}</span></div><div><b>5</b><span>${L.linguas}</span></div><div><b>${instituicoes}</b><span>${L.instituicoes}</span></div><div><b>__TOTAL__</b><span>${L.paginas}</span></div></div></div>${folio(2)}`)

  // ---- 3. ficha técnica e editorial ----
  edPags.forEach((blocos, k) => {
    const n = 3 + k
    if (k === 0) juntar(`<div class="rv-area">${fichaHtml}<div style="position:absolute;left:58mm;top:0;width:${W1}px">${edCab}${colunas(blocos, H - hEdCab, W1, true)}</div></div>${folio(n)}`)
    else juntar(`<div class="rv-cabeco"><b>${L.editorial}</b><span>${e(curto(ed?.titulo ?? '', 60))}</span></div><div class="rv-area">${colunas(blocos, H)}</div>${folio(n)}`)
  })

  // ---- artigos ----
  for (const a of artigos) {
    a.pags.forEach((blocos, k) => {
      const n = a.inicio + k
      const corpo = k === 0
        ? `<div class="rv-area">${a.cab}${colunas(blocos, H - a.hCab)}</div>`
        : `<div class="rv-cabeco"><span><b>${e(a.t.seccao?.nome ?? '')}</b> · ${e(L.tipos[a.t.tipo] ?? a.t.tipoNome)}</span><span>${e(curto(a.t.titulo, 64))}</span></div><div class="rv-area">${colunas(blocos, H)}</div>`
      juntar(`${corpo}${folio(n)}`, '', `--seccao:${a.cor}`)
    })
  }

  // ---- enchimento (a revista tem um número par de páginas) e contracapa ----
  if ((paginas.length + 1) % 2 === 1) juntar(`<img src="${Emblema}" alt=""/><h2>${e(R.nome)}</h2><p>${e(R.subtitulo ?? '')}</p>${folio(paginas.length + 1)}`, 'rv-meio')
  juntar(`${capa ? `<img class="rv-fundo" src="${capa}" alt=""/>` : ''}<div class="rv-z rv-t"><span class="rv-kicker">${L.paraAutores}</span><h2>${L.publique}</h2><p>${L.convite}</p>${R.endereco ? `<p>${e(R.endereco)}</p>` : ''}</div>
    <div class="rv-z rv-linguas"><span>PORTUGUÊS</span><span>РУССКИЙ</span><span>ENGLISH</span><span>ESPAÑOL</span><span>FRANÇAIS</span></div>
    <div class="rv-z rv-base"><span><img src="${Emblema}" alt=""/>Escola Superior de Guerra · Forças Armadas Angolanas</span><span>${L.numero} ${N.numero} · ${e(quando)}</span></div>`, 'rv-contra')
  const total = paginas.length
  for (const p of paginas) p.html = p.html.replace('__TOTAL__', String(total))
  return { paginas, sumario }
}

export default function Papel() {
  const { pathname, search } = useLocation()
  const ir = useNavigate()
  const { pode } = useSessao()
  const id = Number(/\/revista\/numeros\/(\d+)\/papel/.exec(pathname)?.[1])
  const lingua = new URLSearchParams(search).get('lingua') || 'pt'
  const medir = useRef(null)
  const [estado, setEstado] = useState({ fase: 'a carregar' })
  const [zoom, setZoom] = useState(0.5)
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    const estilo = document.createElement('style')
    estilo.textContent = '@page { size: 210mm 280mm; margin: 0 } @media print { html, body { background: #fff !important } }'
    document.head.appendChild(estilo)
    return () => estilo.remove()
  }, [])

  useEffect(() => {
    let vivo = true
    const urls = []
    ;(async () => {
      try {
        const m = await api(`/revista/numeros/${id}/montagem/${lingua}`)
        setEstado({ fase: 'a montar as páginas', m })
        const capa = m.numero.temCapa ? await urlDoFicheiro(`/revista/numeros/${id}/capa`).catch(() => null) : null
        if (capa) urls.push(capa)
        const imagens = {}
        for (const t of m.textos) {
          imagens[t.id] = {}
          for (const nome of t.imagens) {
            const u = await urlDoFicheiro(`/revista/textos/${t.id}/imagens/${nome}`).catch(() => null)
            if (u) { urls.push(u); imagens[t.id][nome] = u }
          }
        }
        await carregarFontes()
        if (!vivo || !medir.current) return
        const r = montar(medir.current, m, capa, imagens)
        if (vivo) setEstado({ fase: 'pronto', m, ...r })
      } catch (erro) {
        if (vivo) setEstado({ fase: 'erro', erro: erro.message })
      }
    })()
    return () => { vivo = false; urls.forEach((u) => URL.revokeObjectURL(u)) }
  }, [id, lingua])

  const guardar = async (fechar) => {
    if (fechar && !window.confirm('Fechar o número? Fica registado como publicado (o sumário fica para o site).')) return
    try {
      await api(`/revista/numeros/${id}/sumario/${lingua}`, { metodo: 'PUT', corpo: { linhas: estado.sumario, fechar } })
      setAviso(fechar ? 'Sumário guardado e número fechado.' : 'Sumário guardado (com as páginas).')
    } catch (erro) { setAviso(erro.message) }
  }
  // depois de imprimir: o PDF guardado vai para o site, com o sumário (as páginas) desta montagem
  const publicar = async (ficheiro) => {
    if (!ficheiro) return
    try {
      await api(`/revista/numeros/${id}/sumario/${lingua}`, { metodo: 'PUT', corpo: { linhas: estado.sumario } })
      const fd = new FormData()
      fd.append('ficheiro', ficheiro)
      await api(`/revista/numeros/${id}/pdf/${lingua}`, { metodo: 'PUT', formulario: fd })
      setAviso('Publicado no site: a capa, o sumário com as páginas e o PDF.')
    } catch (erro) { setAviso(erro.message) }
  }
  const { m, paginas } = estado
  const pares = paginas ? [[paginas[0]], ...Array.from({ length: Math.ceil((paginas.length - 1) / 2) }, (_, i) => paginas.slice(1 + i * 2, 3 + i * 2))] : []
  const paginador = pode('revista.paginar') || pode('revista.gerir')
  return (
    <div className="rv-raiz">
      <div className="rv-barra">
        <Link to={`/revista/numeros/${id}`}>← Voltar</Link>
        <span className="rv-tit">{m ? `N.º ${m.numero.numero} — ${m.numero.titulo}` : 'Revista'}{paginas ? ` · ${paginas.length} páginas` : ''}</span>
        <select value={lingua} onChange={(ev) => ir(`/revista/numeros/${id}/papel?lingua=${ev.target.value}`)} aria-label="Língua">
          {Object.entries({ pt: 'Português', ru: 'Русский', en: 'English', es: 'Español', fr: 'Français' }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={zoom} onChange={(ev) => setZoom(Number(ev.target.value))} aria-label="Tamanho">
          <option value={0.35}>35%</option><option value={0.5}>50%</option><option value={0.75}>75%</option><option value={1}>100%</option>
        </select>
        {paginas && <button type="button" className="rv-principal" onClick={() => window.print()}>Imprimir / guardar em PDF</button>}
        {paginas && paginador && <label className="rv-principal" style={{ margin: 0, borderRadius: 6, padding: '6px 12px', cursor: 'pointer' }} title="Escolha o PDF que guardou ao imprimir">Publicar no site…<input type="file" accept="application/pdf" hidden onChange={(ev) => { publicar(ev.target.files?.[0]); ev.target.value = '' }} /></label>}
        {paginas && paginador && <button type="button" onClick={() => guardar(false)}>Guardar o sumário</button>}
        {paginas && paginador && m?.numero.estado !== 'fechado' && <button type="button" onClick={() => guardar(true)}>Fechar o número</button>}
        {aviso && <span className="rv-aviso">{aviso}</span>}
        {m?.semTexto?.length > 0 && <span className="rv-aviso">Sem texto para a revista (abra o texto e tire-o do ficheiro): {m.semTexto.join('; ')}</span>}
        {m && m.textos.some((t) => !t.traduzido) && lingua !== 'pt' && <span className="rv-aviso">Ainda sem tradução (saem na língua original): {m.textos.filter((t) => !t.traduzido).map((t) => t.titulo).join('; ')}</span>}
        {paginas && <span className="rv-aviso" style={{ color: '#bbb' }}>Ao imprimir: escolha «Guardar como PDF», margens «Nenhuma» e active «Gráficos de fundo».</span>}
      </div>
      <div className="rv-medir" lang={lingua}><div ref={medir} className="rv-pagina" /></div>
      {estado.fase === 'erro' && <p className="rv-estado">{estado.erro}</p>}
      {!paginas && estado.fase !== 'erro' && <p className="rv-estado">A {estado.fase}…</p>}
      {paginas && (
        <div className="rv-folhas" lang={lingua} style={{ '--rv-zoom': zoom }}>
          {pares.map((par, i) => (
            <div key={i} className="rv-par-de-paginas">
              {par.map((p, k) => {
                const n = i === 0 ? 1 : 2 * i + k
                return <div key={n} className={`rv-pagina ${n % 2 === 0 ? 'rv-esquerda' : 'rv-direita'} ${p.classe}`} style={p.estilo ? Object.fromEntries(p.estilo.split(';').filter(Boolean).map((x) => x.split(':'))) : undefined} dangerouslySetInnerHTML={{ __html: p.html }} />
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
