import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, relogioFalso } from '../apoio/ambiente.js'
import { estadoHorario, validarHorario } from '../../src/dominio/biblioteca/horario.js'

const NOVA = 'Portal2026segura'

/*
  A biblioteca ampla: leitores sem conta no portal (pessoal da Escola, externos, visitantes) com cartão, salas de
  leitura (entrada, lotação, livros lidos lá dentro, saída), sugestões de compra, importação do catálogo,
  inventário e relatório.
*/
describe('biblioteca: o horário', () => {
  const h = validarHorario({ semana: { 1: [{ abre: '14:00', fecha: '18:00' }, { abre: '08:00', fecha: '12:00' }], 6: [{ abre: '09:00', fecha: '13:00' }] }, encerramentos: [{ de: '2026-11-11', motivo: 'Dia da Independência' }] })
  it('valida e ordena os períodos; recusa horas trocadas ou sobrepostas', () => {
    assert.deepEqual(h.semana[1].map((p) => p.abre), ['08:00', '14:00'])
    assert.throws(() => validarHorario({ semana: { 2: [{ abre: '10:00', fecha: '09:00' }] } }), /depois da de abertura/)
    assert.throws(() => validarHorario({ semana: { 2: [{ abre: '08:00', fecha: '12:00' }, { abre: '11:00', fecha: '13:00' }] } }), /sobrepõem/)
    assert.throws(() => validarHorario({ semana: { 2: [{ abre: '8h', fecha: '12:00' }] } }), /HH:MM/)
  })
  it('aberta agora, fecha às…, próxima abertura e encerramentos (hora de Luanda)', () => {
    // segunda 2026-11-02 10:30 em Luanda = 09:30 UTC
    assert.deepEqual(estadoHorario(h, '2026-11-02T09:30:00Z'), { aberto: true, fechaAs: '12:00', proxima: null, encerramento: null })
    const almoco = estadoHorario(h, '2026-11-02T11:30:00Z')
    assert.deepEqual([almoco.aberto, almoco.proxima.abre, almoco.proxima.hoje], [false, '14:00', true])
    const fimDeSemana = estadoHorario(h, '2026-11-08T10:00:00Z') // domingo
    assert.deepEqual([fimDeSemana.aberto, fimDeSemana.proxima.dia, fimDeSemana.proxima.amanha], [false, 'Segunda-feira', true])
    const feriado = estadoHorario(h, '2026-11-11T09:00:00Z') // quarta, mas encerrada (sem horário a quarta, segue para sábado)
    assert.deepEqual([feriado.aberto, feriado.encerramento.motivo], [false, 'Dia da Independência'])
  })
})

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

  it('a planta e o horário: onde está cada livro, e no portal o horário e os lugares livres', async () => {
    const est = (await bib.post('/api/admin/biblioteca/estantes').send({ codigo: 'a', nome: 'Estratégia', local: 'Sala de Leitura 1', prateleiras: 6 }).expect(201)).body
    assert.equal(est[0].codigo, 'A')
    assert.equal((await bib.post('/api/admin/biblioteca/estantes').send({ codigo: 'A' })).status, 409)
    const obras = (await bib.get('/api/admin/biblioteca/obras')).body
    const x = obras.flatMap((o) => o.exemplares).find((e) => e.codigo === codigos[2])
    await bib.put(`/api/admin/biblioteca/exemplares/${x.id}`).send({ estanteId: est[0].id, prateleira: '3' }).expect(200)
    assert.equal((await bib.delete(`/api/admin/biblioteca/estantes/${est[0].id}`)).status, 409) // tem livros
    // o portal (as obras autorizadas pelo Comandante) diz onde está
    const comandante = amb.com((await amb.criarUtilizador('comandante')).token)
    const obra = obras.find((o) => o.exemplares.some((e) => e.id === x.id))
    await bib.post(`/api/admin/biblioteca/obras/${obra.id}/portal`).expect(200)
    await comandante.post(`/api/admin/publicacoes/biblioteca_obras/${obra.id}/decisao`).send({ decisao: 'aprovar' }).expect(200)
    const ficha = (await ana.get(`/api/portal/biblioteca/obras/${obra.id}`).expect(200)).body
    assert.ok(ficha.localizacoes.includes('Sala de Leitura 1 · Estante A (Estratégia) · Prateleira 3'))
    // o horário, configurado pelo bibliotecário, e os lugares livres (sem nomes) no portal
    assert.equal((await bib.put('/api/admin/biblioteca/horario').send({ semana: { 1: [{ abre: '18:00', fecha: '08:00' }] } })).status, 400)
    await bib.put('/api/admin/biblioteca/horario').send({ semana: { 1: [{ abre: '08:00', fecha: '17:00' }] }, encerramentos: [], nota: 'Aberta à segunda' }).expect(200)
    const espaco = (await ana.get('/api/portal/biblioteca/espaco').expect(200)).body
    assert.equal(espaco.horario.nota, 'Aberta à segunda')
    assert.equal(espaco.estado.aberto, true) // segunda 2026-11-02, 10:00 em Luanda
    assert.deepEqual(espaco.salas.map((s2) => [s2.nome, s2.lugares, s2.ocupados]), [['Sala de Leitura 1', 2, 1]])
    assert.ok(!JSON.stringify(espaco).includes('Visitante Avulso'))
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
    // até hoje (os leitores novos são criados no dia em que o teste corre)
    const ate = [new Date().toISOString().slice(0, 10), '2026-11-30'].sort().at(-1)
    const r = (await bib.get(`/api/admin/biblioteca/relatorio?de=2026-11-01&ate=${ate}`).expect(200)).body
    assert.equal(r.emprestimos.total, 2)
    assert.deepEqual([r.salas.visitas, r.salas.consultas], [2, 1])
    assert.equal(r.acervo.obras, 2)
    assert.equal(r.novos.leitores, 3)
  })
})

