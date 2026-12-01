/*
  Descarregar um documento oficial (a folha que se imprime) em Word: um .doc no formato «página Web de ficheiro
  único» (MHTML), que o Word abre e grava como .docx. Leva o brasão e as fotografias dentro do ficheiro, a folha A4
  (vertical ou horizontal) e as tabelas com as bordas. O que no ecrã está lado a lado (o «Aprovado» e o cabeçalho,
  as assinaturas, os campos) passa a uma tabela sem bordas, que é o que o Word entende.
*/
const CSS = `
@page Folha { size: 595.3pt 841.9pt; margin: 2cm 2cm 2cm 2cm; mso-page-orientation: portrait; }
@page FolhaLarga { size: 841.9pt 595.3pt; margin: 1.5cm 1.5cm 1.5cm 1.5cm; mso-page-orientation: landscape; }
div.Folha { page: Folha; }
div.FolhaLarga { page: FolhaLarga; }
body { font-family: 'Times New Roman', serif; font-size: 11pt; color: #000; }
p, div { margin: 0; }
.of-cabecalho { text-align: center; text-transform: uppercase; font-weight: bold; font-size: 10pt; line-height: 1.4; }
.of-repar { font-weight: normal; text-transform: none; }
.of-titulo { text-align: center; font-size: 14pt; font-weight: bold; text-transform: uppercase; border-bottom: 1.5pt solid #000; margin: 10pt 0 2pt 0; padding-bottom: 4pt; }
.of-subtitulo { text-align: center; color: #444; margin-bottom: 10pt; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0; }
th, td { border: 0.75pt solid #555; padding: 3pt 5pt; vertical-align: middle; font-size: 10pt; }
th { background: #eeeeee; font-size: 9pt; text-transform: uppercase; }
.of-num, .of-centro { text-align: center; }
table.of-sem-bordas, table.of-sem-bordas td { border: none; background: none; }
table.of-sem-bordas td { vertical-align: top; text-align: center; }
.of-aprovado, .of-assinatura { text-align: center; text-transform: uppercase; font-size: 10pt; }
.of-aprovado-titulo { font-weight: bold; letter-spacing: 1pt; }
.of-assinante-cargo { font-weight: bold; text-transform: uppercase; margin-bottom: 28pt; }
.of-assinante-nome { font-weight: bold; }
.of-rodape { text-align: right; margin-top: 16pt; }
h2 { font-size: 11pt; text-transform: uppercase; margin-top: 10pt; }
.of-docente td { background: #f4f4f4; font-weight: bold; }
`

const base64DeTexto = (t) => {
  const bytes = new TextEncoder().encode(t)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const base64DeBlob = (b) => new Promise((ok, falha) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1] ?? '')
  r.onerror = falha
  r.readAsDataURL(b)
})
const partir = (b64) => b64.replace(/.{1,76}/g, '$&\r\n')

// o que está lado a lado (grelha ou flex) passa a uma tabela de uma linha, sem bordas
function emTabela(doc, el, larguras) {
  const filhos = [...el.children]
  if (!filhos.length) return
  const t = doc.createElement('table')
  t.className = 'of-sem-bordas'
  const tr = t.insertRow()
  filhos.forEach((f, i) => {
    const td = tr.insertCell()
    if (larguras?.[i]) td.setAttribute('width', larguras[i])
    td.appendChild(f)
  })
  el.replaceWith(t)
}

export async function descarregarWord(folha, nome, { paisagem = false } = {}) {
  const doc = document.implementation.createHTMLDocument('')
  const copia = doc.importNode(folha, true)
  // o que não sai na impressão também não vai para o Word
  copia.querySelectorAll('.p-sem-impressao, .d-print-none, .of-acoes, button, script').forEach((e) => e.remove())
  // a linha da assinatura: no Word, um traço
  copia.querySelectorAll('.of-linha').forEach((e) => { e.textContent = '_______________________________' })
  copia.querySelectorAll('.of-topo').forEach((e) => emTabela(doc, e, ['28%', '44%', '28%']))
  copia.querySelectorAll('.of-assinaturas').forEach((e) => emTabela(doc, e))
  // as imagens (o brasão, as fotografias): dentro do ficheiro, com o tamanho com que se vêem
  const originais = [...folha.querySelectorAll('img')]
  const partes = []
  const imgs = [...copia.querySelectorAll('img')]
  for (let i = 0; i < imgs.length; i++) {
    const img = imgs[i]
    const orig = originais[i]
    try {
      const b = await (await fetch(img.getAttribute('src'))).blob()
      const tipo = b.type || 'image/png'
      const local = `file:///C:/esg/imagem${i}.${tipo.split('/')[1]?.replace('jpeg', 'jpg') || 'png'}`
      partes.push({ local, tipo, dados: await base64DeBlob(b) })
      img.setAttribute('src', local)
      const w = Math.round(orig?.getBoundingClientRect().width || orig?.width || 0)
      const h = Math.round(orig?.getBoundingClientRect().height || orig?.height || 0)
      if (w && h) { img.setAttribute('width', String(w)); img.setAttribute('height', String(h)) }
    } catch {
      img.remove()
    }
  }
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${nome.replace(/[<>&]/g, '')}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>${CSS}</style></head>
<body><div class="${paisagem ? 'FolhaLarga' : 'Folha'}">${copia.innerHTML}</div></body></html>`
  const fronteira = '----=_Documento_ESG'
  const corpo = [
    'MIME-Version: 1.0', `Content-Type: multipart/related; boundary="${fronteira}"; type="text/html"`, '',
    `--${fronteira}`, 'Content-Location: file:///C:/esg/documento.htm', 'Content-Transfer-Encoding: base64', 'Content-Type: text/html; charset="utf-8"', '',
    partir(base64DeTexto(html)),
    ...partes.flatMap((p) => [`--${fronteira}`, `Content-Location: ${p.local}`, 'Content-Transfer-Encoding: base64', `Content-Type: ${p.tipo}`, '', partir(p.dados)]),
    `--${fronteira}--`, '',
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob([corpo], { type: 'application/msword' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'documento'}.doc`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
