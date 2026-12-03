/*
  O texto para a revista guarda-se em marcação simples (a que a paginação lê): uma linha em branco entre parágrafos,
  «## » subtítulo, «> » citação em destaque, «![legenda](img:imagem1.jpg)» uma figura, e dentro do texto **negrito**
  e *itálico*. O editor (como o Word) trabalha com o documento do TipTap: aqui passa-se de um para o outro.
*/

// «texto com **negrito** e *itálico*» → nós de texto do TipTap
function emLinha(t) {
  const nos = []
  const re = /\*\*(.+?)\*\*|\*([^*]+?)\*/g
  let i = 0
  let m
  while ((m = re.exec(t))) {
    if (m.index > i) nos.push({ type: 'text', text: t.slice(i, m.index) })
    nos.push({ type: 'text', text: m[1] ?? m[2], marks: [{ type: m[1] !== undefined ? 'bold' : 'italic' }] })
    i = re.lastIndex
  }
  if (i < t.length) nos.push({ type: 'text', text: t.slice(i) })
  return nos.filter((n) => n.text)
}

// marcação → documento do editor
export function paraDocumento(texto) {
  const content = []
  for (const bruto of String(texto ?? '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const t = bruto.trim()
    if (!t) continue
    const fig = /^!\[([^\]]*)\]\(img:([^)]+)\)$/.exec(t)
    if (fig) content.push({ type: 'figura', attrs: { nome: fig[2], legenda: fig[1] } })
    else if (t.startsWith('## ')) content.push({ type: 'heading', attrs: { level: 2 }, content: emLinha(t.slice(3).trim()) })
    else if (t.startsWith('>')) content.push({ type: 'blockquote', content: [{ type: 'paragraph', content: emLinha(t.split('\n').map((l) => l.replace(/^>\s?/, '')).join(' ').trim()) }] })
    else content.push({ type: 'paragraph', content: emLinha(t.replace(/\s*\n\s*/g, ' ')) })
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

// nós de texto → «texto com **negrito** e *itálico*» (os asteriscos escritos à mão não se confundem com as marcas)
function textoDe(nos = []) {
  return nos.map((n) => {
    if (n.type === 'hardBreak') return ' '
    const t = String(n.text ?? '').replace(/\*/g, '∗')
    const marcas = (n.marks ?? []).map((m) => m.type)
    let r = t
    if (marcas.includes('italic')) r = `*${r}*`
    if (marcas.includes('bold')) r = `**${r}**`
    return r
  }).join('').replace(/\s+/g, ' ').trim()
}

// documento do editor → marcação
export function paraMarcacao(doc) {
  const partes = []
  for (const b of doc?.content ?? []) {
    if (b.type === 'figura') partes.push(`![${String(b.attrs?.legenda ?? '').replace(/[[\]]/g, '')}](img:${b.attrs?.nome})`)
    else if (b.type === 'heading') { const t = textoDe(b.content); if (t) partes.push(`## ${t}`) }
    else if (b.type === 'blockquote') { const t = (b.content ?? []).map((p) => textoDe(p.content)).filter(Boolean).join(' '); if (t) partes.push(`> ${t}`) }
    else { const t = textoDe(b.content); if (t) partes.push(t) }
  }
  return partes.join('\n\n')
}

// palavras e caracteres do texto (sem as marcas)
export function contar(marcacao) {
  const t = String(marcacao ?? '').replace(/!\[[^\]]*\]\(img:[^)]+\)/g, ' ').replace(/^##\s|^>\s?/gm, '').replace(/\*/g, '').trim()
  return { palavras: t ? t.split(/\s+/).length : 0, caracteres: t.length }
}
