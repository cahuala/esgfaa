#!/usr/bin/env node
/*
  O acervo da biblioteca da Escola (do HD) para a carga do Sistema de Biblioteca:
    - a base de dados dos livros na estante (Excel: Nº, TEMA, AUTOR, Q, ACER, EST, PART, OBS., em secções como
      «Manuais de Direito», «ECONOMIA», «GUERRAS»…): cada linha é uma obra com Q exemplares; a secção é o assunto;
    - a pasta dos livros digitais (PDF): cada PDF é uma obra com a versão digital (o título, o autor e o assunto
      revistos à mão em DIGITAIS, a partir do nome do ficheiro).
  Escreve, na pasta de saída: estante.json, digitais.json, digitais/<n>.pdf e CONFERIR.txt (o que convém ver à mão).
  O HD só se lê. Os dados ficam fora do git (instalador/pendrive).
    node instalador/conversores/acervo-biblioteca.mjs <base.xlsx> <pasta dos PDF> <pasta de saída>
*/
import fs from 'node:fs'
import path from 'node:path'
import { lerXlsx } from '../lerXlsx.mjs'

const [xlsx, pastaPdf, saida] = process.argv.slice(2)
if (!xlsx || !pastaPdf || !saida) { console.error('Uso: node acervo-biblioteca.mjs <base.xlsx> <pasta dos PDF> <pasta de saída>'); process.exit(1) }

