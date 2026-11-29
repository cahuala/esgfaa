import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, relogioFalso } from '../apoio/ambiente.js'

const NOVA = 'Portal2026segura'

/*
  A biblioteca ampla: leitores sem conta no portal (pessoal da Escola, externos, visitantes) com cartão, salas de
  leitura (entrada, lotação, livros lidos lá dentro, saída), sugestões de compra, importação do catálogo,
  inventário e relatório.
*/
describe('biblioteca: leitores, salas de leitura, sugestões, inventário e relatórios', () => {
  let amb, bib, ana, anaId, sala
  const codigos = []

  before(async () => {
    amb = await criarAmbiente({ relogio: relogioFalso('2026-11-02T09:00:00Z') })
    const admin = await amb.entrar()
    await amb.com(admin).post('/api/admin/colecoes/cursos').send({ nome: 'Curso de Estado-Maior' })
    const tudo = amb.com((await amb.criarUtilizador('administrador')).token)
    bib = amb.com((await amb.criarUtilizador('bibliotecario')).token)
    const turma = (await tudo.post('/api/admin/academico/turmas').send({ curso: 'curso-de-estado-maior', anoLetivo: '2026/2027', nome: 'CEM A' })).body
    await amb.registarEMatricular(tudo, turma.id, { nome: 'Estudante ana Teste', email: 'ana@esgfaa.gov.ao' })
    const email = 'ana@esgfaa.gov.ao'
    const r = await amb.http().post('/api/portal/entrar').send({ email, senha: amb.senhaInicial(email) })
    ana = amb.com((await amb.com(r.body.token).put('/api/portal/eu/senha').send({ atual: amb.senhaInicial(email), nova: NOVA })).body.token)
    const eu = (await ana.get('/api/portal/eu')).body
    anaId = eu.conta?.id ?? eu.id
    // o catálogo importado do Excel (a segunda vez não repete)
    const linhas = [
      { titulo: 'Estratégia Militar', autores: 'A. Beaufre', ano: 1963, tipo: 'Livro', exemplares: 2, localizacao: 'Estante A1' },
      { titulo: 'Da Guerra', autores: 'C. von Clausewitz; J. Ferreira', ano: 1832, codigos: 'TOMBO-1; TOMBO-2', idioma: 'Português', cota: '355' },
      { titulo: 'X' },
    ]
    const sim = (await bib.post('/api/admin/biblioteca/importar').send({ linhas, simular: true }).expect(200)).body
    assert.deepEqual([sim.novas, sim.exemplares, sim.erros.length], [2, 4, 1])
    const feito = (await bib.post('/api/admin/biblioteca/importar').send({ linhas, simular: false }).expect(200)).body
    assert.equal(feito.novas, 2)
    assert.equal((await bib.post('/api/admin/biblioteca/importar').send({ linhas, simular: false })).body.existentes, 2)
    const obras = (await bib.get('/api/admin/biblioteca/obras')).body
    for (const o of obras) for (const x of o.exemplares) codigos.push(x.codigo)
    assert.equal(codigos.length, 4)
    assert.ok(codigos.includes('TOMBO-1'))
  })
  after(() => amb.fechar())

  it('leitores da biblioteca: o pessoal da Escola leva livros; o visitante só lê na sala', async () => {
    assert.equal((await bib.post('/api/admin/biblioteca/leitores-biblioteca').send({ tipo: 'externo', nome: 'Leitor Sem Documento' })).status, 400)
    const cap = (await bib.post('/api/admin/biblioteca/leitores-biblioteca').send({ tipo: 'efectivo', nome: 'Capitão Teste Efectivo', nip: '123456', instituicao: 'ESG' }).expect(201)).body
    assert.match(cap.numero, /^L-\d{6}$/)
    assert.equal((await bib.post('/api/admin/biblioteca/leitores-biblioteca').send({ tipo: 'efectivo', nome: 'Outro', nip: '123456' })).status, 409)
    const vis = (await bib.post('/api/admin/biblioteca/leitores-biblioteca').send({ tipo: 'visitante', nome: 'Visitante Com Cartão', documento: '000111LA' }).expect(201)).body
    // a pesquisa ao balcão encontra contas do portal e leitores da biblioteca
    const achados = (await bib.get('/api/admin/biblioteca/leitores?q=Teste')).body
    assert.ok(achados.some((x) => x.externo && x.id === cap.id) && achados.some((x) => !x.externo && x.id === anaId))
    const e = await bib.post('/api/admin/biblioteca/emprestimos').send({ codigo: codigos[0], leitorId: cap.id }).expect(201)
    assert.equal(e.body.leitor.origem, 'biblioteca')
    assert.match((await bib.post('/api/admin/biblioteca/emprestimos').send({ codigo: codigos[1], leitorId: vis.id })).body.erro, /visitante/)
    const ficha = (await bib.get(`/api/admin/biblioteca/leitores/${cap.id}?externo=1`).expect(200)).body
    assert.equal(ficha.emprestimos.length, 1)
    await bib.post('/api/admin/biblioteca/devolucoes').send({ codigo: codigos[0] }).expect(200)
    // importar uma lista (o mesmo NIP não se repete)
    const imp = (await bib.post('/api/admin/biblioteca/leitores-biblioteca/importar').send({ linhas: [{ nome: 'Sargento Importado', nip: '999' }, { nome: 'Repetido', nip: '123456' }], simular: false }).expect(200)).body
    assert.deepEqual([imp.novos, imp.existentes], [1, 1])
  })

  it('salas de leitura: entrada, lotação, livros lidos lá dentro (não se emprestam) e saída', async () => {
    sala = (await bib.post('/api/admin/biblioteca/salas').send({ nome: 'Sala de Leitura 1', lugares: 2 }).expect(201)).body.salas[0]
    const a = (await bib.post('/api/admin/biblioteca/entradas').send({ salaId: sala.id, contaId: anaId, motivo: 'estudo' }).expect(201)).body
    assert.equal((await bib.post('/api/admin/biblioteca/entradas').send({ salaId: sala.id, contaId: anaId })).status, 409) // já está
    await bib.post('/api/admin/biblioteca/entradas').send({ salaId: sala.id, nome: 'Visitante Avulso', documento: '123LA456' }).expect(201)
    assert.match((await bib.post('/api/admin/biblioteca/entradas').send({ salaId: sala.id, nome: 'Mais Um', documento: '999LA' })).body.erro, /cheia/)
    // um livro vai da estante para a sala: enquanto lá está não se empresta
    const v = (await bib.post(`/api/admin/biblioteca/entradas/${a.id}/consultas`).send({ codigo: codigos[1] }).expect(201)).body
    assert.equal(v.consultas.length, 1)
    assert.match((await bib.post('/api/admin/biblioteca/emprestimos').send({ codigo: codigos[1], contaId: anaId })).body.erro, /sala de leitura/)
    const painel = (await bib.get('/api/admin/biblioteca/salas').expect(200)).body
    assert.deepEqual([painel.salas[0].ocupados, painel.salas[0].livres, painel.salas[0].livrosEmConsulta, painel.hoje.visitas], [2, 0, 1, 2])
    // à saída o livro volta à estante e já se empresta
    await bib.post(`/api/admin/biblioteca/entradas/${a.id}/saida`).expect(200)
    await bib.post('/api/admin/biblioteca/emprestimos').send({ codigo: codigos[1], contaId: anaId }).expect(201)
    assert.equal((await bib.get('/api/admin/biblioteca/visitas').expect(200)).body.length, 2)
  })

  it('sugestões de compra: o leitor sugere no portal e recebe a resposta', async () => {
    const s = (await ana.post('/api/portal/biblioteca/sugestoes').send({ titulo: 'A Arte da Guerra', autores: 'Sun Tzu', motivo: 'Para o TII' }).expect(201)).body
    const lista = (await bib.get('/api/admin/biblioteca/sugestoes').expect(200)).body
    assert.equal(lista.sugestoes[0].nome, 'Estudante ana Teste')
    await bib.put(`/api/admin/biblioteca/sugestoes/${s.id}`).send({ estado: 'aceite', resposta: 'Vamos comprar.' }).expect(200)
    assert.equal((await ana.get('/api/portal/biblioteca/sugestoes')).body[0].estado, 'aceite')
    const n = (await ana.get('/api/portal/notificacoes')).body
    assert.ok((n.lista || n).some((x) => x.tipo === 'biblioteca' && /Arte da Guerra/.test(x.titulo)))
  })

  it('inventário: o que se vê na estante, o que está emprestado e o que falta', async () => {
    assert.equal((await bib.post('/api/admin/biblioteca/inventario/verificar').send({ codigo: codigos[0] })).status, 409)
    let inv = (await bib.post('/api/admin/biblioteca/inventario').send({}).expect(200)).body
    assert.equal(inv.total, 4)
    await bib.post('/api/admin/biblioteca/inventario/verificar').send({ codigo: codigos[0] }).expect(200)
    inv = (await bib.get('/api/admin/biblioteca/inventario')).body
    assert.deepEqual([inv.vistos, inv.emprestados, inv.porVer.length], [1, 1, 2])
    inv = (await bib.post('/api/admin/biblioteca/inventario/terminar').send({ marcarPerdidos: true }).expect(200)).body
    assert.equal(inv.aberto, null)
    const obras = (await bib.get('/api/admin/biblioteca/obras')).body
    assert.equal(obras.flatMap((o) => o.exemplares).filter((x) => x.estado === 'perdido').length, 2)
  })

  it('relatório do período: empréstimos, visitas às salas e o acervo', async () => {
    const r = (await bib.get('/api/admin/biblioteca/relatorio?de=2026-11-01&ate=2026-11-30').expect(200)).body
    assert.equal(r.emprestimos.total, 2)
    assert.deepEqual([r.salas.visitas, r.salas.consultas], [2, 1])
    assert.equal(r.acervo.obras, 2)
    assert.equal(r.novos.leitores, 3)
  })
})
