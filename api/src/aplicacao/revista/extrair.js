import { unzipSync, strFromU8 } from 'fflate'

/*
  Tirar o texto de um artigo (Word .docx ou PDF) para a paginação da revista, em marcação simples:
    um parágrafo por bloco (separados por uma linha em branco);
    «## Subtítulo» (os títulos do Word);  «> Citação» (o estilo Citação do Word);
    «![legenda](img:imagem1.jpg)» (as imagens do Word, que vêm à parte, com a legenda do parágrafo seguinte se
    começar por «Figura», «Fig.», «Foto», «Imagem» ou «Fonte»).
  Do PDF só sai o texto (os parágrafos pelas linhas em branco e pelo espaço entre as linhas): revê-se à mão.
*/
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const desescapar = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTIDADES[e] ?? m))
const TIPOS_IMAGEM = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
const LEGENDA = /^(figura|fig\.|foto|fotografia|imagem|fonte|gráfico|mapa|quadro)\b/i

export function extrairDocx(buffer) {
  let zip
  try { zip = unzipSync(new Uint8Array(buffer)) } catch { throw new Error('O ficheiro Word não se consegue abrir (está danificado?).') }
  const doc = zip['word/document.xml']
  if (!doc) throw new Error('Não é um documento Word (.docx).')
  const xml = strFromU8(doc)
  const rels = new Map()
  const relsXml = zip['word/_rels/document.xml.rels'] ? strFromU8(zip['word/_rels/document.xml.rels']) : ''
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]+)"/.exec(m[0])?.[1]
    const alvo = /Target="([^"]+)"/.exec(m[0])?.[1]
    if (id && alvo) rels.set(id, alvo.replace(/^\.?\//, ''))
  }
  const blocos = []
  const imagens = []
  const corpo = xml.slice(xml.indexOf('<w:body'))
  for (const p of corpo.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []) {
    const estilo = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] ?? ''
    // as imagens do parágrafo (antes do texto)
    for (const m of p.matchAll(/r:embed="([^"]+)"/g)) {
      const alvo = rels.get(m[1])
      const ficheiro = alvo && (zip[`word/${alvo}`] ?? zip[alvo])
      const ext = alvo?.split('.').pop()?.toLowerCase()
      if (!ficheiro || !TIPOS_IMAGEM[ext]) continue
      const nome = `imagem${imagens.length + 1}.${ext === 'jpeg' ? 'jpg' : ext}`
      imagens.push({ nome, tipo: TIPOS_IMAGEM[ext], dados: Buffer.from(ficheiro) })
      blocos.push(`![](img:${nome})`)
    }
    const texto = desescapar([...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)].map((m) => m[1] ?? ' ').join('')).replace(/\s+/g, ' ').trim()
    if (!texto) continue
    const ultimo = blocos[blocos.length - 1]
    if (ultimo?.startsWith('![](') && LEGENDA.test(texto)) { blocos[blocos.length - 1] = ultimo.replace('![](', `![${texto.replace(/[[\]]/g, '')}](`); continue }
    if (/^(heading|t[ií]tulo|title|subtitle)/i.test(estilo) || /^Ttulo/.test(estilo)) blocos.push(`## ${texto}`)
    else if (/quote|cita/i.test(estilo)) blocos.push(`> ${texto}`)
    else blocos.push(texto)
  }
  return { texto: blocos.join('\n\n'), imagens }
}

export async function extrairPdf(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false }).promise
  const paragrafos = []
  let atual = ''
  for (let n = 1; n <= doc.numPages; n++) {
    const c = await (await doc.getPage(n)).getTextContent()
    let ultimoY = null
    let altura = 12
    for (const it of c.items) {
      if (!('str' in it)) continue
      const y = it.transform[5]
      if (it.height) altura = it.height
      // um salto maior do que linha e meia: parágrafo novo
      if (ultimoY !== null && Math.abs(ultimoY - y) > altura * 1.8 && atual.trim()) { paragrafos.push(atual.trim()); atual = '' }
      atual += it.str
      atual += it.hasEOL ? (atual.endsWith('-') ? '' : ' ') : ''
      if (it.hasEOL && atual.endsWith('-')) atual = atual.slice(0, -1)
      ultimoY = y
    }
    if (atual.trim()) { paragrafos.push(atual.trim()); atual = '' }
  }
  await doc.destroy()
  // tiram-se os números de página soltos
  return { texto: paragrafos.map((p) => p.replace(/\s+/g, ' ')).filter((p) => !/^\d{1,3}$/.test(p)).join('\n\n'), imagens: [] }
}
