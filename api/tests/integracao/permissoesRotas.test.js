import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { criarAmbiente } from '../apoio/ambiente.js'

/*
  As regras não ficam só no ecrã: todas as rotas de leitura do painel (/api/admin) chamadas com papéis de poucas
  permissões (Redactor, Moderador, Analista). Só respondem com dados as que são de todos (o próprio perfil, os avisos nos seus aparelhos, o painel,
  as contagens) ou as da permissão do papel; qualquer outra que abra é uma regra que só estava no menu.
*/
const FICHEIROS = { 'admin.js': '/api/admin', 'secretaria.js': '/api/admin/academico', 'biblioteca.js': '/api/admin/biblioteca', 'integridade.js': '/api/admin/integridade', 'traducoes.js': '/api/admin/traducoes' }
const PERMITIDAS = new Set([
  ...['redator', 'moderador', 'analista'].flatMap((p) => ['/api/admin/desafio', '/api/admin/eu', '/api/admin/eu/privacidade', '/api/admin/eu/2fa', '/api/admin/avisos', '/api/admin/avisos/chave', '/api/admin/painel', '/api/admin/publicacoes/contagem', '/api/admin/contactos/novas', '/api/admin/comentarios/contagem', '/api/admin/academico/pendentes'].map((r) => `${p} ${r}`)),
  'redator /api/admin/comentarios', 'moderador /api/admin/comentarios', 'analista /api/admin/estatisticas',
])

describe('as regras estão no servidor: as rotas do painel recusam quem não tem a permissão', () => {
  let amb
  before(async () => { amb = await criarAmbiente() })
  after(() => amb.fechar())

  it('nenhuma rota de leitura do painel abre a papéis sem a permissão da área', async () => {
    const rotas = []
    for (const [f, prefixo] of Object.entries(FICHEIROS)) {
      const texto = fs.readFileSync(new URL(`../../src/interfaces/http/rotas/${f}`, import.meta.url), 'utf8')
      for (const m of texto.matchAll(/r\.get\(\s*'([^']+)'/g)) rotas.push(prefixo + (m[1] === '/' ? '' : m[1]))
    }
    const lista = rotas.filter((r) => !r.includes('*') && !/eventos|tempo-real|stream/.test(r))
    assert.ok(lista.length > 80, `só ${lista.length} rotas lidas`)
    const abertas = []
    for (const papel of ['redator', 'moderador', 'analista']) {
      const quem = amb.com((await amb.criarUtilizador(papel)).token)
      for (const r of lista) {
        const url = r.replace(/:[a-zA-Z]+/g, '1')
        const res = await quem.get(url).timeout({ deadline: 8000 }).catch(() => ({ status: 'tempo' }))
        if ((res.status === 200 || res.status === 'tempo') && !PERMITIDAS.has(`${papel} ${url}`)) abertas.push(`${papel} ${res.status} ${url}`)
      }
    }
    assert.deepEqual(abertas, [])
  })
})
