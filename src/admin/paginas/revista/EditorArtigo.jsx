import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { Node } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { api, urlDoFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, Carregando, Erro } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS } from './comum'
import { blocosDe, emLinha, htmlDoBloco, paginar } from './papel/paginar'
import { contar, paraDocumento, paraMarcacao } from './marcacao'
import './papel/papel.css'
import './editorArtigo.css'

/*
  O editor do artigo (o texto que vai para o papel), como o Word: à esquerda a folha com a barra de formatação
  (negrito, itálico, subtítulo, citação em destaque, figura com legenda — as imagens tiradas do Word), o título e a
  entrada; à direita, a pré-visualização das páginas da revista, paginadas com as mesmas regras da montagem do
  número (duas colunas, capitular, subtítulos que não ficam no fundo da página). Na tradução, o original pode
  ficar ao lado, parágrafo a parágrafo. Guarda-se na marcação simples que a montagem lê (Ctrl+S).
*/
const MM = 96 / 25.4

// a figura: uma imagem tirada do Word, com a legenda escrita por baixo
const Figura = Node.create({
  name: 'figura',
  group: 'block',
  atom: true,
  draggable: true,
  addOptions() { return { imagens: {} } },
  addAttributes() { return { nome: { default: '' }, legenda: { default: '' } } },
  parseHTML() { return [{ tag: 'figure[data-nome]', getAttrs: (el) => ({ nome: el.getAttribute('data-nome'), legenda: el.getAttribute('data-legenda') ?? '' }) }] },
  renderHTML({ HTMLAttributes }) { return ['figure', { 'data-nome': HTMLAttributes.nome, 'data-legenda': HTMLAttributes.legenda }] },
  addNodeView() {
    const imagens = this.options.imagens
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('figure')
      dom.className = 'ea-fig'
      dom.contentEditable = 'false'
      const img = document.createElement('img')
      img.alt = ''
      img.src = imagens[node.attrs.nome] ?? ''
      const legenda = document.createElement('input')
      legenda.className = 'ea-legenda'
      legenda.placeholder = tx('Legenda da figura')
      legenda.value = node.attrs.legenda ?? ''
      legenda.disabled = !editor.isEditable
      legenda.addEventListener('change', () => {
        const pos = getPos()
        if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, legenda: legenda.value }))
      })
      const tirar = document.createElement('button')
      tirar.type = 'button'
      tirar.className = 'ea-fig-tirar'
      tirar.title = tx('Tirar a figura')
      tirar.textContent = '×'
      tirar.hidden = !editor.isEditable
      tirar.addEventListener('click', () => { const pos = getPos(); if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize)) })
      dom.append(img, legenda, tirar)
      return {
        dom,
        stopEvent: (e) => e.target === legenda || e.target === tirar,
        ignoreMutation: () => true,
        update: (n) => { if (n.type.name !== 'figura') return false; img.src = imagens[n.attrs.nome] ?? ''; if (document.activeElement !== legenda) legenda.value = n.attrs.legenda ?? ''; return true },
      }
    }
  },
})

