import { describe, it, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { criarAmbiente } from '../apoio/ambiente.js'
import { carregarBiblioteca } from '../../scripts/carregar-biblioteca.js'

// o acervo da biblioteca no pendrive: os livros na estante e os digitais (com o PDF), sem repetir
describe('carga do acervo da biblioteca', () => {
  let amb
  after(() => amb?.fechar())
  it('cria as obras da estante com os exemplares e as digitais com o PDF; a segunda vez não repete', async () => {
    amb = await criarAmbiente()
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'acervo-'))
    fs.mkdirSync(path.join(pasta, 'digitais'))
    const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
    fs.writeFileSync(path.join(pasta, 'digitais', '001.pdf'), PDF)
    fs.writeFileSync(path.join(pasta, 'digitais', '002.pdf'), PDF)
    fs.writeFileSync(path.join(pasta, 'estante.json'), JSON.stringify({ obras: [
      { titulo: 'Da Guerra', autores: ['Carl von Clausewitz'], exemplares: 2, assuntos: ['Guerras'], tipo: 'livro' },
      { titulo: 'Dicionário de Estratégia', autores: ['Vários'], exemplares: 1, assuntos: ['Dicionário'], tipo: 'dicionario' },
    ] }))
    fs.writeFileSync(path.join(pasta, 'digitais.json'), JSON.stringify({ obras: [
      { ficheiro: '001.pdf', nomeOriginal: 'Umberto_Eco_-_Como_se_faz_uma_tese.pdf', titulo: 'Como se Faz uma Tese', autores: ['Umberto Eco'], assuntos: ['Metodologia da investigação'] },
      { ficheiro: '002.pdf', nomeOriginal: 'da-guerra.pdf', titulo: 'Da Guerra', autores: ['Carl von Clausewitz'], assuntos: ['Guerras'] },
    ] }))
    const r1 = (await carregarBiblioteca(amb.contentor, pasta)).join('\n')
    assert.match(r1, /2 obra\(s\) nova\(s\) com 3 exemplar\(es\)/)
    assert.match(r1, /1 obra\(s\) nova\(s\) com o PDF; 1 obra\(s\) da estante ganharam o PDF/)
    const obras = await amb.contentor.repositorios.biblioteca.listarObras()
    assert.equal(obras.length, 3)
    assert.ok(obras.find((o) => o.titulo === 'Da Guerra').ficheiroId, 'a obra da estante ganhou o PDF')
    assert.equal(obras.find((o) => o.titulo === 'Da Guerra').exemplares.length, 2)
    assert.ok(obras.find((o) => o.titulo === 'Como se Faz uma Tese').ficheiroId)
    const r2 = (await carregarBiblioteca(amb.contentor, pasta)).join('\n')
    assert.match(r2, /0 obra\(s\) nova\(s\) com 0 exemplar\(es\); 2 já estavam/)
    assert.match(r2, /2 já tinham a versão digital/)
    assert.equal((await amb.contentor.repositorios.biblioteca.listarObras()).length, 3)
    fs.rmSync(pasta, { recursive: true, force: true })
  })
})
