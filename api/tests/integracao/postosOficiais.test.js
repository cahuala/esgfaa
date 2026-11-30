import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { criarAmbiente } from '../apoio/ambiente.js'
import { corrigirPostos } from '../../scripts/carregar-inicial.js'
import { postoOficial } from '../../src/dominio/academico/pessoas/postos.js'

/*
  Os postos dos estudantes escritos como na lei: as listas e as pautas do arquivo trazem-nos abreviados ou mal escritos
  («T. Coronel», «BRIGA», «Sup-Chefe»…); as contas ficam com o posto oficial (na Polícia, com o equivalente das FAA).
*/
describe('Postos oficiais nas contas da Gestão Escolar', () => {
  let amb, adm
  before(async () => {
    amb = await criarAmbiente()
    adm = amb.com(await amb.entrar())
    const cursos = await amb.contentor.repositorios.conteudos.listar('cursos')
    if (!cursos.some((c) => c.dados?.sigla === 'CSCD')) await amb.contentor.repositorios.conteudos.semear([{ colecao: 'cursos', id: 'cscd-postos', dados: { nome: 'Curso Superior de Comando e Direcção', sigla: 'CSCD' }, ordem: 1 }])
  })
  after(() => amb.fechar())

  it('as formas abreviadas das pautas passam ao posto oficial', () => {
    assert.equal(postoOficial('T. Coronel').posto, 'Tenente-Coronel')
    assert.equal(postoOficial('BRIGA').posto, 'Brigadeiro')
    assert.equal(postoOficial('Birgadeiro').posto, 'Brigadeiro')
    assert.equal(postoOficial('coronel', 'MGA').posto, 'Capitão-de-Mar-e-Guerra')
    assert.deepEqual(postoOficial('Sup-Chefe'), { posto: 'Superintendente-Chefe', postoEquivalente: 'Coronel' })
    assert.deepEqual(postoOficial('Colonel'), { posto: 'Colonel', postoEquivalente: 'Coronel' })
  })

  it('o arranque do ano põe o posto da lista na conta nova (e na que não o tinha)', async () => {
    await adm.post('/api/admin/academico/arquivo/arrancar').send({ anoLetivo: '2026/2027', simular: false, cadeiras: [], turmas: [{ sigla: 'CSCD', edicao: 40, modelo: 'cscd-2026', estudantes: [{ nip: 'PST001', nome: 'Estudante Com Posto Abreviado', posto: 'T. Coronel', ramo: 'EXE' }, { nip: 'PST002', nome: 'Estudante Da Marinha', posto: 'coronel', ramo: 'MGA' }] }] }).expect(200)
    const contas = await amb.contentor.prisma.contaPortal.findMany({ where: { nome: { in: ['Estudante Com Posto Abreviado', 'Estudante Da Marinha'] } } })
    assert.deepEqual(contas.map((c) => c.dados.posto).sort(), ['Capitão-de-Mar-e-Guerra', 'Tenente-Coronel'])
  })

  it('as contas antigas ficam com o posto oficial; o estrangeiro fica como estava', async () => {
    const p = amb.contentor.prisma
    const base = await p.contaPortal.findFirst({ where: { nome: 'Estudante Com Posto Abreviado' } })
    await p.contaPortal.update({ where: { id: base.id }, data: { dados: { ...base.dados, posto: 'BRIGA' } } })
    const outra = await p.contaPortal.findFirst({ where: { nome: 'Estudante Da Marinha' } })
    await p.contaPortal.update({ where: { id: outra.id }, data: { dados: { ...outra.dados, posto: 'Captain', ramo: '' } } })
    const r = (await corrigirPostos(p)).join('\n')
    assert.equal((await p.contaPortal.findUnique({ where: { id: base.id } })).dados.posto, 'Brigadeiro', r)
    const est = (await p.contaPortal.findUnique({ where: { id: outra.id } })).dados
    assert.deepEqual([est.posto, est.postoEquivalente], ['Captain', 'Capitão'])
    assert.match(r, /BRIGA → Brigadeiro/)
    // repetir não muda mais nada
    assert.doesNotMatch((await corrigirPostos(p)).join('\n'), /→/)
  })
})
