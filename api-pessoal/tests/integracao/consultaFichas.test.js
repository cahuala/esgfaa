import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente, militar } from '../apoio/ambiente.js'
import { assinar } from '../../src/aplicacao/sincronizacao.js'

// só o Pessoal guarda os dados pessoais: os outros sistemas consultam a ficha; o efectivo vai para a Biblioteca
const CHAVE = 'chave-partilhada-com-o-portal-de-32-caracteres-ou-mais'

describe('consulta das fichas pelos outros sistemas', () => {
  it('pedido assinado devolve os dados pessoais; sem assinatura, recusa; fica na auditoria', async () => {
    const amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    try {
      const adm = amb.com(await amb.entrar())
      const p = (await adm.post('/api/pessoas').send(militar({ nip: 'NIP0700', telefone: '923000111', naturalidade: 'Malanje' })).expect(201)).body
      const corpo = JSON.stringify({ pessoaIds: [p.id] })
      const data = String(Math.floor(Date.now() / 1000))
      const r = await amb.http().post('/api/integracao/fichas').set('Content-Type', 'application/json').set('X-Esg-Data', data).set('X-Esg-Assinatura', assinar(CHAVE, data, corpo)).set('X-Esg-Sistema', 'biblioteca').send(corpo)
      assert.equal(r.status, 200, JSON.stringify(r.body))
      assert.deepEqual([r.body.porPessoa[p.id].telefone, r.body.porPessoa[p.id].naturalidade, r.body.porPessoa[p.id].dataNascimento], ['923000111', 'Malanje', '1982-04-12'])
      const falsa = await amb.http().post('/api/integracao/fichas').set('Content-Type', 'application/json').set('X-Esg-Data', data).set('X-Esg-Assinatura', 'a'.repeat(64)).send(corpo)
      assert.equal(falsa.status, 401)
      const reg = await amb.contentor.bd.auditoria.findFirst({ where: { acao: 'consulta_fichas' } })
      assert.equal(reg?.alvo, 'biblioteca')
    } finally { await amb.fechar() }
  })

  it('o efectivo vai para a Biblioteca só com a identificação, e só quando muda; «nada consta» pergunta-lhe', async () => {
    const pedidos = []
    const enviar = async (url, op) => {
      pedidos.push({ url, corpo: JSON.parse(op.body), cab: op.headers })
      if (url.endsWith('/pendencias')) return { ok: true, status: 200, json: async () => ({ livros: [{ titulo: 'Da Guerra', prazo: '2026-12-01', emAtraso: false }] }) }
      return { ok: true, status: 200, json: async () => ({ recebidos: 1 }) }
    }
    const amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE, BIBLIOTECA_API_URL: 'http://biblioteca.interna:3001' }, enviar })
    try {
      const adm = amb.com(await amb.entrar())
      const p = (await adm.post('/api/pessoas').send(militar({ nip: 'NIP0701', telefone: '923000222' })).expect(201)).body
      const c = amb.contentor.servicos.consultaFichas
      assert.equal((await c.enviarEfectivo()).enviado, true)
      const ida = pedidos.find((x) => x.url === 'http://biblioteca.interna:3001/api/integracao/pessoal/efectivos')
      const e = ida.corpo.efectivos.find((x) => x.ref === `pessoal-${p.id}`)
      assert.deepEqual(Object.keys(e).sort(), ['ativo', 'nip', 'nome', 'posto', 'ref', 'tipo', 'unidade'])
      assert.equal(e.posto, 'Capitão')
      assert.ok(!JSON.stringify(ida.corpo).includes('923000222'), 'o telefone não sai')
      assert.match(ida.cab['X-Pessoal-Assinatura'], /^[0-9a-f]{64}$/)
      assert.equal((await c.enviarEfectivo()).igual, true)
      const nc = await adm.get(`/api/pessoas/${p.id}/nada-consta`).expect(200)
      assert.deepEqual(nc.body.livros.map((l) => l.titulo), ['Da Guerra'])
    } finally { await amb.fechar() }
  })
})

describe('a ficha para a Biblioteca', () => {
  it('só os separadores autorizados (sem BI, pais, morada, bancário); fica na auditoria', async () => {
    const amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE } })
    try {
      const adm = amb.com(await amb.entrar())
      const p = (await adm.post('/api/pessoas').send(militar({ nip: 'NIP0710', bi: '004567891LA042', pai: 'Pai Teste', mae: 'Mãe Teste', telefone: '923000333', iban: 'AO06004000001234567890195' })).expect(201)).body
      const corpo = JSON.stringify({ pessoaId: p.id })
      const data = String(Math.floor(Date.now() / 1000))
      const r = await amb.http().post('/api/integracao/ficha').set('Content-Type', 'application/json').set('X-Esg-Data', data).set('X-Esg-Assinatura', assinar(CHAVE, data, corpo)).set('X-Esg-Sistema', 'biblioteca').send(corpo)
      assert.equal(r.status, 200, JSON.stringify(r.body))
      assert.deepEqual([r.body.nome, r.body.postoNome, r.body.nip], ['António Manuel Kiala', 'Capitão', 'NIP0710'])
      const texto = JSON.stringify(r.body)
      for (const proibido of ['004567891LA042', 'Pai Teste', 'Mãe Teste', '923000333', 'AO06004000001234567890195']) assert.ok(!texto.includes(proibido), proibido)
      assert.ok(await amb.contentor.bd.auditoria.findFirst({ where: { acao: 'consulta_ficha' } }))
    } finally { await amb.fechar() }
  })
})
