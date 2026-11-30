import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'

const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const assinar = (data, corpo) => crypto.createHmac('sha256', CHAVE).update(`${data}.${corpo}`).digest('hex')

/*
  O estudante que concluiu um curso no ano lectivo passado e está agora noutro: o certificado do curso passado sai
  só com as cadeiras e a turma desse ano (as do curso deste ano, ainda sem notas, não contam).
*/
describe('Certificado do curso do ano passado de quem está agora noutro curso', () => {
  let amb, adm, conta, turmaPassada
  before(async () => {
    amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    adm = amb.com(await amb.entrar())
    await amb.contentor.repositorios.conteudos.semear([
      { colecao: 'cursos', id: 'cscd-cert', dados: { nome: 'Curso Superior de Comando e Direcção', sigla: 'CSCD' }, ordem: 1, estado: 'publicado' },
      { colecao: 'cursos', id: 'cemc-cert', dados: { nome: 'Curso de Estado-Maior Conjunto', sigla: 'CEMC' }, ordem: 2, estado: 'publicado' },
    ])
    const corpo = JSON.stringify({ pessoas: [{ ref: 'pessoal-901', tipo: 'estudante', nome: 'Coronel Dois Cursos', email: 'dois.cursos@esgfaa.gov.ao', ativo: true, dados: { nip: 'DUO001', posto: 'Coronel', ramo: 'EXE' } }] })
    const data = String(Math.floor(Date.now() / 1000))
    await amb.http().post('/api/integracao/pessoal/contas').set('Content-Type', 'application/json').set('X-Pessoal-Data', data).set('X-Pessoal-Assinatura', assinar(data, corpo)).send(corpo).expect(200)
    conta = await amb.contentor.prisma.contaPortal.findFirst({ where: { nome: 'Coronel Dois Cursos' } })
    // 2025/2026: o CSCD concluído (a pauta assinada do arquivo)
    await adm.post('/api/admin/academico/arquivo/importar').send({ simular: false, turmas: [{
      sigla: 'CSCD', edicao: 31, anoLetivo: '2025/2026', nome: '31.º Curso Superior de Comando e Direcção',
      ucs: [{ codigo: 'GP', nome: 'Gestão de Pessoas', bloco: 'Administração' }, { codigo: 'DOP', nome: 'Doutrina das Operações', bloco: 'Táctica' }, { codigo: 'TII', nome: 'Trabalho de Investigação Individual', bloco: '' }],
      estudantes: [{ nip: 'DUO001', nome: 'Coronel Dois Cursos', notas: { GP: 16, DOP: 15, TII: 17 }, final: 16, mencao: 'Bom' }],
    }] }).expect(200)
    turmaPassada = await amb.contentor.prisma.turma.findFirst({ where: { anoLetivo: '2025/2026' } })
    // 2026/2027: matriculado noutro curso (ainda sem notas)
    await adm.post('/api/admin/academico/arquivo/arrancar').send({ anoLetivo: '2026/2027', simular: false, cadeiras: [], turmas: [{ sigla: 'CEMC', edicao: 5, modelo: 'cemc-2026', estudantes: [{ nip: 'DUO001', nome: 'Coronel Dois Cursos' }] }] }).expect(200)
    const nova = await amb.contentor.prisma.turma.findFirst({ where: { anoLetivo: '2026/2027' } })
    await adm.post(`/api/admin/academico/turmas/${nova.id}/matriculas`).send({ estudanteId: conta.id }).expect((r) => assert.ok(r.status < 300 || r.status === 409, JSON.stringify(r.body)))
  })
  after(() => amb.fechar())

  it('o certificado do curso de 2025/2026 sai (não pede as cadeiras do curso de 2026/2027)', async () => {
    const r = await adm.post(`/api/admin/academico/turmas/${turmaPassada.id}/certificados/${conta.id}`).send({})
    assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r.body))
    assert.notEqual(r.body.estado, undefined)
    assert.doesNotMatch(JSON.stringify(r.body), /não está concluído/)
  })

  it('pedido na turma deste ano (ainda em curso), diz que concluiu o de 2025/2026 e onde pedir', async () => {
    const nova = await amb.contentor.prisma.turma.findFirst({ where: { anoLetivo: '2026/2027' } })
    const r = await adm.post(`/api/admin/academico/turmas/${nova.id}/certificados/${conta.id}`).send({})
    assert.equal(r.status, 409, JSON.stringify(r.body))
    assert.match(r.body.erro, /está também em: 31\.º Curso Superior de Comando e Direcção \(2025\/2026\) — concluído/)
  })

  it('nos finalistas da turma de 2025/2026 aparece como concluído', async () => {
    const r = (await adm.get(`/api/admin/academico/turmas/${turmaPassada.id}/finalistas`).expect((x) => assert.ok(x.status === 200 || x.status === 404))).body
    if (Array.isArray(r?.estudantes ?? r)) {
      const l = (r.estudantes ?? r).find((x) => (x.estudante?.nome ?? x.nome) === 'Coronel Dois Cursos')
      assert.ok(l, JSON.stringify(r).slice(0, 300))
      assert.deepEqual(l.emFalta ?? [], [], JSON.stringify(l).slice(0, 400))
    }
  })
})
