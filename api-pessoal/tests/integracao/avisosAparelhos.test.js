import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

/*
  Avisos no telemóvel e no computador: cada conta liga-os nos seus aparelhos; de manhã, quem gere o pessoal recebe os
  prazos que chegam (licenças a terminar, passagens à reserva e à reforma), uma vez por dia.
*/
describe('avisos nos aparelhos e os prazos do dia', () => {
  let amb, adm
  const enviados = []
  before(async () => {
    amb = await criarAmbiente({ push: { chavePublica: 'chave-vapid', enviar: async (s, n) => { enviados.push({ s: s.endpoint, ...n }); return 'ok' } } })
    adm = amb.com(await amb.entrar())
  })
  after(() => amb.fechar())

  it('ligar e experimentar neste aparelho', async () => {
    assert.equal((await adm.get('/api/eu/aparelhos/chave').expect(200)).body.chave, 'chave-vapid')
    assert.equal((await adm.post('/api/eu/aparelhos/subscricao').send({ endpoint: 'http://inseguro', keys: { p256dh: 'p', auth: 'a' } })).status, 400)
    assert.equal((await adm.post('/api/eu/aparelhos/subscricao').send({ endpoint: 'https://push.teste/adm', keys: { p256dh: 'p', auth: 'a' }, aparelho: 'Windows · Edge' }).expect(200)).body.aparelhos, 1)
    assert.equal((await adm.post('/api/eu/aparelhos/experimentar').expect(200)).body.enviados, 1)
    assert.equal(enviados.pop().titulo, 'Avisos ligados')
  })

  it('os prazos do dia: uma licença que termina esta semana; só uma vez por dia', async () => {
    const p = (await adm.post('/api/pessoas').send(militar({ nip: 'NIPAV01', nome: 'Capitão Prazo Teste' })).expect(201)).body
    await amb.contentor.bd.licenca.create({ data: { pessoaId: p.id, tipo: 'ferias', inicio: new Date('2026-10-01'), fim: new Date('2026-10-20'), dias: 20 } })
    const av = amb.contentor.servicos.avisosAparelhos
    const r = await av.avisarPrazos()
    assert.equal(r.enviados, 1)
    assert.deepEqual(r.licencas.map((l) => l.nome), ['Capitão Prazo Teste'])
    assert.deepEqual(enviados.map((x) => [x.titulo, x.ligacao]), [['Prazos do pessoal', '/licencas']])
    assert.match(enviados[0].texto, /1 licença\(s\) terminam nos próximos 7 dias \(Capitão Prazo Teste\)/)
    assert.equal((await av.avisarPrazos()).enviados, 0) // já avisado hoje
  })
})
