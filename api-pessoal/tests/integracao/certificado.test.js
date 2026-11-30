import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { criarAmbiente } from '../apoio/ambiente.js'

const PEM = '-----BEGIN CERTIFICATE-----\nMIIBozCCAUmgAwIBAgIQTeste+/=\nAbCdEf123\n-----END CERTIFICATE-----\n'

describe('Pessoal: página do certificado e verificação em dois passos opcional', () => {
  let amb
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'esg-cert-'))
  const crt = path.join(pasta, 'raiz.crt')
  before(async () => {
    fs.writeFileSync(crt, PEM)
    amb = await criarAmbiente({ env: { CERTIFICADO_RAIZ: crt, ENDERECO: 'esg.emfaa.gov.ao', PORTA_WEB: '8443', SERVIDOR_IP: '10.1.2.3' } })
  })
  after(() => { fs.rmSync(pasta, { recursive: true, force: true }); return amb.fechar() })

  it('a página, o certificado e o .bat abrem sem entrar', async () => {
    const p = await amb.http().get('/certificado').expect(200)
    assert.match(p.text, /preparar-computador\.bat/)
    assert.match(p.text, /https:\/\/esg\.emfaa\.gov\.ao:8443/)
    assert.doesNotMatch(p.headers['content-security-policy'], /upgrade-insecure-requests/)
    const c = await amb.http().get('/certificado/esg-pessoal-raiz.crt').expect(200)
    assert.equal(c.text, PEM)
    const b = await amb.http().get('/certificado/preparar-computador.bat').expect(200)
    const bat = b.text ?? b.body.toString()
    assert.match(bat, />>"%CRT%" echo MIIBozCCAUmgAwIBAgIQTeste\+\/=\r\n/)
    assert.match(bat, /certutil -addstore -f Root/)
    assert.match(bat, /echo 10\.1\.2\.3 esg\.emfaa\.gov\.ao # esg-pessoal/)
    assert.match(bat, /start "" "https:\/\/esg\.emfaa\.gov\.ao:8443"/)
  })

  it('os outros sistemas do servidor (Biblioteca…) entram no mesmo «Preparar este computador»', async () => {
    fs.writeFileSync(path.join(pasta, 'esg-biblioteca-raiz.crt'), PEM.replace('Teste', 'Bibli'))
    fs.writeFileSync(path.join(pasta, 'esg-biblioteca.txt'), 'Sistema de Biblioteca\nbiblioteca.esg.emfaa.gov.ao\nhttps://biblioteca.esg.emfaa.gov.ao:10443/painel/\n')
    // um ficheiro estragado (endereço com caracteres perigosos) não entra
    fs.writeFileSync(path.join(pasta, 'esg-site-raiz.crt'), PEM)
    fs.writeFileSync(path.join(pasta, 'esg-site.txt'), 'Sistema & coisa\nx" & del\nhttps://x/painel/\n')
    const p = await amb.http().get('/certificado').expect(200)
    assert.match(p.text, /Sistema de Biblioteca: <b>https:\/\/biblioteca\.esg\.emfaa\.gov\.ao:10443\/painel\/<\/b>/)
    const b = await amb.http().get('/certificado/preparar-computador.bat').expect(200)
    const bat = b.text ?? b.body.toString()
    assert.match(bat, /echo MIIBozCCAUmgAwIBAgIQBibli/)
    assert.match(bat, /echo 10\.1\.2\.3 biblioteca\.esg\.emfaa\.gov\.ao # esg-biblioteca/)
    assert.match(bat, /URL=https:\/\/biblioteca\.esg\.emfaa\.gov\.ao:10443\/painel\//)
    assert.doesNotMatch(bat, /del\r\n|x" & del/)
    // os nomes com acentos vão sem eles no .bat (a página de código do Windows estragava-os)
    fs.writeFileSync(path.join(pasta, 'esg-ciberseguranca-raiz.crt'), PEM)
    fs.writeFileSync(path.join(pasta, 'esg-ciberseguranca.txt'), 'Sistema de Cibersegurança\nciberseguranca.esg.emfaa.gov.ao\nhttps://ciberseguranca.esg.emfaa.gov.ao:11443/painel/\n')
    const b2 = await amb.http().get('/certificado/preparar-computador.bat').expect(200)
    const bat2 = b2.text ?? b2.body.toString()
    assert.match(bat2, /Desktop\\Sistema de Ciberseguranca\.url" echo URL=https:\/\/ciberseguranca/)
    assert.doesNotMatch(bat2, /[^\r\n\t -~]/)
    for (const f of ['esg-ciberseguranca-raiz.crt', 'esg-ciberseguranca.txt']) fs.rmSync(path.join(pasta, f))
    for (const f of ['esg-biblioteca-raiz.crt', 'esg-biblioteca.txt', 'esg-site-raiz.crt', 'esg-site.txt']) fs.rmSync(path.join(pasta, f))
  })

  it('sem certificado: a página diz que não há, os ficheiros dão 404', async () => {
    fs.rmSync(crt)
    assert.match((await amb.http().get('/certificado').expect(200)).text, /não tem certificado/)
    await amb.http().get('/certificado/esg-pessoal-raiz.crt').expect(404)
  })

  it('por omissão a verificação em dois passos não é exigida', async () => {
    const adm = amb.com(await amb.entrar())
    const eu = (await adm.get('/api/eu').expect(200)).body
    assert.equal(eu.deveAtivar2fa, false)
    // retirada em todos os sistemas: nem a opção aparece na conta
    assert.equal(eu.doisFatoresDisponivel, false)
    await adm.get('/api/pessoas').expect(200)
  })

  it('quem a tinha ligado entra só com a palavra-passe (o código já não se pede)', async () => {
    const bd = amb.contentor.bd
    const u = await bd.utilizador.findFirst({ where: { papel: 'administrador' } })
    await bd.doisFatores.upsert({ where: { utilizadorId: u.id }, create: { utilizadorId: u.id, segredo: 'SEGREDOTESTE', ativo: true }, update: { ativo: true } })
    const adm = amb.com(await amb.entrar())
    await adm.get('/api/pessoas').expect(200)
  })
})
