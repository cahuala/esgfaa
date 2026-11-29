import crypto from 'node:crypto'
import { nomeDoPosto } from '../dominio/pessoal/hierarquia.js'
import { HABILITACOES } from '../dominio/pessoal/ficha.js'
import { exigir } from './sessao.js'
import { assinar } from './sincronizacao.js'

/*
  Só o Sistema de Pessoal guarda os dados pessoais (decisão da Escola). Os outros sistemas da rede interna guardam
  só a identificação (nome, NIP, posto, ramo, unidade) e, quando precisam do resto, perguntam aqui:
  - consultas da ficha: a Gestão Escolar (a ficha do estudante ou docente, as listas que levam o telefone, a
    habilitação ou a função) e a Biblioteca (a ficha do leitor) pedem os dados de uma ou mais pessoas, num pedido
    assinado com a chave partilhada; cada consulta fica na auditoria (que sistema, quantas pessoas);
  - o efectivo da Escola vai para a Biblioteca (só a identificação e se ainda está na Escola): os leitores do
    pessoal da Escola deixam de se registar à mão e quem sai fica bloqueado para novos empréstimos;
  - o «nada consta» da Biblioteca: antes da saída de alguém, os livros que ainda tem.
*/
export const CAMPOS_CONSULTA = ['telefone', 'genero', 'dataNascimento', 'naturalidade', 'provincia', 'nacionalidade', 'habilitacao', 'areaFormacao', 'funcaoActual', 'especialidade']
const SISTEMA = { nome: 'Sistema de Gestão de Pessoal (integração)', papel: 'sistema', id: null }

const camposDe = (p) => ({
  telefone: p.telefone ?? '', genero: p.genero ?? '', dataNascimento: p.dataNascimento ? new Date(p.dataNascimento).toISOString().slice(0, 10) : '',
  naturalidade: p.naturalidade ?? '', provincia: p.provincia ?? '', nacionalidade: p.nacionalidade ?? '',
  habilitacao: HABILITACOES[p.habilitacao] ?? '', areaFormacao: (p.areaFormacao ?? '').slice(0, 120),
  // a função: a escrita na ficha ou, nos efectivos da Escola, o cargo que ocupam na orgânica
  funcaoActual: (p.funcaoActual || p.cargo?.nome || '').slice(0, 120), especialidade: p.especialidade ?? '',
})
const efectivoDa = (p) => p.vinculo === 'funcionario' || (p.outrosVinculos ?? []).includes('funcionario')

export class ServicoConsultaFichas {
  constructor({ bd, auditoria, config, enviar = fetch, agora = () => new Date() }) {
    Object.assign(this, { bd, auditoria, config, enviar, agora })
    this.ultimoEfectivo = ''
  }

  get bibliotecaLigada() { return Boolean(this.config.biblioteca?.url && this.config.biblioteca.chave) }

  // um pedido de outro sistema: { contaIds } (contas do portal, pela sincronização) ou { pessoaIds } (o efectivo)
  async fichas({ contaIds = [], pessoaIds = [] }, sistema = '', ip = '') {
    const select = { id: true, telefone: true, genero: true, dataNascimento: true, naturalidade: true, provincia: true, nacionalidade: true, habilitacao: true, areaFormacao: true, funcaoActual: true, especialidade: true, cargo: { select: { nome: true } } }
    const porConta = {}
    if (contaIds.length) {
      const ss = await this.bd.sincronizacao.findMany({ where: { contaPortalId: { in: contaIds } }, select: { contaPortalId: true, pessoa: { select } } })
      for (const s of ss) porConta[s.contaPortalId] = camposDe(s.pessoa)
    }
    const porPessoa = {}
    if (pessoaIds.length) {
      for (const p of await this.bd.pessoa.findMany({ where: { id: { in: pessoaIds } }, select })) porPessoa[p.id] = camposDe(p)
    }
    const n = Object.keys(porConta).length + Object.keys(porPessoa).length
    await this.auditoria.registar(SISTEMA, 'consulta_fichas', sistema || 'outro sistema', { pessoas: n, contas: contaIds.length, efectivos: pessoaIds.length }, ip)
    return { porConta, porPessoa }
  }

  // o efectivo da Escola para a Biblioteca (só quando mudou): ref, nome, NIP, posto, unidade, militar/civil, se está
  async enviarEfectivo() {
    if (!this.bibliotecaLigada) return { enviado: false, ligada: false }
    const ps = await this.bd.pessoa.findMany({
      where: { OR: [{ vinculo: 'funcionario' }, { outrosVinculos: { has: 'funcionario' } }] },
      select: { id: true, nome: true, nip: true, numeroAgente: true, posto: true, ramo: true, tipo: true, ativo: true, vinculo: true, outrosVinculos: true, unidade: { select: { nome: true } } },
      orderBy: { id: 'asc' },
    })
    const efectivos = ps.filter(efectivoDa).map((p) => ({
      ref: `pessoal-${p.id}`, nome: p.nome, nip: p.nip || p.numeroAgente || '', posto: p.posto ? nomeDoPosto(p.posto, p.ramo) : '',
      tipo: p.tipo === 'civil' ? 'civil' : 'militar', unidade: p.unidade?.nome ?? '', ativo: p.ativo,
    }))
    const corpo = JSON.stringify({ efectivos })
    const resumo = crypto.createHash('sha256').update(corpo).digest('hex')
    if (resumo === this.ultimoEfectivo) return { enviado: false, igual: true }
    const r = await this.#pedir('/api/integracao/pessoal/efectivos', corpo, 60_000)
    if (r.ok) this.ultimoEfectivo = resumo
    return { enviado: r.ok, ...(r.ok ? r.dados : { erro: r.erro }) }
  }

  // «nada consta» da Biblioteca para uma pessoa: os livros que ainda tem (ou o aviso de que não se pôde saber)
  async nadaConsta(u, pessoaId) {
    exigir(u, 'ver')
    const id = Number(pessoaId)
    if (!this.bibliotecaLigada) return { ligada: false }
    const s = await this.bd.sincronizacao.findUnique({ where: { pessoaId: id }, select: { contaPortalId: true } })
    const r = await this.#pedir('/api/integracao/pessoal/pendencias', JSON.stringify({ refs: [`pessoal-${id}`], contaIds: s?.contaPortalId ? [s.contaPortalId] : [] }), 8_000)
    if (!r.ok) return { ligada: true, erro: r.erro }
    return { ligada: true, livros: r.dados.livros ?? [] }
  }

  async #pedir(caminho, corpo, tempo) {
    const data = String(Math.floor(this.agora().getTime() / 1000))
    try {
      const r = await this.enviar(`${this.config.biblioteca.url}${caminho}`, {
        method: 'POST', body: corpo, signal: AbortSignal.timeout(tempo),
        headers: { 'Content-Type': 'application/json', 'X-Pessoal-Data': data, 'X-Pessoal-Assinatura': assinar(this.config.biblioteca.chave, data, corpo) },
      })
      const dados = await r.json().catch(() => ({}))
      return r.ok ? { ok: true, dados } : { ok: false, erro: dados.erro || `A Biblioteca respondeu ${r.status}.` }
    } catch (e) {
      return { ok: false, erro: `Sem ligação à Biblioteca: ${e.message}` }
    }
  }
}
