import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import request from 'supertest'
import { pedidoUnico } from '../../src/interfaces/http/middlewares/pedidoUnico.js'

// a fila sem ligação volta a enviar o mesmo pedido: grava-se uma só vez e responde-se o mesmo
function app() {
  const a = express()
  let n = 0
  a.use(express.json())
  a.use(pedidoUnico())
  a.post('/itens', (req, res) => res.status(201).json({ id: ++n, nome: req.body.nome }))
  a.delete('/itens/:id', (req, res) => { n++; res.status(204).end() })
  a.post('/falha', (req, res) => res.status(409).json({ erro: 'Conflito' }))
  a.get('/n', (req, res) => res.json({ n }))
  return a
}

describe('pedido único (X-Id-Pedido)', () => {
  it('o mesmo identificador na mesma sessão não grava duas vezes', async () => {
    const a = app()
    const ida = () => request(a).post('/itens').set('X-Id-Pedido', 'abc12345-1').set('Cookie', 's=1').send({ nome: 'X' })
    const r1 = await ida()
    const r2 = await ida()
    assert.equal(r1.status, 201)
    assert.deepEqual(r2.body, r1.body)
    assert.equal(r2.headers['x-pedido-repetido'], '1')
    assert.equal((await request(a).get('/n')).body.n, 1)
  })
  it('outra sessão, outro identificador ou sem identificador: grava', async () => {
    const a = app()
    await request(a).post('/itens').set('X-Id-Pedido', 'abc12345-2').set('Cookie', 's=1').send({})
    await request(a).post('/itens').set('X-Id-Pedido', 'abc12345-2').set('Cookie', 's=2').send({})
    await request(a).post('/itens').set('X-Id-Pedido', 'abc12345-3').set('Cookie', 's=1').send({})
    await request(a).post('/itens').send({})
    await request(a).post('/itens').send({})
    assert.equal((await request(a).get('/n')).body.n, 5)
  })
  it('204 repete-se como 204; uma recusa não fica guardada', async () => {
    const a = app()
    const apagar = () => request(a).delete('/itens/1').set('X-Id-Pedido', 'abc12345-4')
    assert.equal((await apagar()).status, 204)
    assert.equal((await apagar()).status, 204)
    assert.equal((await request(a).get('/n')).body.n, 1)
    const f = () => request(a).post('/falha').set('X-Id-Pedido', 'abc12345-5')
    assert.equal((await f()).headers['x-pedido-repetido'], undefined)
    assert.equal((await f()).headers['x-pedido-repetido'], undefined)
  })
})

describe('pedido único: dois envios ao mesmo tempo', () => {
  it('o segundo recebe 425 enquanto o primeiro grava; só um grava', async () => {
    const a = express()
    let n = 0
    a.use(express.json())
    a.use(pedidoUnico())
    a.post('/lento', async (req, res) => { await new Promise((r) => setTimeout(r, 150)); res.status(201).json({ id: ++n }) })
    const ida = () => request(a).post('/lento').set('X-Id-Pedido', 'abc12345-9').set('Cookie', 's=1').send({})
    const [r1, r2] = await Promise.all([ida(), new Promise((r) => setTimeout(r, 30)).then(ida)])
    assert.deepEqual([r1.status, r2.status].sort(), [201, 425])
    assert.equal(n, 1)
    assert.equal((await ida()).headers['x-pedido-repetido'], '1')
  })
})
