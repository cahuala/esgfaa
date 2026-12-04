import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  Avisos à equipa nos aparelhos, mesmo com o sistema fechado: cada pessoa liga-os no seu aparelho; os pedidos de
  documentos do portal avisam a Repartição (só os por tratar e recentes).
*/
describe('avisos à equipa nos aparelhos', () => {
  let amb, sec, redator
  const enviados = []
  before(async () => {
    amb = await criarAmbiente({ externos: { push: { chavePublica: 'chave', enviar: async (s, n) => { enviados.push({ s: s.endpoint, ...n }); return s.endpoint.endsWith('velho') ? 'expirada' : 'ok' } } } })
    sec = amb.com((await amb.criarUtilizador('secretaria')).token)
    redator = amb.com((await amb.criarUtilizador('redator')).token)
  })
  after(() => amb.fechar())

  it('ligar, experimentar e desligar; um aparelho que já não aceita sai da lista', async () => {
    assert.equal((await sec.post('/api/admin/avisos/subscricao').send({ endpoint: 'http://inseguro', keys: { p256dh: 'p', auth: 'a' } })).status, 400)
    await sec.post('/api/admin/avisos/subscricao').send({ endpoint: 'https://push.teste/sec', keys: { p256dh: 'p', auth: 'a' } }).expect(200)
    assert.equal((await sec.post('/api/admin/avisos/subscricao').send({ endpoint: 'https://push.teste/velho', keys: { p256dh: 'p', auth: 'a' } }).expect(200)).body.aparelhos, 2)
    assert.equal((await sec.post('/api/admin/avisos/experimentar').expect(200)).body.enviados, 1)
    assert.equal((await sec.get('/api/admin/avisos').expect(200)).body.aparelhos, 1) // o velho saiu
    // cada um só desliga os seus
    await redator.delete('/api/admin/avisos/subscricao').send({ endpoint: 'https://push.teste/sec' }).expect(200)
    assert.equal((await sec.get('/api/admin/avisos').expect(200)).body.aparelhos, 1)
  })

  it('um pedido de documento novo avisa a Repartição; os antigos e os já tratados não', async () => {
    enviados.length = 0
    const est = await amb.contentor.prisma.contaPortal.create({ data: { tipo: 'estudante', numero: 'E-AV-1', nome: 'Estudante Avisado', email: 'avisado@teste.ao', senha: 'x' } })
    const novo = await amb.contentor.prisma.pedido.create({ data: { estudanteId: est.id, tipo: 'Declaração de matrícula' } })
    const antigo = await amb.contentor.prisma.pedido.create({ data: { estudanteId: est.id, tipo: 'Certificado', criadoEm: new Date(Date.now() - 3 * 86400000) } })
    const pronto = await amb.contentor.prisma.pedido.create({ data: { estudanteId: est.id, tipo: 'Certificado', estado: 'pronto' } })
    const av = amb.contentor.servicos.avisosEquipa
    assert.equal(await av.pedidoDocumento(antigo.id), null)
    assert.equal(await av.pedidoDocumento(pronto.id), null)
    assert.equal((await av.pedidoDocumento(novo.id)).aparelhos, 1)
    assert.deepEqual(enviados.map((x) => [x.s, x.titulo, x.texto, x.ligacao]), [['https://push.teste/sec', 'Novo pedido de documento', 'Estudante Avisado: Declaração de matrícula', '/academico/pedidos']])
  })
})