const Botao = ({ ativo, aoClicar, titulo, children, desactivado }) => (
  <button type="button" className={`ea-botao ${ativo ? 'ativo' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={aoClicar} title={titulo} aria-label={titulo} aria-pressed={Boolean(ativo)} disabled={desactivado}>{children}</button>
)

export default function EditorArtigo() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { pode } = useSessao()
  const editavel = pode('revista.editar') || pode('revista.paginar') || pode('revista.traduzir')
  const [texto, setTexto] = useState(null) // a ficha do texto
  const [pag, setPag] = useState(null) // { paginacao, imagens, lingua }
  const [imagens, setImagens] = useState(null) // nome → endereço local
  const [erro, setErro] = useState('')
  useEffect(() => {
    Promise.all([api(`/revista/textos/${id}`), api(`/revista/textos/${id}/paginacao`)]).then(async ([t, p]) => {
      const urls = {}
      for (const nome of p.imagens ?? []) urls[nome] = await urlDoFicheiro(`/revista/textos/${id}/imagens/${nome}`).catch(() => '')
      setTexto(t); setPag(p); setImagens(urls)
    }).catch((e) => setErro(e.message))
  }, [id])
  if (erro) return <Erro texto={erro} />
  if (!texto || !pag || !imagens) return <Carregando texto={tx('A abrir o editor…')} />
  const lingua = LINGUAS[params.get('lingua')] ? params.get('lingua') : texto.lingua
  return <Folha key={lingua} texto={texto} pag={pag} setPag={setPag} imagens={imagens} lingua={lingua} mudarLingua={(l) => setParams({ lingua: l })} editavel={editavel} />
}

function Folha({ texto, pag, setPag, imagens, lingua, mudarLingua, editavel }) {
  const original = texto.lingua
  const atual = pag.paginacao?.[lingua] ?? {}
  const [titulo, setTitulo] = useState(atual.titulo ?? (lingua === original ? texto.titulo : ''))
  const [entrada, setEntrada] = useState(atual.resumo ?? (lingua === original ? String(texto.resumo ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : ''))
  const [marcacao, setMarcacao] = useState(atual.texto ?? '')
  const [mudou, setMudou] = useState(false)
  const [aGravar, setAGravar] = useState(false)
  const [aviso, setAviso] = useState(null)
  const [lado, setLado] = useState('previa') // 'previa' | 'original'
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2] }, bulletList: false, orderedList: false, listItem: false, listKeymap: false, code: false, codeBlock: false, horizontalRule: false, strike: false, link: false, underline: false }),
      Placeholder.configure({ placeholder: tx('Escreva ou cole aqui o texto do artigo. Um subtítulo, uma citação em destaque ou uma figura escolhem-se na barra.') }),
      Figura.configure({ imagens }),
    ],
    content: paraDocumento(atual.texto ?? ''),
    editable: editavel,
    editorProps: { attributes: { class: 'ea-folha', role: 'textbox', 'aria-multiline': 'true', 'aria-label': tx('Texto do artigo') } },
    onUpdate: ({ editor: e }) => { setMarcacao(paraMarcacao(e.getJSON())); setMudou(true) },
  })
  const e = useEditorState({
    editor,
    selector: ({ editor: x }) => (x && !x.isDestroyed ? { b: x.isActive('bold'), i: x.isActive('italic'), h: x.isActive('heading'), q: x.isActive('blockquote'), desfazer: x.can().undo(), refazer: x.can().redo() } : {}),
  }) ?? {}
  const gravar = useCallback(async () => {
    if (!editavel) return
    setAGravar(true)
    try {
      const r = await api(`/revista/textos/${texto.id}/paginacao/${lingua}`, { metodo: 'PUT', corpo: { titulo, resumo: entrada, texto: marcacao } })
      setPag(r); setMudou(false); setAviso({ texto: tx('Texto para a revista guardado ({0}).', { 0: LINGUAS[lingua] }) })
    } catch (falha) { setAviso({ tipo: 'erro', texto: falha.message }) } finally { setAGravar(false) }
  }, [editavel, texto.id, lingua, titulo, entrada, marcacao, setPag])
  // Ctrl+S guarda
  useEffect(() => {
    const k = (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); gravar() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [gravar])
  // sair com alterações por guardar: o navegador pergunta
  useEffect(() => {
    if (!mudou) return undefined
    const k = (ev) => { ev.preventDefault(); ev.returnValue = '' }
    window.addEventListener('beforeunload', k)
    return () => window.removeEventListener('beforeunload', k)
  }, [mudou])
  const n = contar(marcacao)
  const c = () => editor.chain().focus()
  const orig = pag.paginacao?.[original]
  return (
    <div className="ea-raiz">
      <header className="ea-topo">
        <Link to={`/revista/textos/${texto.id}`} className="btn btn-sm btn-white"><i className="fa fa-arrow-left me-1" />{tx('Voltar ao texto')}</Link>
        <div className="ea-topo-titulo"><span className="ea-codigo">{texto.codigo}</span><b>{tx('Editor do artigo')}</b></div>
        <div className="ea-linguas" role="tablist">
          {Object.entries(LINGUAS).map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={k === lingua} className={k === lingua ? 'ativo' : ''} onClick={() => (!mudou || window.confirm(tx('Há alterações por guardar. Mudar de língua sem guardar?'))) && mudarLingua(k)}>{v}{pag.paginacao?.[k]?.texto && <i className="fa fa-check ms-1" />}{k === original && <small> · {tx('original')}</small>}</button>)}
        </div>
        <span className={`ea-estado ${mudou ? 'por' : ''}`}>{mudou ? tx('Alterações por guardar') : tx('Tudo guardado')}</span>
        {editavel && <button type="button" className="btn btn-sm btn-theme" disabled={aGravar || !mudou} onClick={gravar}><i className="fa fa-save me-1" />{aGravar ? tx('A guardar…') : tx('Guardar (Ctrl+S)')}</button>}
      </header>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <div className="ea-corpo">
        <section className="ea-escrever">
          <input className="ea-titulo" value={titulo} disabled={!editavel} onChange={(x) => { setTitulo(x.target.value); setMudou(true) }} placeholder={tx('Título do artigo')} aria-label={tx('Título')} />
          <textarea className="ea-entrada" rows={3} value={entrada} disabled={!editavel} onChange={(x) => { setEntrada(x.target.value); setMudou(true) }} placeholder={tx('Entrada (o resumo que abre o artigo, em itálico)')} aria-label={tx('Resumo (entrada do artigo)')} />
          {editavel && editor && (
            <div className="ea-barra" role="toolbar" aria-label={tx('Formatação do texto')}>
              <Botao titulo={tx('Desfazer (Ctrl+Z)')} desactivado={!e.desfazer} aoClicar={() => c().undo().run()}><i className="fa fa-undo" /></Botao>
              <Botao titulo={tx('Refazer (Ctrl+Y)')} desactivado={!e.refazer} aoClicar={() => c().redo().run()}><i className="fa fa-redo" /></Botao>
              <span className="ea-sep" />
              <Botao titulo={tx('Negrito (Ctrl+B)')} ativo={e.b} aoClicar={() => c().toggleBold().run()}><i className="fa fa-bold" /></Botao>
              <Botao titulo={tx('Itálico (Ctrl+I)')} ativo={e.i} aoClicar={() => c().toggleItalic().run()}><i className="fa fa-italic" /></Botao>
              <span className="ea-sep" />
              <Botao titulo={tx('Parágrafo')} ativo={!e.h && !e.q} aoClicar={() => c().setParagraph().run()}><span className="ea-rotulo">¶</span></Botao>
              <Botao titulo={tx('Subtítulo')} ativo={e.h} aoClicar={() => c().toggleHeading({ level: 2 }).run()}><span className="ea-rotulo">{tx('Subtítulo')}</span></Botao>
              <Botao titulo={tx('Citação em destaque')} ativo={e.q} aoClicar={() => c().toggleBlockquote().run()}><i className="fa fa-quote-right" /></Botao>
              {pag.imagens?.length > 0 && (
                <select className="ea-imagem" value="" onChange={(x) => { if (x.target.value) c().insertContent({ type: 'figura', attrs: { nome: x.target.value, legenda: '' } }).run() }} aria-label={tx('Inserir uma figura')}>
                  <option value="">{tx('Figura…')}</option>
                  {pag.imagens.map((nome) => <option key={nome} value={nome}>{nome}</option>)}
                </select>
              )}
              <span className="ea-sep" />
              <Botao titulo={tx('Limpar a formatação')} aoClicar={() => c().unsetAllMarks().clearNodes().run()}><i className="fa fa-eraser" /></Botao>
            </div>
          )}
          <div className="ea-mesa"><EditorContent editor={editor} /></div>
          <div className="ea-rodape"><span>{tx('{n} palavras', { n: n.palavras })} · {tx('{n} caracteres', { n: n.caracteres })}</span><span>{pag.imagens?.length ? tx('{0} imagem(ns) do Word', { 0: pag.imagens.length }) : ''}</span></div>
        </section>
        <aside className="ea-lado">
          <div className="ea-lado-abas">
            <button type="button" className={lado === 'previa' ? 'ativo' : ''} onClick={() => setLado('previa')}><i className="fa fa-book-open me-1" />{tx('Como fica na revista')}</button>
            {lingua !== original && orig?.texto && <button type="button" className={lado === 'original' ? 'ativo' : ''} onClick={() => setLado('original')}><i className="fa fa-language me-1" />{tx('Original ({0})', { 0: LINGUAS[original] })}</button>}
          </div>
          {lado === 'original' && orig?.texto
            ? <Original orig={orig} imagens={imagens} />
            : <Previa marcacao={marcacao} titulo={titulo} entrada={entrada} imagens={imagens} seccao={texto.seccao} autores={texto.autores ?? []} />}
        </aside>
      </div>
    </div>
  )
}

// o original, ao lado da tradução: parágrafo a parágrafo, numerados
function Original({ orig, imagens }) {
  const blocos = useMemo(() => blocosDe(orig.texto, imagens), [orig.texto, imagens])
  return (
    <div className="ea-original">
      <h2>{orig.titulo}</h2>
      {orig.resumo && <p className="ea-original-entrada">{orig.resumo}</p>}
      <ol>{blocos.map((b, i) => <li key={i} dangerouslySetInnerHTML={{ __html: htmlDoBloco({ ...b, capitular: false, fim: false }) }} />)}</ol>
    </div>
  )
}

/*
  A pré-visualização: as páginas da revista (210 × 280 mm) com a abertura do artigo e o texto em duas colunas,
  paginado no próprio navegador como na montagem do número (espera meio segundo depois de cada tecla).
*/
function Previa({ marcacao, titulo, entrada, imagens, seccao, autores }) {
  const raiz = useRef(null)
  const [paginas, setPaginas] = useState([])
  useEffect(() => {
    const t = setTimeout(() => {
      if (!raiz.current) return
      const blocos = blocosDe(marcacao, imagens)
      const area = (k) => ({ largura: 174 * MM, altura: (k === 0 ? 150 : 236) * MM, colunas: 2 })
      setPaginas(blocos.length ? paginar(raiz.current, blocos, area) : [])
    }, 500)
    return () => clearTimeout(t)
  }, [marcacao, imagens])
  const cor = seccao?.cor ?? '#a5121b'
  return (
    <div className="ea-previa rv-raiz">
      <div ref={raiz} className="ea-medir" aria-hidden="true" />
      <div className="ea-paginas">
        {(paginas.length ? paginas : [[]]).map((p, k) => (
          <div key={k} className="ea-pagina" style={{ '--seccao': cor }}>
            {k === 0 && (
              <div className="ea-abertura">
                <span className="ea-faixa" />
                <span className="ea-kicker">{seccao?.nome?.pt ?? tx('Artigo')}</span>
                <h1 dangerouslySetInnerHTML={{ __html: emLinha(titulo || tx('Título do artigo')) }} />
                {entrada && <p className="ea-entrada-previa">{entrada}</p>}
                {autores.length > 0 && <p className="ea-por">{tx('Por')} {autores.map((a) => a.nome).join(', ')}</p>}
              </div>
            )}
            <div className="rv-colunas" style={{ width: `${174 * MM}px`, height: `${(k === 0 ? 150 : 236) * MM}px` }} dangerouslySetInnerHTML={{ __html: p.map(htmlDoBloco).join('') }} />
            <span className="ea-folio">{k + 1}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
