import { lerCsv, lerXlsx } from '../academico/lerFolha'
import { t as tx } from '../../../i18n/linguas'

/*
  Peças comuns da biblioteca no painel: os tipos de leitor, procurar um leitor (conta do portal ou leitor da
  biblioteca, também pelo cartão lido), ler uma folha de Excel com colunas reconhecidas pelo nome, e imprimir em
  PDF as etiquetas dos exemplares e os cartões de leitor (com QR, que o leitor de códigos lê ao balcão).
*/
export const TIPOS_LEITOR = { estudante: tx('Estudante'), docente: tx('Docente'), efectivo: tx('Pessoal da Escola'), externo: tx('Leitor externo'), visitante: tx('Visitante') }
export const nomeTipo = (t) => TIPOS_LEITOR[t] ?? t

// uma folha (Excel .xlsx ou CSV) com cabeçalho: as colunas reconhecem-se pelos nomes (sem acentos)
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
export async function lerTabela(ficheiro, campos) {
  let tabela
  if (/\.xlsx$/i.test(ficheiro.name)) tabela = await lerXlsx(await ficheiro.arrayBuffer())
  else if (/\.(csv|txt)$/i.test(ficheiro.name)) tabela = lerCsv(await ficheiro.text())
  else throw new Error(tx('Use um ficheiro Excel (.xlsx) ou CSV. Os .xls antigos: grave primeiro como .xlsx.'))
  // o cabeçalho pode não estar na primeira linha (títulos por cima): a primeira linha com pelo menos 2 colunas conhecidas
  const conhecidas = (l) => l.filter((h) => Object.values(campos).some((re) => re.test(sem(h)))).length
  const i = Math.max(0, tabela.findIndex((l) => conhecidas(l) >= 2))
  const cab = tabela[i] ?? []
  const colunas = {}
  cab.forEach((h, k) => {
    const campo = Object.keys(campos).find((c) => campos[c].test(sem(h)))
    if (campo && colunas[campo] === undefined) colunas[campo] = k
  })
  const linhas = tabela.slice(i + 1).map((l) => Object.fromEntries(Object.entries(colunas).map(([c, k]) => [c, String(l[k] ?? '').trim()]))).filter((l) => Object.values(l).some(Boolean))
  return { linhas, colunas: Object.keys(colunas) }
}

const qr = async (texto) => (await import('qrcode')).default.toDataURL(texto, { margin: 0, width: 220, errorCorrectionLevel: 'M' })
const corta = (doc, t, largura) => {
  const l = doc.splitTextToSize(String(t ?? ''), largura)
  return l.length > 2 ? [l[0], `${l[1].slice(0, -1)}…`] : l
}

// etiquetas dos exemplares (A4, 3 × 8): QR com o código, o código, a cota e o título — para colar na lombada/capa
export async function imprimirEtiquetas(exemplares, { titulo = 'Etiquetas' } = {}) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const L = 70
  const A = 37.1
  for (const [i, x] of exemplares.entries()) {
    const k = i % 24
    if (i && !k) doc.addPage()
    const cx = (k % 3) * L
    const cy = Math.floor(k / 3) * A
    doc.setDrawColor(220)
    doc.rect(cx + 2, cy + 2, L - 4, A - 4)
    doc.addImage(await qr(x.codigo), 'PNG', cx + 5, cy + 6, 24, 24)
    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(20)
    doc.text(x.codigo, cx + 32, cy + 11)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(90)
    if (x.cota) doc.text(String(x.cota).slice(0, 26), cx + 32, cy + 16)
    doc.setTextColor(40)
    doc.text(corta(doc, x.titulo, 34), cx + 32, cy + 21)
    doc.setFontSize(6).setTextColor(140)
    doc.text('Biblioteca · Escola Superior de Guerra', cx + 5, cy + 33)
  }
  doc.save(`${titulo}.pdf`)
}

// cartões de leitor (A4, 2 × 5, do tamanho de um cartão bancário): nome, n.º, tipo, validade e o QR do n.º
export async function imprimirCartoes(leitores) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const L = 85.6
  const A = 54
  for (const [i, l] of leitores.entries()) {
    const k = i % 10
    if (i && !k) doc.addPage()
    const cx = 15 + (k % 2) * (L + 9)
    const cy = 12 + Math.floor(k / 2) * (A + 2)
    doc.setFillColor(20, 16, 14)
    doc.roundedRect(cx, cy, L, A, 3, 3, 'F')
    doc.setFillColor(229, 57, 23)
    doc.rect(cx, cy + 12, L / 3, 1.2, 'F')
    doc.setFillColor(0, 0, 0)
    doc.rect(cx + L / 3, cy + 12, L / 3, 1.2, 'F')
    doc.setFillColor(201, 162, 39)
    doc.rect(cx + (2 * L) / 3, cy + 12, L / 3, 1.2, 'F')
    doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(9)
    doc.text('BIBLIOTECA · ESCOLA SUPERIOR DE GUERRA', cx + 5, cy + 8)
    doc.setFillColor(255, 255, 255)
    doc.roundedRect(cx + L - 30, cy + 17, 26, 26, 1.5, 1.5, 'F')
    doc.addImage(await qr(l.numero), 'PNG', cx + L - 28, cy + 19, 22, 22)
    doc.setFontSize(7).setFont('helvetica', 'normal').setTextColor(201, 162, 39)
    doc.text('CARTÃO DE LEITOR', cx + 5, cy + 20)
    doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(11)
    doc.text(corta(doc, l.nome, L - 40), cx + 5, cy + 26)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(220)
    doc.text(`${nomeTipo(l.tipo)}${l.instituicao ? ` · ${String(l.instituicao).slice(0, 24)}` : ''}`, cx + 5, cy + 38)
    doc.setFont('courier', 'bold').setFontSize(12).setTextColor(255)
    doc.text(l.numero, cx + 5, cy + 46)
    doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(200)
    doc.text(l.validoAte ? `Válido até ${new Date(l.validoAte).toLocaleDateString('pt-PT')}` : 'Apresente este cartão no balcão e nas salas de leitura', cx + 5, cy + 50.5)
  }
  doc.save('cartoes-de-leitor.pdf')
}
