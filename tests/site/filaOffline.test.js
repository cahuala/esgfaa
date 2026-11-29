import { describe, expect, it } from 'vitest'
import { criarFila } from '../../src/utils/filaOffline'

const esperar = () => new Promise((r) => setTimeout(r, 0))

describe('fila sem ligação', () => {
  it('guarda as leituras da conta e devolve-as sem ligação; esquece-as ao sair', async () => {
    const f = criarFila('t1')
    f.definirConta(7)
    await f.lembrar('/turmas', [{ id: 1 }])
    expect(await f.recordar('/turmas')).toEqual([{ id: 1 }])
    f.definirConta(8)
    expect(await f.recordar('/turmas')).toBeUndefined()
    await f.esquecerLeituras()
    f.definirConta(7)
    expect(await f.recordar('/turmas')).toBeUndefined()
  })

  it('a leitura de /eu diz de quem é a fila', async () => {
    const f = criarFila('t2')
    f.definirConta(3)
    await f.lembrar('/eu', { id: 3, nome: 'A' })
    f.definirConta(null)
    expect((await f.recordar('/eu')).id).toBe(3)
    await f.juntar({ caminho: '/x', metodo: 'POST', corpo: {} })
    expect(f.estado().pendentes).toBe(1)
  })

  it('envia pela ordem quando a ligação volta; uma recusa fica com o motivo; sem rede pára', async () => {
    const f = criarFila('t3')
    const enviados = []
    let rede = false
    f.iniciar(async (item) => {
      if (!rede) throw new TypeError('sem rede')
      enviados.push(item.caminho)
      return item.caminho === '/b' ? { ok: false, status: 409, erro: 'Já mudou' } : { ok: true, status: 200 }
    })
    f.definirConta(1)
    for (const c of ['/a', '/b', '/c']) await f.juntar({ caminho: c, metodo: 'PUT', corpo: { c } })
    await f.sincronizar()
    expect(enviados).toEqual([])
    expect(f.estado()).toMatchObject({ semLigacao: true, pendentes: 3 })
    rede = true
    await f.sincronizar()
    await esperar()
    expect(enviados).toEqual(['/a', '/b', '/c'])
    expect(f.estado().pendentes).toBe(0)
    expect(f.estado().comErro.map((x) => [x.caminho, x.erro])).toEqual([['/b', 'Já mudou']])
    await f.descartar(f.estado().comErro[0].n)
    expect(f.estado().comErro).toEqual([])
  })

  it('outra conta não vê nem envia a fila da primeira', async () => {
    const f = criarFila('t4')
    const enviados = []
    f.iniciar(async (item) => { enviados.push(item.caminho); return { ok: true, status: 200 } })
    f.definirConta(1)
    await f.juntar({ caminho: '/da-1', metodo: 'POST', corpo: {} })
    f.definirConta(2)
    await f.sincronizar()
    expect(enviados).toEqual([])
    expect(f.estado().pendentes).toBe(0)
  })

  it('entrar, palavras-passe, ficheiros e cópias nunca ficam em fila', () => {
    const f = criarFila('t5')
    expect(f.podeFicarEmFila('/entrar', 'POST', true)).toBe(false)
    expect(f.podeFicarEmFila('/eu/senha', 'PUT', true)).toBe(false)
    expect(f.podeFicarEmFila('/copias/restaurar', 'POST', true)).toBe(false)
    expect(f.podeFicarEmFila('/biblioteca/obras', 'POST', false)).toBe(false)
    expect(f.podeFicarEmFila('/biblioteca/obras', 'POST', true)).toBe(true)
    expect(f.podeFicarEmFila('/turmas', 'GET', true)).toBe(false)
  })
})
