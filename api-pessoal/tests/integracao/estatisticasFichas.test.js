import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

/*
  Estatísticas das alterações das fichas: fichas criadas e alteradas, por mês, por utilizador, os dados que mais
  mudam, por tipo de ficha e as fichas mais alteradas.
*/
describe('Estatísticas das alterações das fichas', () => {
  let amb, adm, a, b
  before(async () => {
    amb = await criarAmbiente()
    adm = amb.com(await amb.entrar())
    a = (await adm.post('/api/pessoas').send(militar({ nome: 'Capitão Muito Alterado', nip: 'NIPEST1' })).expect(201)).body
    b = (await adm.post('/api/pessoas').send(militar({ nome: 'Major Agregado Estat', nip: 'NIPEST2', posto: 'major', vinculo: 'agregado' })).expect(201)).body
    await adm.put(`/api/pessoas/${a.id}`).send({ telefone: '923000001' }).expect(200)
    await adm.put(`/api/pessoas/${a.id}`).send({ telefone: '923000002', habilitacao: 'licenciatura' }).expect(200)
    await adm.put(`/api/pessoas/${b.id}`).send({ telefone: '923000003' }).expect(200)
  })
  after(() => amb.fechar())

  it('conta as fichas criadas e alteradas, os campos, os tipos e quem alterou', async () => {
    const r = (await adm.get('/api/auditoria/estatisticas-fichas').expect(200)).body
    assert.ok(r.totais.criadas >= 2)
    assert.ok(r.totais.fichasAlteradas >= 2)
    assert.equal(r.porCampo.find((x) => x.chave === 'telefone')?.rotulo, 'Telefone')
    assert.ok(r.porCampo.find((x) => x.chave === 'telefone').valor >= 3)
    assert.equal(r.maisAlteradas[0].id, a.id)
    assert.ok(r.porTipo.some((x) => x.chave === 'Militares agregados'), JSON.stringify([r.porTipo, r.maisAlteradas]))
    assert.ok(r.porUtilizador[0].alteradas >= 3)
    assert.equal(r.porMes.length, 12)
    assert.ok(r.porMes.at(-1).alteradas >= 3)
  })

  it('as fotografias contam-se pelas fichas que as têm mesmo (com o ficheiro), não pelas mudanças', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const pasta = amb.contentor.config.pastaFotos
    fs.mkdirSync(pasta, { recursive: true })
    fs.writeFileSync(path.join(pasta, 'existe-est.jpg'), 'x')
    const bd = amb.contentor.bd
    await bd.pessoa.update({ where: { id: a.id }, data: { fotoId: 'existe-est.jpg' } })
    await bd.pessoa.update({ where: { id: b.id }, data: { fotoId: 'nao-existe-est.jpg' } })
    for (let i = 0; i < 5; i++) await bd.auditoria.create({ data: { utilizador: 'carregamento das relações nominais', acao: 'mudar_foto', alvo: `x (#${a.id})` } })
    const r = (await adm.get('/api/auditoria/estatisticas-fichas').expect(200)).body
    assert.equal(r.fotografias.comFotografia, 1)
    assert.equal(r.fotografias.semFicheiro, 1)
    assert.equal(r.totais.fotografiasDaCarga, 5)
    assert.equal(r.totais.fotografiasMudadas, 0)
    assert.equal(r.fotografias.grupos.find((g) => g.grupo === 'Militares agregados').semFicheiro, 1)
    // por posto (do mais alto): o major agregado antes do capitão; o capitão tem a fotografia, o major não (sem ficheiro)
    const postos = r.fotografias.militaresPorPosto
    assert.ok(postos.findIndex((x) => x.posto === 'major') < postos.findIndex((x) => x.posto === 'capitao'))
    assert.equal(postos.find((x) => x.posto === 'major').semFotografia, 1)
    assert.ok(r.fotografias.militaresSemFotografia.some((x) => x.id === b.id && x.semFicheiro))
    assert.ok(!r.fotografias.militaresSemFotografia.some((x) => x.id === a.id))
    // as fichas alteradas: o que mudou, quantas vezes e por quem, pela ordem hierárquica
    const fa = r.fichasAlteradas.find((x) => x.id === a.id)
    assert.ok(fa.vezes >= 3)
    assert.match(fa.campos, /Telefone/)
    assert.ok(fa.hierarquia >= 1)
  })

  it('o período escolhido deixa de fora o resto', async () => {
    const r = (await adm.get('/api/auditoria/estatisticas-fichas').query({ de: '2020-01-01', ate: '2020-03-31' }).expect(200)).body
    assert.equal(r.totais.registos, 0)
    assert.deepEqual(r.porMes.map((m) => m.mes), ['2020-01', '2020-02', '2020-03'])
  })
})
