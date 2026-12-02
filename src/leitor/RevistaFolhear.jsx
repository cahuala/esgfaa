import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { FaChevronLeft, FaChevronRight, FaCompress, FaDownload, FaExpand, FaThLarge } from 'react-icons/fa'
import { t } from '../i18n/linguas'
import { carregarPdfjs } from './pdfjs'
import styles from './RevistaFolhear.module.css'

/*
  A revista como em papel: a capa sozinha, à direita; depois as páginas aos pares (a par à esquerda, a ímpar à
  direita), com a lombada ao meio, a sombra do papel e a folha a virar. No telemóvel (ecrã estreito) uma página de
  cada vez. Vira-se com as setas, o teclado (← →), um clique na metade da página ou deslizando o dedo; as miniaturas
  saltam para qualquer página. Cada página desenha-se uma vez (pdf.js) e guarda-se como imagem.

  fonte: endereço do PDF; descarregar: endereço (sem ele, não há botão); ref: { irPara(n) }
*/
const DURACAO = 650

// uma página (a imagem já desenhada, ou o número enquanto se desenha); lado: esq | dir (a sombra da lombada)
function Folha({ n, lado, src, largura, altura }) {
  return (
    <div className={`${styles.pagina} ${styles[lado]} ${n ? '' : styles.vazia}`} style={{ width: largura, height: altura }}>
      {n && (src ? <img src={src} alt={t('Página {n}', { n })} draggable={false} /> : <span className={styles.numero}>{n}</span>)}
      {n && <span className={styles.brilho} aria-hidden="true" />}
    </div>
  )
}

// as páginas que se vêem juntas: [1], [2,3], [4,5]… (no telemóvel, uma a uma)
const pares = (total, simples) => {
  if (simples) return Array.from({ length: total }, (_, i) => [i + 1])
  const l = [[1]]
  for (let p = 2; p <= total; p += 2) l.push(p + 1 <= total ? [p, p + 1] : [p])
  return l
}

