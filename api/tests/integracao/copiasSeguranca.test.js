import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { criarAmbiente } from '../apoio/ambiente.js'
import { ServicoCopias } from '../../src/aplicacao/copias.js'

/*
  Cópias de segurança da Gestão (Administração do sistema › Cópias de segurança): fazer, carregar uma de fora,
  restaurar (com o nome escrito para confirmar) e descarregar. O programa das cópias é um de ensaio (não precisa
  do pg_dump).
*/
describe('Cópias de segurança da Gestão: fazer, carregar e restaurar', () => {
  let amb, adm, pasta
  before(async () => {
    pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'copias-gestao-'))
    const script = path.join(pasta, 'scripts', 'copias.mjs')
    fs.mkdirSync(path.dirname(script))
    fs.writeFileSync(script, `import fs from 'node:fs'
const [cmd, a, b, c] = process.argv.slice(2)
if (cmd === 'copiar' && b === 'portal') { fs.writeFileSync(process.env.COPIAS_DIR + '/esg-portal-' + Date.now() + '.esgc', 'ESGC1\\n'); console.log('Cópia feita.') }
else if (cmd === 'restaurar' && fs.existsSync(a) && c === 'portal') { fs.writeFileSync(process.env.COPIAS_DIR + '/esg-portal-antes-do-restauro-1.esgc', 'ESGC1\\n'); console.log('Restauro feito. Para voltar ao que estava: esg-portal-antes-do-restauro-1.esgc') }
else process.exit(2)
`)
    amb = await criarAmbiente()
    const s = amb.contentor.servicos
    s.copiasSeguranca = new ServicoCopias({ raiz: pasta, auditoria: s.copiasSeguranca.auditoria, script, env: { ...process.env, COPIAS_DIR: pasta, COPIAS_CHAVE: 'x'.repeat(64) } })
    adm = amb.com((await amb.criarUtilizador('administrador')).token)
  })
  after(() => amb.fechar())

  it('faz uma cópia, carrega uma de fora, restaura-a com confirmação e descarrega', async () => {
    assert.equal((await adm.get('/api/admin/copias').expect(200)).body.disponivel, true)
    const feita = (await adm.post('/api/admin/copias').expect(200)).body
    assert.equal(feita.copias.length, 1)
    const enviar = (nome, corpo) => adm.post(`/api/admin/copias/carregar?nome=${encodeURIComponent(nome)}`).set('Content-Type', 'application/octet-stream').send(Buffer.from(corpo))
    assert.equal((await enviar('falsa.esgc', 'não é cópia')).status, 400)
    assert.equal((await enviar('x.txt', 'ESGC1\n')).status, 400)
    assert.ok((await enviar('de-fora.esgc', 'ESGC1\ncifrado').expect(200)).body.copias.some((c) => c.nome === 'de-fora.esgc'))
    assert.equal((await adm.post('/api/admin/copias/de-fora.esgc/restaurar').send({ confirmacao: 'sim' })).status, 400)
    const r = (await adm.post('/api/admin/copias/de-fora.esgc/restaurar').send({ confirmacao: 'de-fora.esgc' }).expect(200)).body
    assert.equal(r.antes, 'esg-portal-antes-do-restauro-1.esgc')
    assert.equal((await adm.get('/api/admin/copias/de-fora.esgc')).status, 200)
    assert.equal((await adm.get('/api/admin/copias/..%2F..%2Fetc%2Fpasswd')).status, 400)
  })

  it('só quem gere a segurança vê e restaura as cópias', async () => {
    const sec = amb.com((await amb.criarUtilizador('secretaria')).token)
    assert.equal((await sec.get('/api/admin/copias')).status, 403)
    assert.equal((await sec.post('/api/admin/copias/de-fora.esgc/restaurar').send({ confirmacao: 'de-fora.esgc' })).status, 403)
  })
})
