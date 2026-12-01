import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  Arrumar os livros nas prateleiras: na estante, escolhe-se a prateleira e lê-se o n.º de tombo (ou procura-se pelo
  título); o exemplar fica fixado lá. Tirar deixa-o sem lugar. A prateleira tem de existir na estante.
*/
describe('Biblioteca: arrumar os livros nas prateleiras', () => {
  let amb, bib, est, codigo
  before(async () => {
    amb = await criarAmbiente()
    bib = amb.com((await amb.criarUtilizador('bibliotecario')).token)
    est = (await bib.post('/api/admin/biblioteca/estantes').send({ codigo: 'B', nome: 'Estratégia', prateleiras: 4 }).expect(201)).body[0]
    const obra = (await bib.post('/api/admin/biblioteca/obras').send({ titulo: 'A Arte da Guerra', autores: ['Sun Tzu'], cota: '355.02' }).expect(201)).body
    const com = (await bib.post(`/api/admin/biblioteca/obras/${obra.id}/exemplares`).send({ quantidade: 2 }).expect(201)).body
    codigo = com.exemplares[0].codigo
  })
  after(() => amb.fechar())

  it('fixa pelo n.º de tombo e pelo título; recusa prateleira que não existe; tira', async () => {
    const r = (await bib.post(`/api/admin/biblioteca/estantes/${est.id}/arrumar`).send({ codigo, prateleira: 3 }).expect(200)).body
    assert.deepEqual(r.exemplares.map((x) => [x.codigo, x.prateleira]), [[codigo, '3']])
    const achados = (await bib.get('/api/admin/biblioteca/exemplares-procurar?q=arte da').expect(200)).body
    assert.equal(achados.length, 2)
    const outro = achados.find((x) => x.codigo !== codigo)
    await bib.post(`/api/admin/biblioteca/estantes/${est.id}/arrumar`).send({ exemplarId: outro.id, prateleira: 1 }).expect(200)
    assert.equal((await bib.post(`/api/admin/biblioteca/estantes/${est.id}/arrumar`).send({ codigo, prateleira: 9 })).status, 400)
    assert.equal((await bib.post(`/api/admin/biblioteca/estantes/${est.id}/arrumar`).send({ codigo: 'NAO-EXISTE', prateleira: 1 })).status, 404)
    const t = (await bib.post(`/api/admin/biblioteca/estantes/${est.id}/arrumar`).send({ codigo, tirar: true }).expect(200)).body
    assert.deepEqual(t.exemplares.map((x) => x.prateleira), ['1'])
  })
})