function RevistaFolhear({ fonte, titulo, descarregar, nomeFicheiro, ref }) {
  const raiz = useRef(null)
  const palco = useRef(null)
  const imagens = useRef(new Map())
  const [doc, setDoc] = useState(null)
  const [erro, setErro] = useState(null)
  const [progresso, setProgresso] = useState(0)
  const [proporcao, setProporcao] = useState(1.333)
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 })
  const [indice, setIndice] = useState(0)
  const [virar, setVirar] = useState(null) // { para, sentido: 1 | -1 }
  const [urls, setUrls] = useState({})
  const [inteiro, setInteiro] = useState(false)
  const [miniaturas, setMiniaturas] = useState(false)

  useEffect(() => {
    let tarefa = null
    let ativo = true
    carregarPdfjs().then(async (l) => {
      tarefa = l.getDocument({ url: fonte })
      tarefa.onProgress = ({ loaded, total }) => { if (ativo && total) setProgresso(loaded / total) }
      const d = await tarefa.promise
      const v = (await d.getPage(1)).getViewport({ scale: 1 })
      if (!ativo) return
      setProporcao(v.height / v.width)
      setDoc(d)
    }).catch((e) => { if (ativo) { console.warn(e); setErro(t('Não foi possível abrir o PDF.')) } })
    const guardadas = imagens.current
    return () => { ativo = false; tarefa?.destroy(); for (const u of guardadas.values()) URL.revokeObjectURL(u); guardadas.clear() }
  }, [fonte])

  // o tamanho do palco: cabe na largura e na altura do ecrã
  useEffect(() => {
    const el = palco.current
    if (!el) return undefined
    const obs = new ResizeObserver(([e]) => setTamanho({ w: e.contentRect.width, h: window.innerHeight }))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  useEffect(() => {
    const mudou = () => setInteiro(document.fullscreenElement === raiz.current)
    document.addEventListener('fullscreenchange', mudou)
    return () => document.removeEventListener('fullscreenchange', mudou)
  }, [])

  const total = doc?.numPages || 0
  const simples = tamanho.w > 0 && tamanho.w < 720
  const lista = pares(total, simples)
  const alturaMax = Math.max(300, (inteiro ? tamanho.h - 90 : tamanho.h - 190))
  const larguraPagina = Math.floor(Math.min(simples ? tamanho.w : tamanho.w / 2, alturaMax / proporcao))
  const alturaPagina = Math.round(larguraPagina * proporcao)
  const px = Math.ceil(larguraPagina * Math.min(window.devicePixelRatio || 1, 2))

  // desenhar uma página (uma vez por tamanho) e guardá-la como imagem
  const pedidas = useRef(new Set())
  const desenhar = useCallback((n) => {
    if (!doc || !px || n < 1 || n > doc.numPages) return
    const k = `${n}@${px}`
    if (imagens.current.has(k) || pedidas.current.has(k)) return
    pedidas.current.add(k)
    doc.getPage(n).then(async (p) => {
      const vp = p.getViewport({ scale: px / p.getViewport({ scale: 1 }).width })
      const c = document.createElement('canvas')
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height)
      await p.render({ canvas: c, viewport: vp }).promise
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))
      const u = URL.createObjectURL(b)
      imagens.current.set(k, u)
      setUrls((x) => ({ ...x, [k]: u }))
    }).catch((e) => console.warn(e)).finally(() => pedidas.current.delete(k))
  }, [doc, px])
  const img = (n) => urls[`${n}@${px}`]

  // as páginas à vista e as vizinhas (para virar sem esperar)
  useEffect(() => {
    for (let i = Math.max(0, indice - 1); i <= Math.min(lista.length - 1, indice + 2); i++) for (const n of lista[i]) desenhar(n)
  }, [indice, lista, desenhar])

  const ir = useCallback((novo) => {
    const alvo = Math.max(0, Math.min(lista.length - 1, novo))
    if (alvo === indice || virar) return
    for (const n of lista[alvo] ?? []) desenhar(n)
    setVirar({ para: alvo, sentido: alvo > indice ? 1 : -1 })
    setTimeout(() => { setIndice(alvo); setVirar(null) }, DURACAO)
  }, [lista, indice, virar, desenhar])
  const irPara = useCallback((n) => {
    const i = lista.findIndex((par) => par.includes(Number(n)))
    if (i >= 0) { setIndice(i); setVirar(null) }
    raiz.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [lista])
  useImperativeHandle(ref, () => ({ irPara }), [irPara])

  // ao passar de duas páginas para uma (ou o contrário), fica na mesma página
  const ultimo = useRef(simples)
  useEffect(() => {
    if (ultimo.current === simples) return
    const pagina = pares(total, ultimo.current)[indice]?.[0] ?? 1
    ultimo.current = simples
    setIndice(Math.max(0, pares(total, simples).findIndex((p) => p.includes(pagina))))
  }, [simples, total, indice])

  useEffect(() => {
    const tecla = (e) => {
      if (/input|textarea|select/i.test(e.target?.tagName ?? '')) return
      if (e.key === 'ArrowRight') { e.preventDefault(); ir(indice + 1) }
      if (e.key === 'ArrowLeft') { e.preventDefault(); ir(indice - 1) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [ir, indice])

  // deslizar o dedo
  const toque = useRef(null)
  const inicioToque = (e) => { toque.current = e.touches[0].clientX }
  const fimToque = (e) => {
    if (toque.current === null) return
    const dx = e.changedTouches[0].clientX - toque.current
    toque.current = null
    if (Math.abs(dx) > 40) ir(indice + (dx < 0 ? 1 : -1))
  }

  function ecraInteiro() {
    if (document.fullscreenElement) document.exitFullscreen?.()
    else raiz.current?.requestFullscreen?.().catch(() => {})
  }

  const atual = lista[indice] ?? []
  const destino = virar ? lista[virar.para] ?? [] : null
  // o que fica por baixo enquanto a folha vira: do lado para onde se vai, já a página nova
  const esquerda = (par) => (simples ? null : par.length === 2 ? par[0] : par[0] === 1 ? null : par[0] % 2 === 0 ? par[0] : null)
  const direita = (par) => (simples ? par[0] : par.length === 2 ? par[1] : par[0] === 1 || par[0] % 2 === 1 ? par[0] : null)
  const baixoEsq = virar ? (virar.sentido < 0 ? esquerda(destino) : esquerda(atual)) : esquerda(atual)
  const baixoDir = virar ? (simples || virar.sentido > 0 ? direita(destino) : direita(atual)) : direita(atual)
  // a folha que vira: a frente é a página que sai, o verso a que entra
  const folha = virar && (simples
    ? { frente: atual[0], verso: null, lado: virar.sentido > 0 ? 'dir' : 'esq' }
    : virar.sentido > 0 ? { frente: direita(atual), verso: esquerda(destino), lado: 'dir' } : { frente: esquerda(atual), verso: direita(destino), lado: 'esq' })
  const primeira = atual[0] ?? 1
  const rotulo = atual.length === 2 ? `${atual[0]}–${atual[1]}` : String(primeira)

  return (
    <section ref={raiz} className={`${styles.leitor} ${inteiro ? styles.inteiro : ''}`} aria-label={titulo ? t('Leitor: {titulo}', { titulo }) : t('Revista')}>
      <div className={styles.barra} role="toolbar" aria-label={t('Controlos do leitor')}>
        <div className={styles.titulo}>{titulo}</div>
        <div className={styles.grupo}>
          <button type="button" className={styles.botao} onClick={() => ir(indice - 1)} disabled={!doc || indice <= 0} aria-label={t('Página anterior')}><FaChevronLeft aria-hidden="true" /></button>
          <span className={styles.contador}>{doc ? `${rotulo} / ${total}` : '…'}</span>
          <button type="button" className={styles.botao} onClick={() => ir(indice + 1)} disabled={!doc || indice >= lista.length - 1} aria-label={t('Página seguinte')}><FaChevronRight aria-hidden="true" /></button>
        </div>
        <div className={styles.grupo}>
          <button type="button" className={`${styles.botao} ${miniaturas ? styles.ativo : ''}`} onClick={() => setMiniaturas(!miniaturas)} disabled={!doc} title={t('Todas as páginas')} aria-label={t('Todas as páginas')}><FaThLarge aria-hidden="true" /></button>
          <button type="button" className={styles.botao} onClick={ecraInteiro} aria-label={inteiro ? t('Sair do ecrã inteiro') : t('Ecrã inteiro')} title={inteiro ? t('Sair do ecrã inteiro') : t('Ecrã inteiro')}>{inteiro ? <FaCompress aria-hidden="true" /> : <FaExpand aria-hidden="true" />}</button>
          {descarregar && <a className={styles.botao} href={descarregar} download={nomeFicheiro || true} title={t('Descarregar o PDF')}><FaDownload aria-hidden="true" /></a>}
        </div>
      </div>

      <div ref={palco} className={styles.palco} onTouchStart={inicioToque} onTouchEnd={fimToque}>
        {erro && <p className={styles.aviso}>{erro}</p>}
        {!erro && !doc && (
          <div className={styles.aviso} role="status">
            <div className={styles.barraProgresso}><span style={{ width: `${Math.round(progresso * 100)}%` }} /></div>
            <p>{t('A abrir a revista…')}</p>
          </div>
        )}
        {doc && larguraPagina > 0 && (
          <div className={`${styles.livro} ${simples ? styles.simples : ''}`} style={{ width: simples ? larguraPagina : larguraPagina * 2, height: alturaPagina, '--duracao': `${DURACAO}ms` }}>
            {!simples && <Folha n={baixoEsq} lado="esq" src={img(baixoEsq)} largura={larguraPagina} altura={alturaPagina} />}
            <Folha n={baixoDir} lado="dir" src={img(baixoDir)} largura={larguraPagina} altura={alturaPagina} />
            {!simples && (baixoEsq || baixoDir) && <span className={styles.lombada} aria-hidden="true" />}
            {folha && (
              <div className={`${styles.folha} ${folha.lado === 'dir' ? styles.folhaDir : styles.folhaEsq} ${simples ? styles.folhaSimples : ''}`} style={{ width: larguraPagina, height: alturaPagina }}>
                <div className={styles.frente}><Folha n={folha.frente} lado={folha.lado} src={img(folha.frente)} largura={larguraPagina} altura={alturaPagina} /></div>
                <div className={styles.verso}><Folha n={folha.verso} lado={folha.lado === 'dir' ? 'esq' : 'dir'} src={img(folha.verso)} largura={larguraPagina} altura={alturaPagina} /></div>
              </div>
            )}
            {/* clicar na metade da esquerda volta, na da direita avança */}
            <button type="button" className={`${styles.zona} ${styles.zonaEsq}`} onClick={() => ir(indice - 1)} disabled={indice <= 0} aria-label={t('Página anterior')} />
            <button type="button" className={`${styles.zona} ${styles.zonaDir}`} onClick={() => ir(indice + 1)} disabled={indice >= lista.length - 1} aria-label={t('Página seguinte')} />
          </div>
        )}
      </div>

      {miniaturas && doc && <Miniaturas doc={doc} lista={lista} indice={indice} escolher={(i) => { setIndice(i); setMiniaturas(false) }} />}
    </section>
  )
}

// todas as páginas em pequeno (aos pares, como na revista): clicar abre essa
function Miniaturas({ doc, lista, indice, escolher }) {
  const [urls, setUrls] = useState({})
  useEffect(() => {
    let ativo = true
    const feitas = []
    ;(async () => {
      for (let n = 1; n <= doc.numPages && ativo; n++) {
        const p = await doc.getPage(n)
        const vp = p.getViewport({ scale: 140 / p.getViewport({ scale: 1 }).width })
        const c = document.createElement('canvas')
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height)
        await p.render({ canvas: c, viewport: vp }).promise
        const u = URL.createObjectURL(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)))
        feitas.push(u)
        if (ativo) setUrls((x) => ({ ...x, [n]: u }))
      }
    })().catch(() => {})
    return () => { ativo = false; feitas.forEach((u) => URL.revokeObjectURL(u)) }
  }, [doc])
  return (
    <div className={styles.miniaturas}>
      {lista.map((par, i) => (
        <button key={par.join('-')} type="button" className={`${styles.mini} ${i === indice ? styles.miniAtual : ''}`} onClick={() => escolher(i)} aria-label={t('Páginas {n}', { n: par.join('–') })}>
          <span className={styles.miniPar}>{par.map((n) => (urls[n] ? <img key={n} src={urls[n]} alt="" /> : <i key={n} />))}</span>
          <span className={styles.miniNumero}>{par.join('–')}</span>
        </button>
      ))}
    </div>
  )
}

export default RevistaFolhear
