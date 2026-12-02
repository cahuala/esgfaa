import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  Ofertas de acervo à Escola e catalogação automática; livros só físicos (sem digital); o painel com mais números
  (filtros clicáveis) e os relatórios para imprimir.
*/
describe('Biblioteca: ofertas, filtros do painel e relatórios', () => {
  let amb, bib, est
  before(async () => {
    amb = await criarAmbiente()
    bib = amb.com((await amb.criarUtilizador('bibliotecario')).token)
    est = (await bib.post('/api/admin/biblioteca/estantes').send({ codigo: 'D', nome: 'Ofertas', prateleiras: 3 }).expect(201)).body[0]
    await bib.post('/api/admin/biblioteca/obras').send({ titulo: 'Manual de Táctica', autores: ['J. Neto'], tipo: 'manual', aquisicao: 'compra', idioma: 'pt' }).expect(201)
  })
  after(() => amb.fechar())

  it('regista a oferta, simula, cataloga (a obra que já existe recebe exemplares) e arruma na estante', async () => {
    assert.equal((await bib.post('/api/admin/biblioteca/doacoes').send({ doador: 'X' })).status, 400)
    const d = (await bib.post('/api/admin/biblioteca/doacoes').send({ doador: 'Embaixada de Portugal', data: '2026-11-20', documento: 'Ofício n.º 12/2026' }).expect(201)).body
    const entradas = [
      { titulo: 'Manual de Táctica', autores: 'J. Neto', quantidade: 2 },
      { titulo: 'Geopolítica de África', autores: 'A. Costa; B. Lima', ano: '2019', editora: 'Almedina' },
      { titulo: 'Geopolítica de África', autores: 'A. Costa' },
      { titulo: '' },
    ]
    const s = (await bib.post(`/api/admin/biblioteca/doacoes/${d.id}/catalogar`).send({ entradas, simular: true }).expect(200)).body
    assert.deepEqual([s.novas, s.acrescentadas, s.exemplares, s.erros], [1, 1, 4, 1])
    assert.equal((await bib.get(`/api/admin/biblioteca/doacoes/${d.id}`).expect(200)).body.obras.length, 0)
    const g = (await bib.post(`/api/admin/biblioteca/doacoes/${d.id}/catalogar`).send({ entradas, simular: false, estanteId: est.id, prateleira: '2' }).expect(200)).body
    assert.equal(g.exemplares, 4)
    const det = (await bib.get(`/api/admin/biblioteca/doacoes/${d.id}`).expect(200)).body
    assert.deepEqual(det.obras.map((o) => [o.titulo, o.aquisicao, o.exemplares.length]), [['Geopolítica de África', 'oferta', 2]])
    assert.ok(det.obras[0].exemplares.every((x) => x.prateleira === '2'))
    const l = (await bib.get('/api/admin/biblioteca/doacoes').expect(200)).body
    assert.deepEqual([l[0].obras, l[0].exemplares], [1, 2])
  })

  it('o painel conta e os filtros abrem a lista certa (só físicos, ofertas, idioma, sem lugar)', async () => {
    const r = (await bib.get('/api/admin/biblioteca').expect(200)).body
    assert.ok(r.aquisicoes.oferta)
    const fisicos = (await bib.get('/api/admin/biblioteca/obras?suporte=fisico').expect(200)).body
    assert.equal(fisicos.length, 2)
    assert.equal((await bib.get('/api/admin/biblioteca/obras?aquisicao=oferta').expect(200)).body.length, 1)
    assert.equal((await bib.get('/api/admin/biblioteca/obras?tipo=manual').expect(200)).body.length, 1)
    assert.equal((await bib.get('/api/admin/biblioteca/obras?semLugar=1').expect(200)).body.length, 0)
    const manual = fisicos.find((o) => o.tipo === 'manual')
    await bib.post(`/api/admin/biblioteca/obras/${manual.id}/exemplares`).send({ quantidade: 1 }).expect(201)
    assert.deepEqual((await bib.get('/api/admin/biblioteca/obras?semLugar=1').expect(200)).body.map((o) => o.id), [manual.id])
  })

  it('relatórios: inventário, aquisições com o doador, estatística; assinantes sem o Pessoal só com o cargo', async () => {
    const inv = (await bib.get('/api/admin/biblioteca/relatorios/inventario').expect(200)).body
    assert.equal(inv.linhas.length, 2)
    const aq = (await bib.get('/api/admin/biblioteca/relatorios/aquisicoes?de=2000-01-01&ate=2100-01-01').expect(200)).body
    assert.ok(aq.linhas.some((x) => x.doador === 'Embaixada de Portugal'))
    const e = (await bib.get('/api/admin/biblioteca/relatorios/estatistica').expect(200)).body
    assert.equal(e.total.obras, 2)
    assert.equal(e.porAquisicao.oferta.exemplares, 2)
    assert.equal((await bib.get('/api/admin/biblioteca/relatorios/nada')).status, 400)
    for (const t of ['estantes', 'atrasos', 'emprestimos', 'abate', 'requisitadas']) await bib.get(`/api/admin/biblioteca/relatorios/${t}`).expect(200)
    const a = (await bib.get('/api/admin/biblioteca/assinantes').expect(200)).body
    assert.equal(a.chefe.cargo, 'O Chefe da Biblioteca')
  })
})
