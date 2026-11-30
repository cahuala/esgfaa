import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { abreviaturaDoPosto, nomeDoPosto } from '../dominio/pessoal/hierarquia.js'
import { HABILITACOES } from '../dominio/pessoal/ficha.js'
import { exigir } from './sessao.js'
import { assinar } from './sincronizacao.js'
import { ASSINANTES } from './assinantes.js'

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
// quem lê a ficha para outro sistema: só consulta (não altera nada)
const LEITOR = { id: null, nome: 'Consulta de outro sistema', papel: 'consulta' }
/*
  A ficha para a Biblioteca (decisão da Escola): o mesmo aspecto da ficha do Pessoal, com os separadores
  Identificação, Militar, Formação e Carreira — sem o BI, a morada, os pais, o bancário, os familiares, a disciplina,
  a saúde (aptidão) e o processo individual. Lista fechada: um campo novo na ficha não sai sem se acrescentar aqui.
*/
const CAMPOS_FICHA = ['id', 'nome', 'nomeGuerra', 'nip', 'numeroAgente', 'tipo', 'vinculoNome', 'postoNome', 'postoExterno', 'ramoNome', 'unidadeOrigem', 'origem',
  'paisNascimento', 'nacionalidade', 'dataNascimento', 'idade', 'funcaoActual', 'dataCargo', 'dataEntradaEscola', 'dataSaidaEscola', 'ativo', 'especialidade', 'areaFormacao',
  'habilitacaoNome', 'fps', 'fpsNome', 'quadroNome', 'categoriaNome', 'estadoNome', 'situacaoNome', 'situacaoArtigo', 'carreiraNome', 'categoriaCivil', 'vinculoCivilNome',
  'nivelCategoria', 'dataCategoria', 'dataAdmissao', 'dataIngresso', 'dataIngressoQP', 'dataAntiguidadePosto', 'tempoNoPosto', 'tempoServico', 'localIncorporacao',
  'voluntario', 'tipoDocenteNome', 'categoriaDocente', 'docente', 'promocao', 'progressao', 'reservaReforma']
const escolher = (o, ks) => Object.fromEntries(ks.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]))

const camposDe = (p) => ({
  telefone: p.telefone ?? '', genero: p.genero ?? '', dataNascimento: p.dataNascimento ? new Date(p.dataNascimento).toISOString().slice(0, 10) : '',
  naturalidade: p.naturalidade ?? '', provincia: p.provincia ?? '', nacionalidade: p.nacionalidade ?? '',
  habilitacao: HABILITACOES[p.habilitacao] ?? '', areaFormacao: (p.areaFormacao ?? '').slice(0, 120),
  // a função: a escrita na ficha ou, nos efectivos da Escola, o cargo que ocupam na orgânica
  funcaoActual: (p.funcaoActual || p.cargo?.nome || '').slice(0, 120), especialidade: p.especialidade ?? '',
})
// o efectivo e os militares agregados (estão na Escola, à espera da nomeação)
const efectivoDa = (p) => ['funcionario', 'agregado'].includes(p.vinculo) || (p.outrosVinculos ?? []).includes('funcionario')

