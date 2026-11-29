/*
  Trabalhar sem ligação ao servidor (painel e Sistema de Pessoal), como decidido pela Escola: «fila no navegador».

  - Cada leitura que chega do servidor fica guardada neste computador (IndexedDB). Se o servidor deixar de responder,
    a página mostra o que se leu por último, com o aviso «sem ligação».
  - Cada gravação feita sem ligação (dados em JSON; não ficheiros nem a entrada) fica numa fila, pela ordem em que se
    fez. Quando o servidor volta, a fila envia-se sozinha (de 20 em 20 segundos, ou logo que a rede volta). Cada
    pedido leva um identificador único (X-Id-Pedido): se um envio chegou ao servidor mas a resposta se perdeu, o
    servidor não o repete.
  - Uma gravação que o servidor recusar (ex.: alguém mudou entretanto o mesmo registo) fica na fila com o motivo,
    para a pessoa ver e descartar; as outras seguem.
  - As leituras guardadas são de quem entrou: apagam-se ao sair. A fila é de cada conta e só se envia com ela.
  Sem IndexedDB (testes, navegador sem armazenamento) guarda-se só na memória.
*/

const MAX_LEITURAS = 600
const INTERVALO_MS = 20_000
// o que nunca fica em fila: entrar e sair, palavras-passe, verificação em dois passos, cópias de segurança
const SO_COM_LIGACAO = /^\/(entrar|sair|desafio|mudar-senha|senha|eu\/(senha|2fa)|copias|privacidade)(\/|$|\?)/