describe('biblioteca: visitas marcadas no site (sem conta)', () => {
  let amb, bib, sala, comandante, obra
  before(async () => {
    amb = await criarAmbiente({ relogio: relogioFalso('2026-11-02T09:00:00Z') }) // segunda, 10:00 em Luanda
    bib = amb.com((await amb.criarUtilizador('bibliotecario')).token)
    sala = (await bib.post('/api/admin/biblioteca/salas').send({ nome: 'Sala 1', lugares: 4 }).expect(201)).body.salas[0]
    // um livro do catálogo, no site (autorizado pelo Comandante)
    comandante = amb.com((await amb.criarUtilizador('comandante')).token)
    obra = (await bib.post('/api/admin/biblioteca/obras').send({ titulo: 'Da Guerra', autores: ['Clausewitz'] }).expect(201)).body
    await bib.post(`/api/admin/biblioteca/obras/${obra.id}/exemplares`).send({ quantidade: 2 }).expect(201)
    await bib.post(`/api/admin/biblioteca/obras/${obra.id}/portal`).expect(200)
    await comandante.post(`/api/admin/publicacoes/biblioteca_obras/${obra.id}/decisao`).send({ decisao: 'aprovar' }).expect(200)
  })
  after(() => amb.fechar())
  const pedido = (x = {}) => amb.http().post('/api/publico/biblioteca/agendamentos').send({ nome: 'Visitante Externo', documento: '001122LA033', contacto: '923000000', data: '2026-11-02', hora: '11:00', pessoas: 3, motivo: 'Pesquisa sobre estratégia', livros: [{ obraId: obra.id }, { titulo: 'Livro que não temos' }], ...x })

  it('o catálogo público: só as obras autorizadas, por área da CDU, com filtros e sem quem as tem', async () => {
    await bib.post('/api/admin/biblioteca/obras').send({ titulo: 'Só na biblioteca', cota: '355.4' }).expect(201) // não autorizada
    await bib.put(`/api/admin/biblioteca/obras/${obra.id}`).field('cota', '355.02 CLA').expect(200)
    const c = (await amb.http().get('/api/publico/biblioteca/catalogo').expect(200)).body
    assert.deepEqual(c.obras.map((o) => [o.titulo, o.classe, o.disponiveis]), [['Da Guerra', 'militar', 2]])
    assert.equal(c.filtros.classe.militar, 1)
    assert.equal((await amb.http().get('/api/publico/biblioteca/catalogo?classe=8')).body.total, 0)
    const ficha = (await amb.http().get(`/api/publico/biblioteca/catalogo/${obra.id}`).expect(200)).body
    assert.ok(!JSON.stringify(ficha).includes('leitor'))
    const outra = (await bib.get('/api/admin/biblioteca/obras?q=biblioteca')).body.find((o) => o.titulo === 'Só na biblioteca')
    assert.equal((await amb.http().get(`/api/publico/biblioteca/catalogo/${outra.id}`)).status, 404)
    const mes = (await amb.http().get('/api/publico/biblioteca/mes?mes=2026-11').expect(200)).body
    assert.equal(mes.dias.length, 30)
    assert.equal(mes.dias.find((d) => d.data === '2026-11-08').fechado, true) // domingo
  })

  it('os e-mails que recebem os pedidos novos: a biblioteca escolhe (até 5, válidos)', async () => {
    assert.deepEqual((await bib.get('/api/admin/biblioteca/agendamentos/avisos').expect(200)).body.emails, [])
    assert.match((await bib.put('/api/admin/biblioteca/agendamentos/avisos').send({ emails: ['nao-e-email'] })).body.erro, /E-mail inválido/)
    assert.deepEqual((await bib.put('/api/admin/biblioteca/agendamentos/avisos').send({ emails: ['Biblioteca@ESG.ao', 'biblioteca@esg.ao'] }).expect(200)).body.emails, ['biblioteca@esg.ao'])
    assert.equal((await bib.get('/api/admin/avisos').expect(200)).body.aparelhos, 0)
  })

  it('o visitante vê as horas livres, pede, consulta e cancela pelo código; a biblioteca confirma e regista a chegada', async () => {
    const hoje = (await amb.http().get('/api/publico/biblioteca/disponibilidade?data=2026-11-02').expect(200)).body
    assert.equal(hoje.horas[0].hora, '11:00') // as horas já passadas (e a próxima meia hora) não aparecem
    assert.equal(hoje.lotacao, 4)
    assert.equal((await amb.http().get('/api/publico/biblioteca/disponibilidade?data=2026-11-08').expect(200)).body.fechado, true) // domingo
    assert.equal((await pedido({ hora: '10:30' })).status, 400)
    assert.equal((await pedido({ data: '2027-03-01' })).status, 400) // mais de 60 dias
    const a = (await pedido().expect(201)).body
    assert.match(a.codigo, /^[A-Z0-9]{8}$/)
    assert.equal(a.estado, 'pendente')
    assert.match((await pedido({ documento: 'OUTRO123', pessoas: 2 })).body.erro, /só há 1 lugar/)
    assert.match((await pedido({ hora: '12:00' })).body.erro, /Já tem uma visita/)
    // o robô que preenche o campo escondido não cria nada
    await pedido({ website: 'http://spam', documento: 'ROBO12345' }).expect(201)
    // o bibliotecário vê os livros pedidos e o que a biblioteca tem; não deixa entrar antes do deferimento
    const l = (await bib.get('/api/admin/biblioteca/agendamentos?de=2026-11-02&ate=2026-11-02').expect(200)).body
    assert.equal(l.agendamentos.length, 1)
    assert.equal(l.porVerificar, 1)
    assert.deepEqual(l.agendamentos[0].verificacao.map((v) => [v.titulo, v.disponiveis]), [['Da Guerra', 2], ['Livro que não temos', 0]])
    assert.equal((await bib.post(`/api/admin/biblioteca/agendamentos/${l.agendamentos[0].id}/chegou`).send({ salaId: sala.id })).status, 409)
    // encaminha ao Comandante (o bibliotecário não defere); o Comandante defere em «Por aprovar»
    await bib.post(`/api/admin/biblioteca/agendamentos/${l.agendamentos[0].id}/encaminhar`).send({ parecer: 'Temos o Clausewitz.' }).expect(200)
    assert.equal((await amb.http().get(`/api/publico/biblioteca/agendamentos/${a.codigo}`)).body.estado, 'encaminhado')
    assert.equal((await bib.post(`/api/admin/publicacoes/visitas_biblioteca/${l.agendamentos[0].id}/decisao`).send({ decisao: 'aprovar' })).status, 403)
    const pedidos = (await comandante.get('/api/admin/publicacoes').expect(200)).body.filter((x) => x.colecao === 'visitas_biblioteca')
    assert.equal(pedidos.length, 1)
    assert.match(pedidos[0].resumo, /Da Guerra: temos/)
    assert.match(pedidos[0].resumo, /Parecer da biblioteca: Temos o Clausewitz/)
    await comandante.post(`/api/admin/publicacoes/visitas_biblioteca/${l.agendamentos[0].id}/decisao`).send({ decisao: 'aprovar', motivo: 'Esperamos por si.' }).expect(200)
    const visto = (await amb.http().get(`/api/publico/biblioteca/agendamentos/${a.codigo}`).expect(200)).body
    assert.deepEqual([visto.estado, visto.resposta], ['confirmado', 'Esperamos por si.'])
    assert.deepEqual(visto.livros, ['Da Guerra', 'Livro que não temos'])
    assert.equal((await amb.http().get('/api/publico/biblioteca/agendamentos/ZZZZZZZZ')).status, 404)
    // chegou: entra na sala de leitura
    const v = (await bib.post(`/api/admin/biblioteca/agendamentos/${l.agendamentos[0].id}/chegou`).send({ salaId: sala.id }).expect(201)).body
    assert.deepEqual([v.nome, v.tipo], ['Visitante Externo', 'visitante'])
    assert.equal((await amb.http().post(`/api/publico/biblioteca/agendamentos/${a.codigo}/cancelar`)).status, 409) // já realizada
    // outro pedido, cancelado pelo próprio: deixa de contar e a biblioteca já não o decide
    const b = (await pedido({ documento: 'B2B2B2B2', hora: '14:00', pessoas: 1 }).expect(201)).body
    assert.equal((await amb.http().post(`/api/publico/biblioteca/agendamentos/${b.codigo}/cancelar`).expect(200)).body.estado, 'cancelado')
    const id = (await bib.get('/api/admin/biblioteca/agendamentos?de=2026-11-02&ate=2026-11-02')).body.agendamentos.find((x) => x.codigo === b.codigo).id
    assert.equal((await bib.post(`/api/admin/biblioteca/agendamentos/${id}/encaminhar`).send({})).status, 409)
  })
  it('o estudante envia a credencial; vai com o pedido ao Comandante; com o BI, a última visita (telefone escondido)', async () => {
    const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
    const campos = { tipo: 'estudante', nome: 'Estudante Visitante', documento: '009988LA041', contacto: '923111222', instituicao: 'Academia Militar', data: '2026-11-02', hora: '12:00', pessoas: '1', motivo: 'Trabalho de fim de curso' }
    // sem credencial, o estudante não marca
    assert.equal((await amb.http().post('/api/publico/biblioteca/agendamentos').send(campos)).status, 400)
    let req = amb.http().post('/api/publico/biblioteca/agendamentos')
    for (const [k, v] of Object.entries(campos)) req = req.field(k, v)
    req = req.field('livros', JSON.stringify([{ titulo: 'Da Guerra' }])).attach('ficheiro', PDF, { filename: 'credencial.pdf', contentType: 'application/pdf' })
    const r = await req
    assert.equal(r.status, 201, JSON.stringify(r.body))
    const l = (await bib.get('/api/admin/biblioteca/agendamentos?de=2026-11-02&ate=2026-11-02').expect(200)).body
    const a = l.agendamentos.find((x) => x.codigo === r.body.codigo)
    assert.equal(a.tipo, 'estudante')
    assert.equal(a.temCredencial, true)
    const f = await bib.get(`/api/admin/biblioteca/agendamentos/${a.id}/credencial`).expect(200)
    assert.equal(f.headers['content-type'], 'application/pdf')
    await bib.post(`/api/admin/biblioteca/agendamentos/${a.id}/encaminhar`).send({ parecer: 'Credencial válida.' }).expect(200)
    const item = (await comandante.get('/api/admin/publicacoes').expect(200)).body.find((x) => x.colecao === 'visitas_biblioteca' && x.id === String(a.id))
    assert.equal(item.anexos.length, 1)
    await comandante.get(item.anexos[0].caminho.replace(/^/, '/api/admin')).expect(200)
    // com o BI: o nome e a instituição da última visita; o telefone escondido
    const v = (await amb.http().get('/api/publico/biblioteca/visitante?documento=009988la041').expect(200)).body
    assert.deepEqual([v.encontrado, v.nome, v.instituicao, v.tipo], [true, 'Estudante Visitante', 'Academia Militar', 'estudante'])
    assert.equal(v.contacto.includes('111'), false)
    assert.equal((await amb.http().get('/api/publico/biblioteca/visitante?documento=000000XX000').expect(200)).body.encontrado, false)
  })
})
