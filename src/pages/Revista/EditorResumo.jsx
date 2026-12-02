import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import { FaAlignCenter, FaAlignJustify, FaAlignLeft, FaAlignRight, FaBold, FaEraser, FaItalic, FaListOl, FaListUl, FaQuoteRight, FaRedo, FaStrikethrough, FaSubscript, FaSuperscript, FaUnderline, FaUndo } from 'react-icons/fa'
import { t } from '../../i18n/linguas'
import styles from './EditorResumo.module.css'

/*
  O editor do resumo, como no Word: a barra de formatação (negrito, itálico, sublinhado, riscado, índices, listas,
  citação, alinhamentos, desfazer e refazer, limpar a formatação), a folha branca com a letra da página e, em baixo,
  as palavras e os caracteres (até ao limite). Colar do Word mantém a formatação do texto. Devolve HTML (o servidor
  deixa só a formatação do texto).
*/
// os caracteres e as palavras do texto (sem a formatação)
const contar = (x) => { const d = x.state?.doc; const tx = d ? d.textBetween(0, d.content.size, '\n', ' ') : ''; return { car: tx.length, pal: tx.trim() ? tx.trim().split(/\s+/).length : 0 } }
const Botao = ({ ativo, aoClicar, titulo, children, desactivado }) => (
  <button type="button" className={`${styles.botao} ${ativo ? styles.ativo : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={aoClicar} title={titulo} aria-label={titulo} aria-pressed={Boolean(ativo)} disabled={desactivado}>{children}</button>
)

const VAZIO = { al: 'left', car: 0, pal: 0 }

export default function EditorResumo({ id, valor, aoMudar, limite = 4000, placeholder = '' }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false, code: false, codeBlock: false, horizontalRule: false, link: false }),
      TextAlign.configure({ types: ['paragraph'] }), Subscript, Superscript,
      CharacterCount.configure({ limit: limite }), Placeholder.configure({ placeholder }),
    ],
    content: valor || '',
    editorProps: { attributes: { id, class: styles.folha, 'aria-multiline': 'true', role: 'textbox' } },
    onUpdate: ({ editor: e }) => aoMudar(e.isEmpty ? '' : e.getHTML(), contar(e).car),
  })
  const e = useEditorState({
    editor,
    // antes de a folha aparecer (o editor ainda sem vista), o estado é o de uma folha vazia
    selector: ({ editor: x }) => x && !x.isDestroyed ? {
      b: x.isActive('bold'), i: x.isActive('italic'), u: x.isActive('underline'), s: x.isActive('strike'), sub: x.isActive('subscript'), sup: x.isActive('superscript'),
      ul: x.isActive('bulletList'), ol: x.isActive('orderedList'), q: x.isActive('blockquote'),
      al: ['left', 'center', 'right', 'justify'].find((a) => x.isActive({ textAlign: a })) ?? 'left',
      desfazer: x.can().undo(), refazer: x.can().redo(), ...contar(x),
    } : VAZIO,
  })
  if (!editor) return <div className={styles.moldura}><div className={styles.folha} /></div>
  const c = () => editor.chain().focus()
  return (
    <div className={styles.moldura}>
      <div className={styles.barra} role="toolbar" aria-label={t('Formatação do texto')}>
        <div className={styles.grupo}>
          <Botao titulo={t('Desfazer (Ctrl+Z)')} desactivado={!e.desfazer} aoClicar={() => c().undo().run()}><FaUndo /></Botao>
          <Botao titulo={t('Refazer (Ctrl+Y)')} desactivado={!e.refazer} aoClicar={() => c().redo().run()}><FaRedo /></Botao>
        </div>
        <div className={styles.grupo}>
          <Botao titulo={t('Negrito (Ctrl+B)')} ativo={e.b} aoClicar={() => c().toggleBold().run()}><FaBold /></Botao>
          <Botao titulo={t('Itálico (Ctrl+I)')} ativo={e.i} aoClicar={() => c().toggleItalic().run()}><FaItalic /></Botao>
          <Botao titulo={t('Sublinhado (Ctrl+U)')} ativo={e.u} aoClicar={() => c().toggleUnderline().run()}><FaUnderline /></Botao>
          <Botao titulo={t('Riscado')} ativo={e.s} aoClicar={() => c().toggleStrike().run()}><FaStrikethrough /></Botao>
          <Botao titulo={t('Índice inferior')} ativo={e.sub} aoClicar={() => c().toggleSubscript().run()}><FaSubscript /></Botao>
          <Botao titulo={t('Índice superior')} ativo={e.sup} aoClicar={() => c().toggleSuperscript().run()}><FaSuperscript /></Botao>
        </div>
        <div className={styles.grupo}>
          <Botao titulo={t('Alinhar à esquerda')} ativo={e.al === 'left'} aoClicar={() => c().setTextAlign('left').run()}><FaAlignLeft /></Botao>
          <Botao titulo={t('Centrar')} ativo={e.al === 'center'} aoClicar={() => c().setTextAlign('center').run()}><FaAlignCenter /></Botao>
          <Botao titulo={t('Alinhar à direita')} ativo={e.al === 'right'} aoClicar={() => c().setTextAlign('right').run()}><FaAlignRight /></Botao>
          <Botao titulo={t('Justificar')} ativo={e.al === 'justify'} aoClicar={() => c().setTextAlign('justify').run()}><FaAlignJustify /></Botao>
        </div>
        <div className={styles.grupo}>
          <Botao titulo={t('Marcadores')} ativo={e.ul} aoClicar={() => c().toggleBulletList().run()}><FaListUl /></Botao>
          <Botao titulo={t('Numeração')} ativo={e.ol} aoClicar={() => c().toggleOrderedList().run()}><FaListOl /></Botao>
          <Botao titulo={t('Citação')} ativo={e.q} aoClicar={() => c().toggleBlockquote().run()}><FaQuoteRight /></Botao>
        </div>
        <div className={styles.grupo}>
          <Botao titulo={t('Limpar a formatação')} aoClicar={() => c().unsetAllMarks().clearNodes().setTextAlign('left').run()}><FaEraser /></Botao>
        </div>
      </div>
      <div className={styles.mesa}><EditorContent editor={editor} /></div>
      <div className={styles.estado}>
        <span>{t('{n} palavras', { n: e.pal })}</span>
        <span className={e.car >= limite ? styles.limite : ''}>{t('{n} de {m} caracteres', { n: e.car, m: limite })}</span>
      </div>
    </div>
  )
}
