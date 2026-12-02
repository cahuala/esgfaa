import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'
import { gerarNumero, siglaDoNome, edicaoDoNome, validarFormato } from '../../src/dominio/academico/matriculas/numero.js'

/*
  O número de matrícula: dado ao matricular, pelo formato da Escola (padrão {SIGLA}{EDICAO}/{ANO}-{SEQ}); a sigla
  e a edição tiram-se do nome da turma quando o curso não as tem; renumera-se a turma pela ordem hierárquica.
*/
describe('Número de matrícula', () => {
  it('as peças do formato', () => {
    assert.equal(siglaDoNome('32.º Curso Superior de Comando e Direcção'), 'CSCD')
    assert.equal(edicaoDoNome('32.º Curso Superior de Comando e Direcção'), '32')
    assert.equal(gerarNumero('{SIGLA}{EDICAO}/{ANO}-{SEQ}', { anoLetivo: '2026/2027', sigla: 'cscd', edicao: '32', seq: 7 }), 'CSCD32/2026-007')
    assert.equal(gerarNumero('{ANOS}/{SEQ4}', { anoLetivo: '2026/2027', seq: 12 }), '2026-2027/0012')
    assert.ok(validarFormato('{SIGLA}/{ANO}'))
    assert.equal(validarFormato('{SIGLA}-{SEQ}'), null)
  })

  describe('na turma', () => {
    let amb, ensino, turma
    before(async () => {
      amb = await criarAmbiente()
      const admin = amb.com(await amb.entrar())
      await admin.post('/api/admin/colecoes/cursos').send({ nome: 'Curso Superior de Comando e Direcção' })
      ensino = amb.com((await amb.criarUtilizador('ensino')).token)
      turma = (await admin.post('/api/admin/academico/turmas').send({ curso: 'curso-superior-de-comando-e-direccao', anoLetivo: '2026/2027', nome: '32.º Curso Superior de Comando e Direcção' })).body
    })
    after(() => amb.fechar())

    it('ao matricular, cada um recebe o número seguinte; o formato muda-se e a turma renumera-se', async () => {
      await amb.registarEMatricular(ensino, turma.id, { nome: 'Estudante Um Numero', email: 'um.numero@esgfaa.gov.ao' })
      await amb.registarEMatricular(ensino, turma.id, { nome: 'Estudante Dois Numero', email: 'dois.numero@esgfaa.gov.ao' })
      let t = (await ensino.get(`/api/admin/academico/turmas/${turma.id}`).expect(200)).body
      assert.deepEqual(t.matriculas.map((m) => m.numero).sort(), ['CSCD32/2026-001', 'CSCD32/2026-002'])
      assert.equal((await ensino.put('/api/admin/academico/formato-matricula').send({ formato: '{SIGLA}' })).status, 400)
      await ensino.put('/api/admin/academico/formato-matricula').send({ formato: '{ANO}/{SIGLA}/{SEQ4}' }).expect(200)
      await ensino.post(`/api/admin/academico/turmas/${turma.id}/numerar-matriculas`).expect(200)
      t = (await ensino.get(`/api/admin/academico/turmas/${turma.id}`).expect(200)).body
      assert.deepEqual(t.matriculas.map((m) => m.numero), ['2026/CSCD/0001', '2026/CSCD/0002'])
      // corrigir à mão; não se repete um número da turma
      await ensino.put(`/api/admin/academico/matriculas/${t.matriculas[0].id}/numero`).send({ numero: '2026/CSCD/0100' }).expect(200)
      assert.equal((await ensino.put(`/api/admin/academico/matriculas/${t.matriculas[1].id}/numero`).send({ numero: '2026/CSCD/0100' })).status, 409)
    })
  })
})
