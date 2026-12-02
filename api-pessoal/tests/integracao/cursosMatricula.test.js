import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

/*
  O Pessoal cria o curso do ano (nome, sigla, edição e vagas) e vai pondo os estudantes (os que já têm ficha
  escolhem-se). Chegando às vagas, a turma está cheia: só entra mais alguém aumentando as vagas.
*/
describe('Cursos e matrículas no Pessoal', () => {
  it('cria o curso, inscreve até às vagas, avisa da turma cheia e recusa o seguinte', async () => {
    const amb = await criarAmbiente()
    try {
      const adm = amb.com(await amb.entrar())
      const ps = []
      for (const [i, n] of ['Coronel Um Do Curso', 'Major Dois Do Curso', 'Capitao Tres Do Curso'].entries()) ps.push((await adm.post('/api/pessoas').send(militar({ nome: n, nip: `CURSO00${i}` })).expect(201)).body)
      const c = (await adm.post('/api/cursos-matricula').send({ anoLetivo: '2026/2027', nome: '32.º Curso Superior de Comando e Direcção', sigla: 'cscd', edicao: '32', vagas: 2 }).expect(201)).body
      assert.equal(c.sigla, 'CSCD')
      assert.equal((await adm.post(`/api/cursos-matricula/${c.id}/estudantes`).send({ pessoaId: ps[0].id }).expect(200)).body.inscritos, 1)
      const r2 = (await adm.post(`/api/cursos-matricula/${c.id}/estudantes`).send({ pessoaId: ps[1].id }).expect(200)).body
      assert.equal(r2.cheio, true)
      assert.match(r2.aviso, /cheia/)
      const r3 = await adm.post(`/api/cursos-matricula/${c.id}/estudantes`).send({ pessoaId: ps[2].id })
      assert.equal(r3.status, 409)
      assert.match(r3.body.erro, /cheia/)
      // nem pela ficha (anos académicos) se passa das vagas
      assert.equal((await adm.post(`/api/pessoas/${ps[2].id}/anos-academicos`).send({ anoLetivo: '2026/2027', papel: 'estudante', curso: c.nome })).status, 409)
      // não se baixam as vagas abaixo dos inscritos; aumentando, entra
      assert.equal((await adm.put(`/api/cursos-matricula/${c.id}`).send({ vagas: 1 })).status, 400)
      await adm.put(`/api/cursos-matricula/${c.id}`).send({ vagas: 3 }).expect(200)
      const r4 = (await adm.post(`/api/cursos-matricula/${c.id}/estudantes`).send({ pessoaId: ps[2].id }).expect(200)).body
      assert.equal(r4.estudantes.length, 3)
      // o militar funcionário que vai fazer o curso passa a ser também estudante (e vai para a Gestão Escolar)
      const p = await amb.contentor.bd.pessoa.findUnique({ where: { id: ps[0].id } })
      assert.ok(p.outrosVinculos.includes('estudante'))
      assert.equal((await amb.contentor.bd.sincronizacao.findUnique({ where: { pessoaId: ps[0].id } }))?.estado, 'pendente')
      const l = (await adm.get('/api/cursos-matricula?anoLetivo=2026/2027').expect(200)).body
      assert.deepEqual([l[0].inscritos, l[0].vagas, l[0].cheio], [3, 3, true])
      await adm.delete(`/api/cursos-matricula/${c.id}/estudantes/${ps[2].id}`).expect(200)
      // o curso registado no ano errado muda de ano lectivo, e os estudantes acompanham
      const m = (await adm.put(`/api/cursos-matricula/${c.id}`).send({ anoLetivo: '2025/2026' }).expect(200)).body
      assert.deepEqual([m.anoLetivo, m.inscritos], ['2025/2026', 2])
      assert.equal((await adm.get('/api/cursos-matricula?anoLetivo=2026/2027').expect(200)).body.length, 0)
    } finally { await amb.fechar() }
  })
})
