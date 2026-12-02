import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { criarAmbiente } from '../apoio/ambiente.js'
import { extrairDocx } from '../../src/aplicacao/revista/extrair.js'

const TIPO_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082', 'hex')
const p = (t, estilo = '') => `<w:p>${estilo ? `<w:pPr><w:pStyle w:val="${estilo}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
// um Word verdadeiro (mínimo): título, parágrafos, uma citação e uma imagem com legenda
function docx() {
  const corpo = [p('Introdução', 'Heading1'), p('A cooperação &amp; o ensino militar.'), p('«Cooperar é formar.»', 'Quote'),
    '<w:p><w:r><w:drawing><a:blip xmlns:a="x" r:embed="rId9"/></w:drawing></w:r></w:p>', p('Figura 1 – A Escola.'), p('Último parágrafo.')].join('')
  return Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(`<?xml version="1.0"?><w:document xmlns:w="w" xmlns:r="r"><w:body>${corpo}</w:body></w:document>`),
    'word/_rels/document.xml.rels': strToU8('<Relationships><Relationship Id="rId9" Type="image" Target="media/image1.png"/></Relationships>'),
    'word/media/image1.png': new Uint8Array(PNG),
  }))
}
const RESUMO = 'O artigo revê as fases da cooperação militar e propõe três linhas de trabalho para a próxima década.'

describe('Revista: montagem automática do número', () => {
  let amb, editor, paginador, tradutor, id
  before(async () => {
    amb = await criarAmbiente()
    editor = amb.com((await amb.criarUtilizador('editor_revista')).token)
    paginador = amb.com((await amb.criarUtilizador('paginador_revista')).token)
    tradutor = amb.com((await amb.criarUtilizador('tradutor_revista')).token)
    id = (await amb.http().post('/api/revista/enviar').field('titulo', 'Angola e a Rússia: o ensino militar').field('tipo', 'artigo').field('resumo', RESUMO)
      .field('lingua', 'pt').field('contactoEmail', 'autor@instituto.ao').field('autores', JSON.stringify([{ nome: 'Autor Da Silva', instituicao: 'ISEM' }]))
      .attach('ficheiro', docx(), { filename: 'artigo.docx', contentType: TIPO_DOCX }).expect(201)).body.id
  })
  after(() => amb.fechar())

  it('tira do Word os subtítulos, as citações e as imagens com a legenda', () => {
    const r = extrairDocx(docx())
    assert.equal(r.texto, '## Introdução\n\nA cooperação & o ensino militar.\n\n> «Cooperar é formar.»\n\n![Figura 1 – A Escola.](img:imagem1.png)\n\nÚltimo parágrafo.')
    assert.equal(r.imagens[0].tipo, 'image/png')
  })

  it('o texto extrai-se e traduz-se; só textos aceites entram no número; a montagem e o sumário', async () => {
    const ex = (await editor.post(`/api/admin/revista/textos/${id}/extrair`).expect(200)).body
    assert.match(ex.paginacao.pt.texto, /^## Introdução/)
    assert.deepEqual(ex.imagens, ['imagem1.png'])
    await editor.get(`/api/admin/revista/textos/${id}/imagens/imagem1.png`).expect(200)
    await tradutor.put(`/api/admin/revista/textos/${id}/paginacao/ru`).send({ titulo: 'Ангола и Россия', resumo: 'Резюме', texto: 'Текст статьи.' }).expect(200)
    const n = (await paginador.post('/api/admin/revista/numeros').send({ numero: 3, data: '2027-06', titulo: 'Cooperação', editorial: { pt: { titulo: 'Uma revista, cinco línguas', texto: 'Texto.', assina: 'A Direcção' } } }).expect(201)).body
    assert.equal((await paginador.post('/api/admin/revista/numeros').send({ numero: 3, data: '2027-06', titulo: 'Outro' })).status, 409)
    // ainda não aceite
    assert.equal((await paginador.put(`/api/admin/revista/numeros/${n.id}/textos`).send({ ids: [id] })).status, 400)
    await amb.contentor.prisma.revistaSubmissao.update({ where: { id }, data: { estado: 'aceite' } })
    assert.equal((await paginador.get('/api/admin/revista/numeros-disponiveis').expect(200)).body.length, 1)
    await paginador.put(`/api/admin/revista/numeros/${n.id}/textos`).send({ ids: [id] }).expect(200)
    const ru = (await paginador.get(`/api/admin/revista/numeros/${n.id}/montagem/ru`).expect(200)).body
    assert.equal(ru.textos[0].titulo, 'Ангола и Россия')
    assert.equal(ru.textos[0].traduzido, true)
    const pt = (await paginador.get(`/api/admin/revista/numeros/${n.id}/montagem/pt`).expect(200)).body
    assert.equal(pt.numero.editorial.titulo, 'Uma revista, cinco línguas')
    assert.equal(pt.revista.nome, 'Revista da Escola Superior de Guerra')
    const f = (await paginador.put(`/api/admin/revista/numeros/${n.id}/sumario/pt`).send({ linhas: [{ titulo: 'Angola e a Rússia', autor: 'Autor Da Silva', pagina: 4, seccao: 'Dossiê' }], fechar: true }).expect(200)).body
    assert.equal(f.estado, 'fechado')
    assert.equal(f.sumario.pt[0].pagina, 4)
    assert.equal((await paginador.delete(`/api/admin/revista/numeros/${n.id}`)).status, 409)
  })

  it('publicar no site: o PDF de cada língua; o site lê os números publicados, a capa e o PDF', async () => {
    const n = (await paginador.get('/api/admin/revista/numeros').expect(200)).body[0]
    assert.deepEqual((await amb.http().get('/api/revista/numeros').expect(200)).body, [])
    const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
    assert.equal((await paginador.put(`/api/admin/revista/numeros/${n.id}/pdf/pt`).attach('ficheiro', PNG, { filename: 'x.png', contentType: 'image/png' })).status, 400)
    const r = (await paginador.put(`/api/admin/revista/numeros/${n.id}/pdf/pt`).attach('ficheiro', PDF, { filename: 'revista.pdf', contentType: 'application/pdf' }).expect(200)).body
    assert.deepEqual(r.pdfs, ['pt'])
    const pub = (await amb.http().get('/api/revista/numeros?lingua=ru').expect(200)).body
    assert.equal(pub.length, 1)
    assert.equal(pub[0].lingua, 'pt')
    assert.equal(pub[0].sumario[0].pagina, 4)
    const f = await amb.http().get(`/api/revista/numeros/${n.id}/pdf?lingua=ru`).expect(200)
    assert.equal(f.headers['content-type'], 'application/pdf')
    await paginador.delete(`/api/admin/revista/numeros/${n.id}/pdf/pt`).expect(200)
    assert.deepEqual((await amb.http().get('/api/revista/numeros').expect(200)).body, [])
    assert.equal((await amb.http().get(`/api/revista/numeros/${n.id}/pdf`)).status, 404)
  })
})
