import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'

// as declarações numeradas a partir do número que a Repartição escolhe; o salário dos docentes por posto e categoria
describe('numeração das declarações e salário dos docentes', () => {
  it('começa no número escolhido, segue sozinha e não volta atrás', async () => {
    const amb = await criarAmbiente()
    try {
      const adm = amb.com(await amb.entrar())
      const p = (await adm.post('/api/pessoas').send(militar({ nip: 'NIP0720' })).expect(201)).body
      const antes = (await adm.get('/api/definicoes/numeracao-declaracoes').expect(200)).body
      assert.deepEqual([antes.definida, antes.proximo], [false, 1])
      assert.equal((await adm.put('/api/definicoes/numeracao-declaracoes').send({ inicio: 402 }).expect(200)).body.proximo, 402)
      const r = (await adm.post(`/api/pessoas/${p.id}/documentos-emitidos`).send({ documentos: [{ tipo: 'declaracao_efectividade' }, { tipo: 'declaracao_salario', dados: { finalidade: 'Banco' } }] }).expect(201)).body
      assert.deepEqual(r.map((x) => x.numero), [402, 403])
      // não se pode voltar a um número já usado
      assert.equal((await adm.put('/api/definicoes/numeracao-declaracoes').send({ inicio: 403 })).status, 400)
      assert.equal((await adm.get('/api/definicoes/numeracao-declaracoes').expect(200)).body.proximo, 404)
    } finally { await amb.fechar() }
  })

  it('o salário fica guardado por posto e categoria (militares) e por categoria (civis)', async () => {
    const amb = await criarAmbiente()
    try {
      const adm = amb.com(await amb.entrar())
      await adm.put('/api/definicoes/salarios-docentes').send({ tipo: 'militar', categoria: 'Assistente estagiário', posto: 'coronel', valor: 450000 }).expect(200)
      await adm.put('/api/definicoes/salarios-docentes').send({ tipo: 'civil', categoria: 'Professor auxiliar', valor: 380000 }).expect(200)
      const t = (await adm.get('/api/definicoes/salarios-docentes').expect(200)).body
      assert.deepEqual([t.militar['Assistente estagiário'].coronel, t.civil['Professor auxiliar']], [450000, 380000])
      assert.equal((await adm.put('/api/definicoes/salarios-docentes').send({ tipo: 'militar', categoria: 'Assistente', posto: '', valor: 1 })).status, 400)
    } finally { await amb.fechar() }
  })
})
