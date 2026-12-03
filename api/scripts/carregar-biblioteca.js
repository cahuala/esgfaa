#!/usr/bin/env node
/*
  Carga do acervo da biblioteca, na instalação e em cada actualização do Sistema de Biblioteca (não repete nada):
    - estante.json   os livros na estante (de instalador/conversores/acervo-biblioteca.mjs): cada obra com os seus
                     exemplares; uma obra que já está no catálogo (o mesmo ISBN, ou o mesmo título, ano e autor) fica;
    - digitais.json  os livros digitais, com os PDF em digitais/: a obra nova entra com a versão digital; se já está no
                     catálogo sem versão digital (o mesmo título), ganha o PDF; se já a tem, fica como está.
  As obras ficam só na biblioteca: para aparecerem no portal, o bibliotecário pede e o Comandante autoriza.
    node --env-file=<config> scripts/carregar-biblioteca.js <pasta CARREGAR-BIBLIOTECA> [relatorio.txt]
*/
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const INSTALACAO = { id: null, nome: 'Instalação (acervo da biblioteca)', papel: 'administrador', pode: () => true, exigir: () => {} }
const sem = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export async function carregarBiblioteca(contentor, pasta) {
  const linhas = [`Carga do acervo da biblioteca — ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, '']
  const ctx = { actor: INSTALACAO, ip: null, agente: 'instalador' }
  const { catalogo } = contentor.servicos.biblioteca
  const ler = (f) => (fs.existsSync(path.join(pasta, f)) ? JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')) : null)

  // ---------- os livros na estante ----------
  const estante = ler('estante.json')
  if (estante) {
    try {
      const r = await catalogo.importar(ctx, {
        simular: false,
        linhas: (estante.obras ?? []).map((o) => ({ titulo: o.titulo, autores: (o.autores ?? []).join('; '), exemplares: o.exemplares ?? 1, assuntos: (o.assuntos ?? []).join('; '), tipo: o.tipo ?? 'livro', localizacao: o.localizacao ?? '', aquisicao: 'outro' })),
      })
      linhas.push(`Livros na estante: ${r.novas} obra(s) nova(s) com ${r.exemplares} exemplar(es); ${r.existentes} já estavam no catálogo.`, ...r.erros.slice(0, 50).map((e) => `   ${e}`), '')
    } catch (e) {
      linhas.push(`Livros na estante: ERRO — ${e.message}`, '')
    }
  }

  // ---------- os livros digitais ----------
  const digitais = ler('digitais.json')
  if (digitais) {
    const priv = contentor.privados
    const repo = contentor.repositorios.biblioteca
    const porTitulo = new Map((await repo.listarObras()).map((o) => [sem(o.titulo), o]))
    const conta = { novas: 0, comPdf: 0, jaTinham: 0, erros: [] }
    // o PDF vai para a pasta privada com um nome novo (como os que chegam pelo painel)
    const copiar = (d) => {
      const origem = path.join(pasta, 'digitais', d.ficheiro)
      const destino = path.join(priv.pastaDoMes(), priv.nomeNovo('application/pdf'))
      fs.copyFileSync(origem, destino)
      return { caminho: destino, nome: d.nomeOriginal || d.ficheiro, tipo: 'application/pdf', tamanho: fs.statSync(destino).size }
    }
    for (const d of digitais.obras ?? []) {
      try {
        const ja = porTitulo.get(sem(d.titulo))
        if (ja?.ficheiroId) { conta.jaTinham++; continue }
        const f = copiar(d)
        if (ja) {
          // a obra já está (na estante): ganha a versão digital
          if (!priv.confirmarTipo(f.caminho, f.tipo)) { priv.apagar(f.caminho); throw new Error('não é um PDF') }
          const id = f.caminho.split(/[\\/]/).pop().split('.')[0]
          await contentor.repositorios.academico.criarFicheiro({ id, caminho: priv.relativo(f.caminho), nome: f.nome, tipo: f.tipo, tamanho: f.tamanho })
          await contentor.prisma.obra.update({ where: { id: ja.id }, data: { ficheiroId: id } })
          conta.comPdf++
          continue
        }
        const o = await catalogo.criar(ctx, { tipo: d.tipo ?? 'livro', titulo: d.titulo, autores: d.autores ?? [], assuntos: d.assuntos ?? [], ano: d.ano ?? null, idioma: d.idioma ?? 'pt', edicao: d.edicao ?? '', acesso: 'todos', aquisicao: 'outro' }, f)
        porTitulo.set(sem(o.titulo), o)
        conta.novas++
      } catch (e) {
        conta.erros.push(`«${d.titulo}» (${d.nomeOriginal ?? d.ficheiro}): ${e.message}`)
      }
    }
    linhas.push(`Livros digitais: ${conta.novas} obra(s) nova(s) com o PDF; ${conta.comPdf} obra(s) da estante ganharam o PDF; ${conta.jaTinham} já tinham a versão digital.`, ...conta.erros.map((e) => `   ERRO ${e}`), '')
  }
  if (!estante && !digitais) linhas.push(`Sem acervo para carregar em ${pasta}.`)
  linhas.push('As obras ficam só na biblioteca. Para aparecerem no portal: na ficha da obra, «Pedir para publicar no portal» (o Comandante autoriza).')
  return linhas
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [pasta, relatorio] = process.argv.slice(2)
  if (!pasta || !fs.existsSync(pasta)) {
    console.log('Sem acervo da biblioteca para carregar.')
    process.exit(0)
  }
  const { criarConfig } = await import('../src/infraestrutura/config.js')
  const { criarContentor } = await import('../src/contentor.js')
  const contentor = criarContentor(criarConfig())
  let linhas
  try {
    linhas = await carregarBiblioteca(contentor, pasta)
  } finally {
    await contentor.fechar()
  }
  const texto = linhas.join('\n')
  console.log(texto)
  if (relatorio) fs.writeFileSync(relatorio, `\uFEFF${texto.replace(/\n/g, '\r\n')}\r\n`)
}