const t = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const sem = (v) => t(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
// «MANUAIS  de HISTÓRIAS» → «Manuais de histórias»
const CORRIGIR = { diplomacia: 'Diplomacia', geofrafia: 'Geografia', didatica: 'Didáctica', 'manuais de historias': 'Manuais de História' }
const assunto = (s) => { const x = t(s).toLowerCase(); return CORRIGIR[sem(x)] ?? x.charAt(0).toUpperCase() + x.slice(1) }
// uma secção: só o nome, quase tudo em maiúsculas («GUERRAS», «MANUAIS  de HISTÓRIAS»)
const eSeccao = (s) => { const l = s.replace(/[^A-Za-zÀ-ÿ]/g, ''); return l.length >= 3 && l.replace(/[^A-ZÀ-Þ]/g, '').length / l.length >= 0.6 }
const titulo = (s) => t(s).replace(/\s*\.+$/, '').replace(/\s+([.,;:])/g, '$1')
// os autores separados por «/» ou « - »; uma colecção ou instituição fica como está
const autores = (s) => t(s).split(/\s*\/\s*|\s+[-–]\s+/).map((a) => a.replace(/\.$/, '').trim()).filter((a) => a.length > 1)
const tipoDaSeccao = (s) => (/dicion/i.test(sem(s)) ? 'dicionario' : /enciclop/i.test(sem(s)) ? 'enciclopedia' : 'livro')

// ---------- os livros na estante ----------
const linhas = await lerXlsx(fs.readFileSync(xlsx))
const estante = []
const conferir = []
let seccao = ''
for (const [i, r] of linhas.entries()) {
  const c = r.map(t)
  // a primeira linha da folha traz o título da primeira secção no fim («… Manuais de Direito»)
  if (i === 0 && /manuais de direito/i.test(c.join(' '))) { seccao = 'Manuais de Direito'; continue }
  const tema = c[1]
  if (!tema || sem(tema) === 'tema') continue
  const resto = c.slice(2).filter(Boolean)
  // a linha de uma secção: só o nome, em maiúsculas
  if (!resto.length && !c[0] && eSeccao(tema)) { seccao = assunto(tema); continue }
  const q = Number(c[3])
  const o = {
    titulo: titulo(tema), autores: autores(c[2]), exemplares: Number.isInteger(q) && q > 0 ? Math.min(q, 50) : 1,
    assuntos: [seccao].filter(Boolean), tipo: tipoDaSeccao(seccao),
    localizacao: [c[5] && `Estante ${c[5]}`, c[6] && `Prateleira ${c[6]}`].filter(Boolean).join(', '),
    linha: i + 1,
  }
  if (!o.autores.length) conferir.push(`Estante, linha ${i + 1}: «${o.titulo}» sem autor.`)
  if (!(Number.isInteger(q) && q > 0)) conferir.push(`Estante, linha ${i + 1}: «${o.titulo}» sem quantidade (fica 1 exemplar).`)
  if (o.titulo.length < 3) { conferir.push(`Estante, linha ${i + 1}: título curto de mais («${o.titulo}») — não entra.`); continue }
  estante.push(o)
}

// ---------- os livros digitais (o nome do ficheiro revisto) ----------
const INV = 'Metodologia da investigação'
const DIGITAIS = {
  'Análise das capacidadses do Exército.pdf': ['Análise das Capacidades do Exército', [], 'Defesa'],
  'ARH - Fundamentos Básicos - Chiavenato.pdf': ['Administração de Recursos Humanos: Fundamentos Básicos', ['Idalberto Chiavenato'], 'Gestão'],
  'Avaliação do Desempenho (SIADAP).pdf': ['Avaliação do Desempenho (SIADAP)', [], 'Gestão', 'manual'],
  'Cadernos_IUM_36_Grande_Medio_Oriente_Alargado_Vol2.pdf': ['O Grande Médio Oriente Alargado, Vol. 2 (Cadernos do IUM n.º 36)', ['Instituto Universitário Militar'], 'Geopolítica'],
  'Como escrever a sua Tese_Página ISCSP.pdf': ['Como Escrever a sua Tese', ['ISCSP'], INV],
  'COMO FAZER INVESTIGAÇÕES_Segundo Bolonha.pdf': ['Como Fazer Investigação segundo Bolonha', [], INV],
  'Como organizar um projecto de investigação.pdf': ['Como Organizar um Projecto de Investigação', [], INV],
  'ELABORAÇÃO DE AC.pdf': ['Elaboração de AC', [], 'Ensino militar', 'documento'],
  'Estudos de Terrorismo.pdf': ['Estudos de Terrorismo', [], 'Segurança'],
  'Estudos_Estrategicos de Terrorismo.pdf': ['Estudos Estratégicos de Terrorismo', [], 'Segurança'],
  'Geopolitica e Geo-Estratégia, cap.livro IESM 2014.pdf': ['Geopolítica e Geoestratégia', ['IESM'], 'Geopolítica', 'livro', 2014],
  'Gestão de Pessoas Idalberto Chiavenato.pdf': ['Gestão de Pessoas', ['Idalberto Chiavenato'], 'Gestão'],
  'Indústria de Defesa Militar.pdf': ['Indústria de Defesa Militar', [], 'Defesa'],
  'Investigaçao em C.  Sociais - Raymond Quivy ActividadesCOMPLETOCPOG1213.pdf': ['Investigação em Ciências Sociais: Actividades', ['Raymond Quivy'], INV],
  'Liderança estratégico e pensamento estratégico.pdf': ['Liderança Estratégica e Pensamento Estratégico', [], 'Liderança'],
  'Manual de MIC.pdf': ['Manual de MIC', [], 'Ensino militar', 'manual'],
  'Manual de Procedimentos Gestao RH Exercito Português.pdf': ['Manual de Procedimentos de Gestão de Recursos Humanos', ['Exército Português'], 'Gestão', 'manual'],
  'ManualInvestigação CS - Quivy - Bom.pdf': ['Manual de Investigação em Ciências Sociais (versão de estudo)', ['Raymond Quivy', 'Luc Van Campenhoudt'], INV],
  'Metodologia cientifica.pdf': ['Metodologia Científica', [], INV],
  'Metodologia_Científica_EsAO.pdf': ['Metodologia Científica (EsAO)', ['Escola de Aperfeiçoamento de Oficiais'], INV],
  'Metodologia_da_Invest._Cient..pdf': ['Metodologia da Investigação Científica', [], INV],
  'Metodologia_de_Estudo de Estado-Maior -APA.pdf': ['Metodologia de Estudo de Estado-Maior (APA)', [], 'Ensino militar'],
  'Mirian Goldenberg.-A arte de pesquisar _ como fazer pesquisa qualitativa em ciências sociais.pdf': ['A Arte de Pesquisar: como fazer pesquisa qualitativa em Ciências Sociais', ['Mirian Goldenberg'], INV],
  'O Homem Mais Rico da babilonia.pdf': ['O Homem Mais Rico da Babilónia', ['George S. Clason'], 'Economia'],
  'O Militar e o cidadão e as ralações civis - Militar.pdf': ['O Militar e o Cidadão: as Relações Civis-Militares', [], 'Defesa'],
  'pai_rico_pai_pobre_completo.pdf': ['Pai Rico, Pai Pobre', ['Robert T. Kiyosaki'], 'Economia'],
  'Para abrir as ciências sociais.PDF': ['Para Abrir as Ciências Sociais', ['Immanuel Wallerstein'], 'Sociologia'],
  'Potencias_Maritimas.pdf': ['Potências Marítimas', [], 'Geopolítica'],
  'Proposal for MPC 2021.pdf': ['Proposal for MPC 2021', [], 'Ensino militar', 'documento', null, 'en'],
  'QUIVY_&_CAMPENHOUDT._Manual_de_Investigacao_em_Ciencias_Sociais.pdf': ['Manual de Investigação em Ciências Sociais', ['Raymond Quivy', 'Luc Van Campenhoudt'], INV],
  'TGA_Chiavenato_7Ed2004.pdf': ['Introdução à Teoria Geral da Administração', ['Idalberto Chiavenato'], 'Gestão', 'livro', 2004, 'pt', '7.ª'],
  'Teoria de gestalt-poligrafo.pdf': ['Teoria da Gestalt (polígrafo)', [], 'Psicologia'],
  'Umberto_Eco_-_Como_se_faz_uma_tese.pdf': ['Como se Faz uma Tese', ['Umberto Eco'], INV],
  '_Atualidade_25_Relacoes_UE_Africa..pdf': ['Relações União Europeia – África (Atualidade n.º 25)', [], 'Relações internacionais'],
}
fs.mkdirSync(path.join(saida, 'digitais'), { recursive: true })
const digitais = []
const pdfs = fs.readdirSync(pastaPdf).filter((f) => /\.pdf$/i.test(f) && !f.startsWith('.')).sort((a, b) => a.localeCompare(b, 'pt'))
for (const [n, f] of pdfs.entries()) {
  const m = DIGITAIS[f] ?? DIGITAIS[f.normalize('NFC')] ?? DIGITAIS[Object.keys(DIGITAIS).find((k) => k.normalize('NFC') === f.normalize('NFC'))]
  const [tit, aut, ass, tipo = 'livro', ano = null, idioma = 'pt', edicao = ''] = m ?? [titulo(f.replace(/\.pdf$/i, '').replace(/_/g, ' ')), [], '']
  if (!m) conferir.push(`Digital: «${f}» sem ficha revista (título tirado do nome do ficheiro).`)
  const destino = `${String(n + 1).padStart(3, '0')}.pdf`
  fs.copyFileSync(path.join(pastaPdf, f), path.join(saida, 'digitais', destino))
  digitais.push({ ficheiro: destino, nomeOriginal: f.normalize('NFC'), titulo: tit, autores: aut, assuntos: [ass].filter(Boolean), tipo, ano, idioma, edicao, tamanho: fs.statSync(path.join(pastaPdf, f)).size })
}

fs.writeFileSync(path.join(saida, 'estante.json'), JSON.stringify({ tipo: 'biblioteca-estante', origem: path.basename(xlsx), obras: estante }, null, 1))
fs.writeFileSync(path.join(saida, 'digitais.json'), JSON.stringify({ tipo: 'biblioteca-digitais', obras: digitais }, null, 1))
const resumo = [
  `Acervo da biblioteca — ${new Date().toISOString().slice(0, 10)}`,
  `Livros na estante: ${estante.length} obra(s), ${estante.reduce((s, o) => s + o.exemplares, 0)} exemplar(es), em ${new Set(estante.map((o) => o.assuntos[0])).size} secção(ões).`,
  `Livros digitais: ${digitais.length} PDF (${Math.round(digitais.reduce((s, o) => s + o.tamanho, 0) / 1048576)} MB).`,
  '', 'Para conferir:', ...(conferir.length ? conferir.map((x) => `- ${x}`) : ['- nada']),
]
fs.writeFileSync(path.join(saida, 'CONFERIR.txt'), `\uFEFF${resumo.join('\r\n')}\r\n`)
console.log(resumo.slice(0, 3).join('\n'))
console.log(`${conferir.length} linha(s) para conferir (CONFERIR.txt).`)
