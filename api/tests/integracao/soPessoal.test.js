import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { criarAmbiente } from '../apoio/ambiente.js'
import { soIdentificacao } from '../../src/infraestrutura/bd/soIdentificacao.js'

/*
  Só o Sistema de Pessoal guarda os dados pessoais: a Gestão Escolar e a Biblioteca ficam com a identificação e
  consultam o resto ao vivo; o efectivo da Escola chega à Biblioteca; o «nada consta» antes da saída e dos diplomas.
*/
const CHAVE = 'chave-partilhada-com-o-pessoal-de-32-caracteres-ou-mais'
const assinar = (data, corpo) => crypto.createHmac('sha256', CHAVE).update(`${data}.${corpo}`).digest('hex')
const agora = () => String(Math.floor(Date.now() / 1000))

describe('só o Pessoal guarda os dados pessoais', () => {
  let amb
  const consultas = []
  const fichasPessoal = {
    ligada: true,
    porContas: async (ids) => { consultas.push(['conta', ids]); return { ligada: true, erro: null, dados: Object.fromEntries(ids.map((id) => [id, { telefone: '923 000 999', naturalidade: 'Huambo' }])) } },
    porPessoas: async (ids) => { consultas.push(['pessoa', ids]); return { ligada: true, erro: null, dados: Object.fromEntries(ids.map((id) => [id, { telefone: '912 000 111', dataNascimento: '1980-01-01' }])) } },
    ficha: async (pessoaId) => ({ id: Number(pessoaId), nome: 'Capitão Efectivo Teste', postoNome: 'Capitão', tipo: 'militar', temFoto: false, cursos: [] }),
    foto: async () => null,
    async completarContas(contas) { const r = await this.porContas(contas.map((c) => c.id)); for (const c of contas) c.dados = { ...(c.dados ?? {}), ...r.dados[c.id] }; return { ligada: true, erro: null } },
  }
  const pedir = (caminho, obj) => {
    const corpo = JSON.stringify(obj)
    const data = agora()
    return amb.http().post(`/api/integracao/pessoal/${caminho}`).set('Content-Type', 'application/json').set('X-Pessoal-Data', data).set('X-Pessoal-Assinatura', assinar(data, corpo)).send(corpo)
  }
  before(async () => { amb = await criarAmbiente({ env: { INTEGRACAO_CHAVE: CHAVE }, externos: { fichasPessoal } }) })
  after(() => amb.fechar())

  it('a conta guarda só a identificação; a ficha mostra o resto consultado no Pessoal', async () => {
    const r = await pedir('contas', { pessoas: [{ ref: 'pessoal-5', tipo: 'estudante', nome: 'Major Estudante Teste', email: 'major.teste@esgfaa.gov.ao', ativo: true, dados: { posto: 'Major', nip: 'NIP55', telefone: '923 111 000', naturalidade: 'Luanda', habilitacao: 'Licenciatura' } }] }).expect(200)
    const id = r.body.resultados[0].contaId
    const conta = await amb.contentor.repositorios.contasPortal.porId(id)
    assert.deepEqual([conta.dados.posto, conta.dados.nip, conta.dados.telefone, conta.dados.naturalidade, conta.dados.habilitacao], ['Major', 'NIP55', undefined, undefined, undefined])
    const adm = amb.com(await amb.entrar())
    const f = (await adm.get(`/api/admin/academico/contas/${id}/ficha`).expect(200)).body
    assert.deepEqual([f.dados.telefone, f.dados.naturalidade, f.consultaPessoal.ligada], ['923 000 999', 'Huambo', true])
    // continua sem os guardar
    assert.equal((await amb.contentor.repositorios.contasPortal.porId(id)).dados.telefone, undefined)
  })

  it('no arranque, as contas antigas perdem os dados pessoais copiados', async () => {
    const c = await amb.contentor.prisma.contaPortal.create({ data: { tipo: 'docente', numero: 'D-ANTIGO', nome: 'Docente Antigo', email: 'antigo@esgfaa.gov.ao', senha: 'x', dados: { posto: 'Coronel', pessoalRef: 'pessoal-9', telefone: '923', dataNascimento: '1970-01-01' } } })
    assert.ok((await soIdentificacao(amb.contentor.prisma)) >= 1)
    assert.deepEqual((await amb.contentor.prisma.contaPortal.findUnique({ where: { id: c.id } })).dados, { posto: 'Coronel', pessoalRef: 'pessoal-9' })
  })

  it('o efectivo do Pessoal chega à Biblioteca (sem dados pessoais); quem sai fica inactivo; «nada consta»', async () => {
    const ef = (ativo) => ({ ref: 'pessoal-700', nome: 'Capitão Efectivo Teste', nip: 'NIP700', posto: 'Capitão', tipo: 'militar', unidade: 'Repartição de Pessoal e Quadros', ativo })
    assert.equal((await pedir('efectivos', { efectivos: [ef(true)] }).expect(200)).body.novos, 1)
    const l = await amb.contentor.repositorios.bibliotecaLeitura.leitorPorRef('pessoal-700')
    assert.deepEqual([l.tipo, l.posto, l.documento, l.contacto, l.ativo], ['efectivo', 'Capitão', '', '', true])
    // a ficha do leitor consulta o Pessoal
    const adm = amb.com(await amb.entrar())
    const fl = (await adm.get(`/api/admin/biblioteca/leitores/${l.id}?externo=1`).expect(200)).body
    assert.deepEqual([fl.doPessoal, fl.fichaPessoal.dados.telefone], [true, '912 000 111'])
    assert.ok(consultas.some(([t, ids]) => t === 'pessoa' && ids.includes(700)))
    // a ficha igual à do Pessoal (os separadores autorizados), consultada ao vivo
    const ficha = (await adm.get(`/api/admin/biblioteca/leitores-biblioteca/${l.id}/ficha`).expect(200)).body
    assert.deepEqual([ficha.ficha.postoNome, ficha.leitor.numero], ['Capitão', l.numero])
    assert.equal((await adm.get(`/api/admin/biblioteca/leitores-biblioteca/${l.id}/foto`)).status, 404)
    // repetir não cria outro; sair da Escola desactiva
    assert.equal((await pedir('efectivos', { efectivos: [ef(true)] }).expect(200)).body.novos, 0)
    await pedir('efectivos', { efectivos: [ef(false)] }).expect(200)
    assert.equal((await amb.contentor.repositorios.bibliotecaLeitura.leitorPorRef('pessoal-700')).ativo, false)
    const nc = (await pedir('pendencias', { refs: ['pessoal-700'] }).expect(200)).body
    assert.deepEqual(nc.livros, [])
    // sem assinatura: recusa
    assert.equal((await amb.http().post('/api/integracao/pessoal/efectivos').set('Content-Type', 'application/json').send('{"efectivos":[]}')).status, 401)
  })
})