export class ServicoConsultaFichas {
  constructor({ bd, auditoria, config, pessoas = null, enviar = fetch, agora = () => new Date() }) {
    Object.assign(this, { bd, auditoria, config, pessoas, enviar, agora })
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

  // a ficha de uma pessoa para a Biblioteca (só os separadores autorizados; nada se guarda do outro lado)
  async ficha(pessoaId, sistema = '', ip = '') {
    const f = await this.pessoas.perfil(LEITOR, Number(pessoaId))
    const ficha = {
      ...escolher(f, CAMPOS_FICHA), unidadeNome: f.unidade?.nome ?? '', cargoNome: f.cargo?.nome ?? '', temFoto: Boolean(f.fotoId),
      cursos: (f.cursos ?? []).map((c) => escolher(c, ['id', 'nome', 'tipo', 'local', 'inicio', 'fim', 'aproveitamento', 'classificacao'])),
      graduacoes: (f.graduacoes ?? []).map((g) => escolher(g, ['id', 'posto', 'postoNome', 'motivo', 'inicio', 'fim', 'ativa'])),
      anosAcademicos: (f.anosAcademicos ?? []).map((a) => escolher(a, ['anoLetivo', 'papel', 'curso', 'concluido'])),
    }
    await this.auditoria.registar(SISTEMA, 'consulta_ficha', sistema || 'outro sistema', { pessoaId: Number(pessoaId), nome: f.nome }, ip)
    return ficha
  }

  // a fotografia (o ficheiro, para mostrar na ficha; o outro sistema não a guarda)
  async foto(pessoaId) {
    const nome = await this.pessoas.fotoDe(LEITOR, Number(pessoaId))
    if (!nome) return null
    return fs.promises.readFile(path.join(this.config.pastaFotos, path.basename(nome))).catch(() => null)
  }

  /*
    O efectivo da Escola para os outros sistemas criarem os seus utilizadores a partir dele (a Gestão Escolar, a Gestão
    do Site, a Biblioteca, a Cibersegurança): só a identificação (nome, NIP ou n.º de agente, posto, unidade, cargo,
    e-mail da Escola) e a impressão do NIP (militares) ou do BI (civis) com a chave partilhada — com ela a pessoa
    entra nesse sistema pelo NIP ou pelo BI sem que o BI saia daqui. Fica na auditoria.
  */
  async efectivoParaUtilizadores(sistema = '', ip = '') {
    const chave = this.config.portal?.chave
    const hmac = (t) => crypto.createHmac('sha256', String(chave)).update(t).digest('hex')
    const ps = await this.bd.pessoa.findMany({
      where: { ativo: true, OR: [{ vinculo: { in: ['funcionario', 'agregado'] } }, { outrosVinculos: { has: 'funcionario' } }] },
      select: { id: true, nome: true, nip: true, numeroAgente: true, bi: true, posto: true, ramo: true, tipo: true, vinculo: true, outrosVinculos: true, email: true, fotoId: true, unidade: { select: { nome: true } }, cargo: { select: { nome: true } } },
      orderBy: { nome: 'asc' },
    })
    // o Comandante: quem ocupa o cargo de Comandante (o das assinaturas, ou o do quadro orgânico pelo nome)
    const guardado = (await this.bd.definicao.findUnique({ where: { chave: 'assinaturas' } }).catch(() => null))?.valor?.comandante ?? {}
    const cargoCmd = guardado.cargoId ? await this.bd.cargo.findUnique({ where: { id: guardado.cargoId } }) : (await this.bd.cargo.findMany({ select: { id: true, nome: true } })).find((c) => ASSINANTES.comandante.cargo.test(c.nome))
    const comandanteId = cargoCmd ? (await this.bd.pessoa.findFirst({ where: { cargoId: cargoCmd.id, ativo: true }, orderBy: [{ dataCargo: 'desc' }, { id: 'asc' }], select: { id: true } }))?.id : null
    const efectivo = ps.filter(efectivoDa).map((p) => {
      const nip = String(p.nip ?? '').trim()
      const bi = String(p.bi ?? '').trim().toUpperCase()
      const pelo = p.tipo === 'militar' && /^[0-9]{5,12}$/.test(nip) ? { entraCom: 'NIP', impressao: hmac(`nip:${nip}`) }
        : /^[0-9]{9}[A-Z]{2}[0-9]{3}$/.test(bi) ? { entraCom: 'BI', impressao: hmac(`bi:${bi}`) }
          : /^[0-9]{5,12}$/.test(nip) ? { entraCom: 'NIP', impressao: hmac(`nip:${nip}`) } : { entraCom: '', impressao: '' }
      return {
        ref: `pessoal-${p.id}`, nome: p.nome, nip: p.nip || p.numeroAgente || '', posto: p.posto ? nomeDoPosto(p.posto, p.ramo) : '',
        tipo: p.tipo === 'civil' ? 'civil' : 'militar', agregado: p.vinculo === 'agregado', comandante: p.id === comandanteId, unidade: p.unidade?.nome ?? '', cargo: p.cargo?.nome ?? '', email: p.email ?? '', temFoto: Boolean(p.fotoId), postoAbreviatura: p.posto ? abreviaturaDoPosto(p.posto, p.ramo) : '', ...pelo,
      }
    })
    await this.auditoria.registar({ email: `sistema:${sistema || 'outro'}`, nome: sistema || 'outro sistema' }, 'consultar_fichas', `lista do efectivo para utilizadores (${efectivo.length})`, { sistema }, ip).catch(() => {})
    return { efectivo }
  }

  // o efectivo da Escola para a Biblioteca (só quando mudou): ref, nome, NIP, posto, unidade, militar/civil, se está
  async enviarEfectivo() {
    if (!this.bibliotecaLigada) return { enviado: false, ligada: false }
    const ps = await this.bd.pessoa.findMany({
      where: { OR: [{ vinculo: { in: ['funcionario', 'agregado'] } }, { outrosVinculos: { has: 'funcionario' } }] },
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
