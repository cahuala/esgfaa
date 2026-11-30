import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const assinar = (data, corpo) => crypto.createHmac('sha256', CHAVE).update(`${data}.${corpo}`).digest('hex')

/*
  Os docentes dos anos anteriores: todos os que vieram do Pessoal estão disponíveis; num ano lectivo fechado pode-se
  registar quem leccionou cada cadeira (fica aprovado, sem o Comandante); o resto desse ano continua fechado.
*/
describe('Docentes nas cadeiras dos anos anteriores (ano fechado)', () => {
  let amb, adm, cadeira, docente
  before(async () => {
    amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    adm = amb.com(await amb.entrar())
    await amb.contentor.repositorios.conteudos.semear([{ colecao: 'cursos', id: 'cscd-hist', dados: { nome: 'Curso Superior de Comando e Direcção', sigla: 'CSCD' }, ordem: 1, estado: 'publicado' }])
    const corpo = JSON.stringify({ pessoas: [{ ref: 'pessoal-951', tipo: 'docente', nome: 'Coronel Professor Antigo', email: 'prof.antigo@esgfaa.gov.ao', ativo: true, dados: { nip: 'HIST01', posto: 'Coronel' } }] })
    const data = String(Math.floor(Date.now() / 1000))
    await amb.http().post('/api/integracao/pessoal/contas').set('Content-Type', 'application/json').set('X-Pessoal-Data', data).set('X-Pessoal-Assinatura', assinar(data, corpo)).send(corpo).expect(200)
    docente = await amb.contentor.prisma.contaPortal.findFirst({ where: { nome: 'Coronel Professor Antigo' } })
    await adm.post('/api/admin/academico/arquivo/importar').send({ simular: false, turmas: [{
      sigla: 'CSCD', edicao: 30, anoLetivo: '2024/2025', nome: '30.º Curso Superior de Comando e Direcção',
      ucs: [{ codigo: 'GP', nome: 'Gestão de Pessoas', bloco: 'Administração' }],
      estudantes: [{ nip: 'HISTE1', nome: 'Estudante Do Ano Antigo', notas: { GP: 15 }, final: 15, mencao: 'Bom' }],
    }] }).expect(200)
    const t = await amb.contentor.prisma.turma.findFirst({ where: { anoLetivo: '2024/2025' } })
    cadeira = await amb.contentor.prisma.unidadeCurricular.findFirst({ where: { turmaId: t.id } })
    await amb.contentor.prisma.anoLetivo.update({ where: { id: '2024/2025' }, data: { fechado: true } })
  })
  after(() => amb.fechar())

  it('o docente do Pessoal entra na cadeira do ano fechado, aprovado, e conta nesse ano', async () => {
    await adm.put(`/api/admin/academico/cadeiras/${cadeira.id}/docentes`).send({ docentes: [{ docenteId: docente.id, papel: 'regente', horas: 30 }] }).expect((r) => assert.equal(r.status, 200, JSON.stringify(r.body)))
    const d = await amb.contentor.prisma.docencia.findFirst({ where: { cadeiraId: cadeira.id, docenteId: docente.id } })
    assert.equal(d?.estado, 'aprovada')
    const doAno = (await adm.get('/api/admin/academico/contas').query({ tipo: 'docente', anoLetivo: '2024/2025' }).expect(200)).body
    assert.ok(doAno.some((x) => x.id === docente.id))
  })

  it('o resto do ano fechado continua fechado (a cadeira não se altera)', async () => {
    await adm.put(`/api/admin/academico/cadeiras/${cadeira.id}`).send({ nome: 'Outro nome' }).expect((r) => assert.ok(r.status === 409 || r.status === 400 || r.status === 404, String(r.status)))
  })
})