const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`)

// armazenamento: IndexedDB (duas tabelas: leituras e fila) ou, sem ele, a memória
function armazenamento(nomeBd) {
  const memoria = { leituras: new Map(), fila: new Map() }
  let n = 0
  let pedido = null
  const abrir = () => {
    if (!globalThis.indexedDB) return Promise.resolve(null)
    pedido ??= new Promise((ok) => {
      try {
        const r = globalThis.indexedDB.open(nomeBd, 1)
        r.onupgradeneeded = () => {
          r.result.createObjectStore('leituras', { keyPath: 'chave' })
          r.result.createObjectStore('fila', { keyPath: 'n', autoIncrement: true })
        }
        r.onsuccess = () => ok(r.result)
        r.onerror = () => ok(null)
      } catch { ok(null) }
    })
    return pedido
  }
  const tx = async (tabela, modo, f) => {
    const bd = await abrir()
    if (!bd) return f(null)?.result
    return new Promise((ok) => {
      try {
        const t = bd.transaction(tabela, modo)
        const r = f(t.objectStore(tabela))
        t.oncomplete = () => ok(r?.result)
        t.onerror = () => ok(undefined)
      } catch { ok(undefined) }
    })
  }
  return {
    ler: (tabela, chave) => tx(tabela, 'readonly', (s) => (s ? s.get(chave) : { result: memoria[tabela].get(chave) })),
    todos: (tabela) => tx(tabela, 'readonly', (s) => (s ? s.getAll() : { result: [...memoria[tabela].values()] })),
    guardar: (tabela, v) => tx(tabela, 'readwrite', (s) => {
      if (s) return s.put(v)
      if (tabela === 'fila' && v.n === undefined) v = { ...v, n: ++n }
      memoria[tabela].set(tabela === 'fila' ? v.n : v.chave, v)
      return { result: tabela === 'fila' ? v.n : v.chave }
    }),
    apagar: (tabela, chave) => tx(tabela, 'readwrite', (s) => (s ? s.delete(chave) : (memoria[tabela].delete(chave), null))),
  }
}

export function criarFila(app) {
  const bd = armazenamento(`esg-sem-ligacao-${app}`)
  let conta = null
  let semLigacao = false
  let resumo = { semLigacao: false, pendentes: 0, comErro: [] }
  const ouvintes = new Set()
  let enviar = null
  let aCorrer = false
  let relogio = null

  // só o que é da conta que entrou (antes de se saber quem é, nada se mostra nem se envia)
  const daConta = (x) => conta !== null && x.conta === conta
  // a leitura de quem entrou (/eu) é a única sem conta: é ela que diz de quem são as outras
  const chave = (caminho) => (caminho === '/eu' ? 'eu' : `${conta}|${caminho}`)
  async function avisar() {
    const lista = (await bd.todos('fila') ?? []).filter((x) => x.app === app && daConta(x))
    resumo = { semLigacao, pendentes: lista.filter((x) => !x.erro).length, comErro: lista.filter((x) => x.erro) }
    ouvintes.forEach((f) => f(resumo))
    // enquanto houver o que enviar, tenta de tempos a tempos
    if (resumo.pendentes && !relogio && enviar) relogio = setInterval(() => sincronizar(), INTERVALO_MS)
    if (!resumo.pendentes && relogio) { clearInterval(relogio); relogio = null }
  }

  async function enviarFila() {
    const lista = (await bd.todos('fila') ?? []).filter((x) => x.app === app && daConta(x) && !x.erro).sort((a, b) => a.n - b.n)
    for (const item of lista) {
      // outro separador pode já o ter enviado
      if (!(await bd.ler('fila', item.n))) continue
      let r
      try { r = await enviar(item) } catch { semLigacao = true; break }
      semLigacao = false
      if (r.ok) await bd.apagar('fila', item.n)
      else if (r.status === 401 || r.status === 425) break // a sessão acabou, ou o servidor ainda o está a gravar: mais tarde
      else await bd.guardar('fila', { ...item, erro: r.erro || `Erro ${r.status}` })
    }
  }

  // um só envio de cada vez, também entre os separadores abertos (Web Locks); sem eles, um por separador
  async function sincronizar() {
    if (aCorrer || !enviar) return
    aCorrer = true
    try {
      const travas = globalThis.navigator?.locks
      if (travas) await travas.request(`esg-fila-${app}`, () => enviarFila())
      else await enviarFila()
    } finally {
      aCorrer = false
      await avisar()
    }
  }

  if (typeof window !== 'undefined') window.addEventListener?.('online', () => sincronizar())

  return {
    // a função que envia um pedido da fila: (item) => Promise<{ ok, status, erro }>; rejeita se não houver rede
    iniciar(f) { enviar = f; avisar(); sincronizar() },
    definirConta(id) { conta = id == null ? null : String(id); avisar() },
    // o servidor respondeu (ou não): actualiza o aviso e, se voltou, envia a fila
    ligacao(ok) {
      const mudou = semLigacao === ok
      semLigacao = !ok
      if (mudou) avisar()
      if (ok && resumo.pendentes) sincronizar()
    },
    podeFicarEmFila: (caminho, metodo, json) => metodo !== 'GET' && json && !SO_COM_LIGACAO.test(caminho),
    async lembrar(caminho, dados) {
      await bd.guardar('leituras', { chave: chave(caminho), dados, em: Date.now() })
      if (Math.random() < 0.05) {
        const todas = (await bd.todos('leituras') ?? []).sort((a, b) => b.em - a.em)
        for (const x of todas.slice(MAX_LEITURAS)) await bd.apagar('leituras', x.chave)
      }
    },
    async recordar(caminho) {
      const dados = (await bd.ler('leituras', chave(caminho)))?.dados
      if (caminho === '/eu' && dados?.id !== undefined) this.definirConta(dados.id)
      return dados
    },
    async juntar({ caminho, metodo, corpo }) {
      const item = { app, conta, id: uuid(), caminho, metodo, corpo, criadoEm: new Date().toISOString() }
      await bd.guardar('fila', item)
      semLigacao = true
      await avisar()
      return item
    },
    async descartar(n) { await bd.apagar('fila', n); await avisar() },
    async esquecerLeituras() {
      for (const x of await bd.todos('leituras') ?? []) await bd.apagar('leituras', x.chave)
    },
    sincronizar,
    estado: () => resumo,
    ouvir(f) { ouvintes.add(f); f(resumo); return () => ouvintes.delete(f) },
  }
}
