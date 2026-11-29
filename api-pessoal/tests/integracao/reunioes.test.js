import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

// as reuniões do Comandante com os chefes das repartições: convocatória, presenças, documentos para apreciação, acta
describe('reuniões do Comandante', () => {
  it('marca, o convocado responde e junta um documento, a acta fecha; quem não foi convocado não vê', async () => {
    const amb = await criarAmbiente()
    try {
      const adm = amb.com(await amb.entrar())
      // o Comandante dos testes primeiro (é ele quem defere as contas novas)
      await amb.deferirTudo()
      const conta = async (nome, email, papel) => {
        const r = await amb.criarConta(adm, { nome, email, papel, senha: 'Inicial2026x' })
        await amb.deferirTudo()
        const t = await amb.entrar(email, 'Inicial2026x')
        return { id: r.body.id, c: amb.com((await amb.com(t).post('/api/mudar-senha').send({ atual: 'Inicial2026x', nova: 'Segura2026xyz' }).expect(200)).body.token) }
      }
      const cmd = await conta('Comandante Reunião', 'cmd.reuniao@pessoal.ao', 'comandante')
      const chefe = await conta('Chefe Repartição', 'chefe.reuniao@pessoal.ao', 'operador')
      const outro = await conta('Outra Conta', 'outra.reuniao@pessoal.ao', 'operador')
      // só quem convoca marca
      const amanha = new Date(Date.now() + 86_400_000).toISOString()
      assert.equal((await chefe.c.post('/api/reunioes').send({ titulo: 'Reunião X', data: amanha, convocados: [outro.id] })).status, 403)
      const r = (await cmd.c.post('/api/reunioes').send({ titulo: 'Reunião de coordenação', data: amanha, local: 'Sala do Comando', ordemTrabalhos: '1. Plano do ano', convocados: [chefe.id] }).expect(201)).body
      assert.equal(r.convocados[0].resposta, 'pendente')
      assert.equal((await chefe.c.get('/api/avisos').expect(200)).body.reunioes, 1)
      // o outro não foi convocado
      assert.equal((await outro.c.get(`/api/reunioes/${r.id}`)).status, 403)
      assert.deepEqual((await outro.c.get('/api/reunioes').expect(200)).body.reunioes, [])
      // ausente sem motivo: não; presente: sim
      assert.equal((await chefe.c.post(`/api/reunioes/${r.id}/responder`).send({ resposta: 'ausente' })).status, 400)
      await chefe.c.post(`/api/reunioes/${r.id}/responder`).send({ resposta: 'presente' }).expect(200)
      assert.equal((await chefe.c.get('/api/avisos').expect(200)).body.reunioes, 0)
      // um documento para apreciação (PDF)
      const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
      const comDoc = (await chefe.c.post(`/api/reunioes/${r.id}/documentos`).field('assunto', 'Proposta de plano').attach('documentos', pdf, 'plano.pdf').expect(200)).body
      assert.equal(comDoc.documentos[0].nome, 'plano.pdf')
      await cmd.c.get(`/api/reunioes/documentos/${comDoc.documentos[0].id}`).expect(200)
      assert.equal((await outro.c.get(`/api/reunioes/documentos/${comDoc.documentos[0].id}`)).status, 403)
      // a acta e a apreciação do documento
      const fim = (await cmd.c.post(`/api/reunioes/${r.id}/concluir`).send({ acta: 'Aprovado o plano.', apreciacoes: { [comDoc.documentos[0].id]: 'Aprovado' } }).expect(200)).body
      assert.deepEqual([fim.estado, fim.documentos[0].apreciacao], ['realizada', 'Aprovado'])
      // o lembrete: uma reunião daqui a meia hora aparece nos avisos de quem foi convocado
      assert.equal((await chefe.c.get('/api/avisos').expect(200)).body.proximaReuniao, null)
      const breve = (await cmd.c.post('/api/reunioes').send({ titulo: 'Ponto de situação', data: '2026-10-17T10:30:00Z', convocados: [chefe.id] }).expect(201)).body
      assert.equal((await chefe.c.get('/api/avisos').expect(200)).body.proximaReuniao.id, breve.id)
      assert.equal((await outro.c.get('/api/avisos').expect(200)).body.proximaReuniao, null)
      // quem disse que faltava já não recebe o lembrete
      await chefe.c.post(`/api/reunioes/${breve.id}/responder`).send({ resposta: 'ausente', observacao: 'Em missão' }).expect(200)
      assert.equal((await chefe.c.get('/api/avisos').expect(200)).body.proximaReuniao, null)
    } finally { await amb.fechar() }
  })
})
