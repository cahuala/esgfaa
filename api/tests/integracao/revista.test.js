import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

// um .docx mínimo (o conteúdo começa por «PK», como os ficheiros do Word)
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(200, 1)])
const TIPO_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const RESUMO = 'O artigo revê as fases da cooperação militar e propõe três linhas de trabalho para a próxima década.'

/*
  O Sistema da Revista: uma instituição envia um artigo pela página pública e recebe um código; a secretaria
  encaminha para avaliação; o avaliador dá o parecer às cegas (não vê os autores); os dois directores decidem —
  o artigo só é aceite com o «sim» dos dois; um pedido de correcções devolve ao autor, que envia a versão corrigida.
*/
describe('Revista: envio, avaliação às cegas e decisão dos dois directores', () => {
  let amb, editor, avaliador, dir1, dir2, contaAval, contaDir1, contaDir2, codigo, id
  const enviar = (extra = {}) => amb.http().post('/api/revista/enviar')
    .field('titulo', 'Angola e a Rússia: do ensino militar ao conhecimento partilhado').field('tipo', 'artigo').field('resumo', RESUMO)
    .field('palavras', 'cooperação; ensino militar').field('lingua', 'pt').field('contactoEmail', 'Autor@Instituto.ao')
    .field('autores', JSON.stringify([{ nome: 'Autor Secreto Da Silva', instituicao: 'Instituto Superior de Estudos Militares', email: 'autor@instituto.ao' }]))
    .field('site', extra.site ?? '')
    .attach('ficheiro', DOCX, { filename: 'artigo-autor-secreto.docx', contentType: TIPO_DOCX })
  const correio = () => amb.contentor.correio

  before(async () => {
    amb = await criarAmbiente()
    contaAval = await amb.criarUtilizador('avaliador_revista')
    contaDir1 = await amb.criarUtilizador('director_revista')
    contaDir2 = await amb.criarUtilizador('director_revista')
    editor = amb.com((await amb.criarUtilizador('editor_revista')).token)
    avaliador = amb.com(contaAval.token)
    dir1 = amb.com(contaDir1.token)
    dir2 = amb.com(contaDir2.token)
  })
  after(() => amb.fechar())

  it('a página pública dá as normas e as secções iniciais; recusa robôs e ficheiros que não são texto', async () => {
    const info = (await amb.http().get('/api/revista/info').expect(200)).body
    assert.ok(info.seccoes.length >= 8)
    assert.equal(info.seccoes[0].nome.ru, 'Досье')
    assert.equal((await enviar({ site: 'robo' })).status, 400)
    const img = await amb.http().post('/api/revista/enviar').field('titulo', 'Um título qualquer').field('contactoEmail', 'a@b.ao')
      .field('autores', JSON.stringify([{ nome: 'Alguém Qualquer' }])).attach('ficheiro', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 'x.png', contentType: 'image/png' })
    assert.equal(img.status, 400)
  })

  it('o envio dá um código; o autor vê o estado só com o código e o seu e-mail', async () => {
    const n = correio().enviados.length
    const r = (await enviar().expect(201)).body
    codigo = r.codigo
    id = r.id
    assert.match(codigo, /^RV-\d{4}-[A-Z2-9]{6}$/)
    assert.ok(correio().enviados.slice(n).some((m) => m.para === 'autor@instituto.ao' && m.assunto.includes(codigo)))
    assert.equal((await amb.http().post('/api/revista/estado').send({ codigo, email: 'outro@x.ao' })).status, 404)
    assert.equal((await amb.http().post('/api/revista/estado').send({ codigo, email: 'autor@instituto.ao' }).expect(200)).body.estado, 'recebida')
  })

  it('o editor configura os dois directores e encaminha para avaliação; o avaliador não vê os autores', async () => {
    await editor.put('/api/admin/revista/configuracao').send({ aprovadores: [contaDir1.id, contaDir2.id], email: { smtpSenha: 'segredo-do-email' } }).expect(200)
    const cfg = (await editor.get('/api/admin/revista/configuracao').expect(200)).body
    assert.deepEqual(cfg.aprovadores.sort(), [contaDir1.id, contaDir2.id].sort())
    assert.equal(cfg.email.smtpSenha, undefined)
    assert.equal(cfg.email.smtpSenhaDefinida, true)
    await editor.post(`/api/admin/revista/textos/${id}/encaminhar`).send({ acao: 'avaliar', avaliadores: [contaAval.id] }).expect(200)
    const minhas = (await avaliador.get('/api/admin/revista/avaliacoes').expect(200)).body
    assert.equal(minhas.length, 1)
    const a = (await avaliador.get(`/api/admin/revista/avaliacoes/${minhas[0].id}`).expect(200)).body
    assert.equal(JSON.stringify(a).includes('Secreto'), false)
    assert.equal(JSON.stringify(a).includes('Instituto Superior'), false)
    // o ficheiro chega-lhe sem o nome original; a ficha completa do texto não é para ele
    const f = await avaliador.get(`/api/admin/revista/textos/${id}/ficheiros/${a.texto.ficheiroId}`).expect(200)
    assert.match(f.headers['content-disposition'], /RV-\d{4}-/)
    assert.equal(f.headers['content-disposition'].includes('secreto'), false)
    assert.equal((await avaliador.get(`/api/admin/revista/textos/${id}`)).status, 403)
    await avaliador.post(`/api/admin/revista/avaliacoes/${minhas[0].id}`).send({ parecer: 'correcoes', paraAutor: 'Rever a secção 2 e acrescentar as fontes das datas.', paraEditor: 'Bom texto.' }).expect(200)
  })

  it('um director aprova, o outro pede correcções: volta ao autor, que vê os comentários e envia a versão corrigida', async () => {
    await editor.post(`/api/admin/revista/textos/${id}/encaminhar`).send({ acao: 'decisao' }).expect(200)
    assert.equal((await dir1.post(`/api/admin/revista/textos/${id}/decisao`).send({ decisao: 'aprovar' }).expect(200)).body.estado, 'em_decisao')
    assert.equal((await dir1.post(`/api/admin/revista/textos/${id}/decisao`).send({ decisao: 'aprovar' })).status, 409)
    assert.equal((await dir2.post(`/api/admin/revista/textos/${id}/decisao`).send({ decisao: 'correcoes' })).status, 400) // sem motivo
    assert.equal((await dir2.post(`/api/admin/revista/textos/${id}/decisao`).send({ decisao: 'correcoes', motivo: 'Acrescentar a bibliografia completa.' }).expect(200)).body.estado, 'correcoes')
    const est = (await amb.http().post('/api/revista/estado').send({ codigo, email: 'autor@instituto.ao' }).expect(200)).body
    assert.equal(est.podeCorrigir, true)
    assert.equal(est.comentarios[0].texto, 'Rever a secção 2 e acrescentar as fontes das datas.')
    assert.deepEqual(est.motivos, ['Acrescentar a bibliografia completa.'])
    const c = await amb.http().post('/api/revista/corrigir').field('codigo', codigo).field('email', 'autor@instituto.ao').field('nota', 'Bibliografia acrescentada.')
      .attach('ficheiro', DOCX, { filename: 'artigo-v2.docx', contentType: TIPO_DOCX }).expect(200)
    assert.equal(c.body.estado, 'em_decisao')
    assert.equal(c.body.ronda, 2)
  })

  it('na nova ronda, só com o «sim» dos dois directores fica aceite', async () => {
    assert.equal((await dir1.post(`/api/admin/revista/textos/${id}/decisao`).send({ decisao: 'aprovar' }).expect(200)).body.estado, 'em_decisao')
    const r = (await dir2.post(`/api/admin/revista/textos/${id}/decisao`).send({ decisao: 'aprovar' }).expect(200)).body
    assert.equal(r.estado, 'aceite')
    assert.equal(r.ficheiros.length, 2)
    const lista = (await editor.get('/api/admin/revista/textos?estado=aceite').expect(200)).body
    assert.equal(lista.textos[0].codigo, codigo)
  })

  it('a secretaria regista um texto que chegou por e-mail; os directores sem decidir vêem quantos esperam por eles', async () => {
    const r = await editor.post('/api/admin/revista/textos').field('titulo', 'Curiosidades da história militar').field('tipo', 'curiosidades')
      .field('contactoEmail', 'redaccao@esg.ao').field('autores', JSON.stringify([{ nome: 'Redacção da Revista' }]))
      .attach('ficheiro', DOCX, { filename: 'curiosidades.docx', contentType: TIPO_DOCX }).expect(201)
    const f = (await editor.get(`/api/admin/revista/textos/${r.body.id}`).expect(200)).body
    assert.equal(f.origem, 'email')
    await editor.post(`/api/admin/revista/textos/${r.body.id}/encaminhar`).send({ acao: 'decisao' }).expect(200)
    assert.equal((await dir1.get('/api/admin/revista/resumo').expect(200)).body.porDecidir, 1)
    // quem não é director não decide
    assert.equal((await editor.post(`/api/admin/revista/textos/${r.body.id}/decisao`).send({ decisao: 'aprovar' })).status, 403)
  })

  it('as secções: criar com o nome nas cinco línguas e a cor; não se apaga a que tem textos', async () => {
    const l = (await editor.post('/api/admin/revista/seccoes').send({ nome: { pt: 'Ciberdefesa', ru: 'Киберзащита', en: 'Cyber defence' }, cor: '#123456' }).expect(201)).body
    const nova = l.find((x) => x.nome.pt === 'Ciberdefesa')
    assert.equal(nova.cor, '#123456')
    await editor.delete(`/api/admin/revista/seccoes/${nova.id}`).expect(200)
    assert.equal((await avaliador.post('/api/admin/revista/seccoes').send({ nome: { pt: 'Não pode' } })).status, 403)
  })
  it('a área do autor: o percurso com as datas, as versões, os comentários de cada ronda e a carta — sem nomes', async () => {
    const e = (await amb.http().post('/api/revista/estado').send({ codigo, email: 'autor@instituto.ao' }).expect(200)).body
    assert.deepEqual(e.passos.map((p) => p.chave), ['recebida', 'em_avaliacao', 'em_decisao', 'decidido'])
    assert.ok(e.passos[0].em && e.passos[0].estado === 'feito')
    assert.ok(e.versoes.length >= 2, 'a versão corrigida também')
    assert.ok(e.rondas.length >= 1 && e.rondas[0].resultado === 'correcoes')
    if (e.estado === 'aceite') assert.equal(e.carta.decisao, 'aceite')
    // nunca os nomes dos avaliadores nem dos directores
    const tudo = JSON.stringify(e)
    for (const u of [contaAval, contaDir1, contaDir2].filter(Boolean)) assert.equal(tudo.includes(u.nome), false)
  })

  it('os tipos de texto mudam-se no painel: acrescentar, mudar o nome; um tipo com textos não se apaga', async () => {
    const atuais = (await editor.get('/api/admin/revista/tipos').expect(200)).body
    assert.equal(atuais.artigo, 'Artigo científico')
    const lista = Object.entries(atuais).map(([chave, nome]) => ({ chave, nome: chave === 'entrevista' ? 'Grande entrevista' : nome }))
    const novos = (await editor.put('/api/admin/revista/tipos').send({ tipos: [...lista, { nome: 'Crónica' }] }).expect(200)).body
    assert.equal(novos.entrevista, 'Grande entrevista')
    assert.equal(novos.cronica, 'Crónica')
    // o site mostra os tipos novos no formulário de envio
    assert.equal((await amb.http().get('/api/revista/info').expect(200)).body.tipos.cronica, 'Crónica')
    // o artigo já tem textos: não se apaga
    const semArtigo = Object.entries(novos).filter(([k]) => k !== 'artigo').map(([chave, nome]) => ({ chave, nome }))
    assert.equal((await editor.put('/api/admin/revista/tipos').send({ tipos: semArtigo })).status, 409)
  })
})
