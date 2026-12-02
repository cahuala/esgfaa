import { ErroDominio, conflito, invalido, naoEncontrado } from '../erros.js'
import { eDuplicado } from '../infraestrutura/bd.js'
import { CURSOS_PROMOCAO, ordenarAntiguidade, reservaEReforma, verificarPromocao } from '../dominio/pessoal/carreira.js'
import { verificarProgressaoCivil } from '../dominio/pessoal/civis.js'
import { EFECTIVIDADES, ESTADOS, POSTOS, SITUACOES, nomeDoPosto } from '../dominio/pessoal/hierarquia.js'
import { PROVINCIAS, SO_EFECTIVO, comDerivados, origemDe, tipoDocenteDe, problemaNaFicha, vinculosDe } from '../dominio/pessoal/ficha.js'
import { vencimentoDoPosto } from '../dominio/pessoal/tabelaSalarial.js'
import { remuneracaoDaCategoria } from '../dominio/pessoal/civis.js'
import { diasDeFerias, feriasAdicionais } from './planoFerias.js'
import { chaveCargo } from './tabelaSalarial.js'
import { nomeProprio } from './importacao.js'
import { pedirJson } from '../infraestrutura/https.js'
import { limiteDomiciliares, temDireitoDomiciliar } from '../dominio/pessoal/domiciliares.js'
import { exigir, pode } from './sessao.js'
import { comparadorHierarquico, ordenarPorHierarquia } from '../dominio/pessoal/ordem.js'
import { ordenarLinhas, posicoesUnidades } from './ordem.js'
import { CAMPOS_CIFRADOS } from '../infraestrutura/cifraDados.js'

// tipos de registo no histórico (os das propostas e os que se lançam à mão)
export const TIPOS_EVENTO = {
  registo: 'Registo no sistema',
  ingresso: 'Ingresso nas FAA',
  admissao: 'Admissão',
  promocao: 'Promoção',
  graduacao: 'Graduação',
  fim_graduacao: 'Fim de graduação',
  nomeacao: 'Nomeação',
  exoneracao: 'Exoneração',
  progressao: 'Progressão na carreira',
  despromocao: 'Despromoção',
  situacao: 'Mudança de situação',
  estado: 'Mudança de estado',
  curso: 'Nomeação para curso',
  colocacao: 'Colocação na Escola',
  transferencia: 'Transferência',
  louvor: 'Louvor',
  referencia_elogiosa: 'Referência elogiosa',
  condecoracao: 'Condecoração',
  punicao: 'Punição disciplinar',
  condenacao: 'Condenação criminal',
  saida: 'Saída da Escola',
  correcao: 'Correcção de dados',
  outro: 'Outro',
}
// à mão: também o histórico de antes do sistema (promoções, nomeações…), que não muda o posto nem o cargo actuais
export const EVENTOS_MANUAIS = ['ingresso', 'admissao', 'promocao', 'graduacao', 'nomeacao', 'exoneracao', 'progressao', 'curso', 'colocacao', 'transferencia', 'louvor', 'referencia_elogiosa', 'condecoracao', 'punicao', 'condenacao', 'despromocao', 'outro']

const INCLUIR_LISTA = { unidade: { select: { nome: true } }, cargo: { select: { nome: true, funcao: true, postoRequerido: true } }, militarAlocado: { select: { nome: true, posto: true, ramo: true } }, cursos: { select: { chave: true, nome: true, aproveitamento: true, fim: true } }, eventos: { where: { tipo: 'despromocao' }, select: { tipo: true, data: true } }, graduacoes: { where: { ativa: true }, select: { posto: true, ativa: true, inicio: true } } }
// a lista resumida (a tabela do Pessoal) não leva os dados pessoais cifrados que a tabela não mostra (IBAN,
// vencimento, morada, pais…): menos para decifrar e enviar, e não saem do servidor sem ser precisos
const SO_NA_FICHA = CAMPOS_CIFRADOS.filter((c) => !['bi', 'telefone'].includes(c))
const vazioANulo = (v) => (v === '' ? null : v)
const CAMPOS_UNICOS = { nip: 'NIP', numeroAgente: 'número de agente', bi: 'bilhete de identidade', email: 'e-mail' }

// precisa de conta no portal: docentes e estudantes com e-mail
// o que o Comandante lê na Secretária digital
function resumoDocente(p) {
  const posto = p.posto ? `${nomeDoPosto(p.posto, p.ramo)} ` : ''
  const tipo = p.tipoDocente === 'efectivo' ? 'efectivo' : p.tipoDocente === 'colaborador' ? 'colaborador' : ''
  return `${posto}${p.nome}${tipo ? ` — docente ${tipo}` : ''}${p.categoriaDocente ? ` (${p.categoriaDocente})` : ''}${p.funcaoActual ? ` · ${p.funcaoActual}` : ''}`
}
// o docente novo à espera do despacho do Comandante ainda não vai para o portal
// também quem ainda não tem e-mail: a Gestão Escolar dá-lhe o e-mail de acesso (a mesma regra)
// também o docente à espera do despacho do Comandante (decisão da Escola, 30/11/2026: a fila leva sempre todos): chega à
// Gestão Escolar assinalado «por despachar»; a conta do portal continua a ser dada lá (ficha de acesso)
const vaiParaPortal = (p) => p.ativo && vinculosDe(p).some((v) => v === 'docente' || v === 'estudante')
const eDocente = (p) => vinculosDe(p).includes('docente')

export class ServicoPessoas {
  constructor({ bd, auditoria, config, tabelaSalarial, listas = null, despachos = null, enviar = pedirJson, agora = () => new Date() }) {
    Object.assign(this, { bd, auditoria, config, tabelaSalarial, listas, despachos, enviar, agora })
  }

  async #todas(where, { resumo = false } = {}) {
    return this.bd.pessoa.findMany({ where, include: INCLUIR_LISTA, ...(resumo ? { omit: Object.fromEntries(SO_NA_FICHA.map((c) => [c, true])) } : {}), orderBy: { nome: 'asc' } })
  }

  /*
    Lista com os filtros dos gráficos e das pesquisas. Os filtros que dependem de cálculos (categoria,
    elegíveis, faixa etária, reserva próxima) aplicam-se depois de calcular a ficha.
  */
  async listar(u, f = {}) {
    exigir(u, 'ver')
    const where = { ativo: f.ativo === 'nao' ? false : f.ativo === 'todos' ? undefined : true }
    for (const k of ['tipo', 'ramo', 'posto', 'fps', 'situacao', 'efectividade', 'estado', 'genero', 'provincia', 'habilitacao', 'carreiraCivil', 'categoriaCivil', 'vinculoCivil', 'quadroEspecial', 'estadoCivil']) if (f[k]) where[k] = f[k]
    if (f.cargoId) where.cargoId = f.cargoId === 'nenhum' ? null : Number(f.cargoId)
    // a unidade é uma árvore: filtrar por uma unidade inclui as suas subunidades
    if (f.unidadeId) where.unidadeId = f.unidadeId === 'nenhum' ? null : { in: await this.#comSubunidades(Number(f.unidadeId)) }
    // o vínculo conta também quando é uma das outras funções (o funcionário que também é docente)
    if (f.vinculo) where.OR = [{ vinculo: f.vinculo }, ...(f.vinculo === 'domiciliar' ? [] : [{ outrosVinculos: { has: f.vinculo } }])]
    // as empregadas domiciliares não são trabalhadores civis da Escola: só aparecem quando se pedem; os estudantes e os
    // docentes colaboradores (de fora) também, ou quando se pesquisa por texto (a pesquisa encontra toda a gente)
    // ids: as pessoas de um ano lectivo (docentes ou estudantes desse ano), seja qual for o vínculo de hoje
    if (f.ids) where.id = { in: f.ids }
    if (!f.vinculo) {
      if (f.q || f.ids) where.vinculo = { not: 'domiciliar' }
      else where.AND = [SO_EFECTIVO]
    }
    if (f.militarAlocadoId) where.militarAlocadoId = Number(f.militarAlocadoId)
    const hoje = this.agora()
    // campos=resumo: sem os dados pessoais que só a ficha e os documentos impressos precisam (SO_NA_FICHA)
    const resumo = f.campos === 'resumo'
    let lista = (await this.#todas(where, { resumo })).map((p) => comDerivados(p, hoje))
    if (resumo) for (const p of lista) for (const c of SO_NA_FICHA) delete p[c]
    if (f.grupo) lista = lista.filter((p) => p.grupo === f.grupo)
    if (f.categoria) lista = lista.filter((p) => p.categoria === f.categoria)
    if (f.elegivel) lista = lista.filter((p) => p.elegivelPromocao)
    if (f.graduado) lista = lista.filter((p) => p.graduacoes?.length)
    if (f.idade) {
      const [a, b] = f.idade.split('-').map(Number)
      lista = lista.filter((p) => p.idade !== null && p.idade >= a && p.idade <= (b || 200))
    }
    if (f.reservaAte) lista = lista.filter((p) => p.dataReserva && p.dataReserva <= `${f.reservaAte}-12-31`)
    if (f.semCargo) lista = lista.filter((p) => !p.cargoId)
    lista = await this.#pesquisaAvancada(lista, f, hoje)
    // a habilitação militar (Lista de Efectividade): o último curso concluído
    const habMilitar = (cursos = []) => cursos.filter((c) => c.fim).sort((x, y) => y.fim - x.fim)[0]?.nome ?? ''
    return ordenarPorHierarquia(lista.map(({ cursos, eventos, ...p }) => (void eventos, { ...p, habilitacaoMilitar: habMilitar(cursos) })), await posicoesUnidades(this.bd))
  }

  /*
    Pesquisa avançada (cruzamento dos dados): texto em qualquer campo, tempo no posto e de serviço, ano de
    ingresso, cursos que tem ou não tem, função do cargo, cargo de posto acima do seu, ficha incompleta,
    aniversários do mês e quem está hoje de licença, ausente (falta, hospital, detido) ou presente.
  */
  async #pesquisaAvancada(lista, f, hoje) {
    const sem = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const num = (v) => (v === undefined || v === '' ? null : Number(v))
    if (f.q) {
      const palavras = sem(f.q).split(/\s+/).filter(Boolean)
      const campos = ['nome', 'nomeGuerra', 'nip', 'numeroAgente', 'bi', 'postoNome', 'cargoNome', 'unidadeNome', 'especialidade', 'naturalidade', 'provincia', 'email', 'telefone', 'categoriaCivil', 'quadroNome']
      lista = lista.filter((p) => { const t = sem(campos.map((k) => p[k]).join(' ')); return palavras.every((w) => t.includes(w)) })
    }
    const entre = (v, a, b) => v !== null && v !== undefined && (a === null || v >= a) && (b === null || v <= b)
    const [tMin, tMax, sMin, sMax] = [num(f.tempoMin), num(f.tempoMax), num(f.servicoMin), num(f.servicoMax)]
    if (tMin !== null || tMax !== null) lista = lista.filter((p) => entre(p.tempoNoPosto ?? p.tempoNaCategoria, tMin, tMax))
    if (sMin !== null || sMax !== null) lista = lista.filter((p) => entre(p.tempoServico, sMin, sMax))
    const [iDe, iAte] = [num(f.ingressoDe), num(f.ingressoAte)]
    if (iDe !== null || iAte !== null) lista = lista.filter((p) => entre((p.dataIngresso || p.dataAdmissao) ? Number(String(p.dataIngresso || p.dataAdmissao).slice(0, 4)) : null, iDe, iAte))
    const temCurso = (p, t) => (p.cursos ?? []).some((c) => sem(`${c.nome} ${c.chave ?? ''}`).includes(sem(t)))
    if (f.curso) lista = lista.filter((p) => temCurso(p, f.curso))
    if (f.semCurso) lista = lista.filter((p) => !temCurso(p, f.semCurso))
    if (f.funcaoCargo) lista = lista.filter((p) => p.funcao === f.funcaoCargo)
    if (f.cargoAcima) lista = lista.filter((p) => p.tipo === 'militar' && p.cargoPostoRequerido && (POSTOS[p.cargoPostoRequerido]?.grau ?? 0) > (p.grau ?? 0))
    // sem unidade da ESG não é falta para quem vem de fora (estudantes e docentes de outras unidades, civis colaboradores)
    if (f.incompleta) lista = lista.filter((p) => !p.fotoId || !p.bi || !p.dataNascimento || !p.telefone || (!p.unidadeId && !['docente', 'estudante'].includes(p.vinculo)))
    if (f.mesNascimento) lista = lista.filter((p) => p.dataNascimento && Number(String(p.dataNascimento).slice(5, 7)) === Number(f.mesNascimento))
    if (f.hoje) {
      const d = new Date(hoje.toISOString().slice(0, 10))
      const [lic, aus] = await Promise.all([
        this.bd.licenca.findMany({ where: { inicio: { lte: d }, fim: { gte: d } }, select: { pessoaId: true } }),
        this.bd.ausencia.findMany({ where: { inicio: { lte: d }, OR: [{ fim: null }, { fim: { gte: d } }] }, select: { pessoaId: true } }),
      ])
      const deLicenca = new Set(lic.map((x) => x.pessoaId))
      const ausentes = new Set(aus.map((x) => x.pessoaId))
      lista = lista.filter((p) => (f.hoje === 'licenca' ? deLicenca.has(p.id) : f.hoje === 'ausente' ? ausentes.has(p.id) : !deLicenca.has(p.id) && !ausentes.has(p.id)))
    }
    return lista
  }

  async #comSubunidades(id) {
    const todas = await this.bd.unidade.findMany({ select: { id: true, paiId: true } })
    const ids = [id]
    for (let i = 0; i < ids.length; i++) for (const u of todas) if (u.paiId === ids[i] && !ids.includes(u.id)) ids.push(u.id)
    return ids
  }

  // ficha completa do militar ou do civil, com o histórico e o que a lei diz da sua carreira
  async perfil(u, id) {
    // cada um vê a sua própria ficha (o utente não vê as dos outros)
    if (u.pessoaId !== id) exigir(u, 'ver')
    const p = await this.bd.pessoa.findUnique({
      where: { id },
      include: {
        unidade: true, cargo: true, sincronizacao: true, processo: true,
        militarAlocado: { select: { id: true, nome: true, posto: true, ramo: true, nip: true } },
        domiciliares: { where: { ativo: true }, select: { id: true, nome: true, numeroAgente: true, telefone: true, fotoId: true } },
        documentos: { orderBy: [{ data: 'desc' }, { id: 'desc' }] },
        cursos: { orderBy: [{ fim: 'desc' }, { id: 'desc' }] },
        anosAcademicos: { orderBy: [{ anoLetivo: 'desc' }, { id: 'asc' }] },
        eventos: { orderBy: [{ data: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }] },
        graduacoes: { orderBy: { inicio: 'desc' } },
        licencas: { orderBy: { inicio: 'desc' } },
        itens: { include: { proposta: { select: { id: true, tipo: true, estado: true, titulo: true, criadoEm: true, documento: true } } }, orderBy: { id: 'desc' } },
      },
    })
    if (!p) throw naoEncontrado('Ficha não encontrada.')
    const hoje = this.agora()
    const f = comDerivados(p, hoje)
    f.unidade = p.unidade
    f.cargo = p.cargo
    if (p.militarAlocado) f.militarAlocado = { ...p.militarAlocado, postoNome: nomeDoPosto(p.militarAlocado.posto, p.militarAlocado.ramo) }
    f.limiteDomiciliares = p.tipo === 'militar' ? limiteDomiciliares(p.posto) : 0
    if (p.tipo === 'militar' && this.tabelaSalarial) f.vencimentoTabela = vencimentoDoPosto(p.posto, p.fps, await this.tabelaSalarial.bases())
    // plano de férias (as guias de férias saem dele) e os dias a que tem direito (art. 32.º)
    f.planoFerias = (await this.bd.planoFerias.findMany({ where: { pessoaId: p.id }, orderBy: { ano: 'desc' }, take: 5 })).map(({ ano, mes }) => ({ ano, mes }))
    f.diasFerias = diasDeFerias(p, hoje)
    f.feriasAdicionais = feriasAdicionais(p, hoje)
    if (p.tipo === 'civil' && this.tabelaSalarial) {
      f.remuneracao = remuneracaoDaCategoria(p.carreiraCivil, await this.tabelaSalarial.basesCivis())
      // vencimento do cargo (tabela dos civis por cargo), antes do da categoria
      f.vencimentoCargo = p.cargo ? (await this.tabelaSalarial.basesCargos())[chaveCargo(p.cargo.nome)] ?? null : null
    }
    f.eventos = p.eventos.map((e) => ({ ...e, tipoNome: TIPOS_EVENTO[e.tipo] ?? e.tipo, postoAnteriorNome: e.postoAnterior ? nomeDoPosto(e.postoAnterior, p.ramo) : '', postoNovoNome: e.postoNovo ? nomeDoPosto(e.postoNovo, p.ramo) : '' }))
    f.graduacoes = p.graduacoes.map((g) => ({ ...g, postoNome: nomeDoPosto(g.posto, p.ramo) }))
    f.cursos = p.cursos.map((c) => ({ ...c, chaveNome: CURSOS_PROMOCAO[c.chave] ?? '' }))
    f.origem = origemDe(p)
    if (p.tipo === 'militar') {
      f.promocao = verificarPromocao({ ...p, historico: p.eventos }, { hoje })
      f.promocao.postoPropostoNome = f.promocao.postoProposto ? nomeDoPosto(f.promocao.postoProposto, p.ramo) : ''
      f.reservaReforma = reservaEReforma(p, hoje)
    } else f.progressao = verificarProgressaoCivil(p, { hoje })
    await this.auditoria.registar(u, 'ver_ficha', `${p.nome} (#${p.id})`)
    return f
  }

  #dados(d) {
    const x = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, vazioANulo(v)]))
    if (x.tipo === 'civil') for (const k of ['ramo', 'posto', 'fps', 'quadroEspecial', 'situacao', 'efectividade', 'estado', 'dataIngresso', 'dataIngressoQP', 'dataAntiguidadePosto', 'dataSituacao']) x[k] = null
    if (x.tipo === 'militar') {
      x.situacao ??= 'activo'
      x.efectividade ??= 'comissao_normal'
    }
    for (const k of Object.keys(x)) if ((k.startsWith('data') || k === 'biEmitidoEm' || k === 'biValidade') && x[k]) x[k] = new Date(x[k])
    for (const k of ['nomeGuerra', 'naturalidade', 'provincia', 'pai', 'mae', 'telefone', 'morada', 'areaFormacao', 'especialidade', 'observacoes', 'provinciaMorada', 'municipio', 'comuna', 'bairro', 'rua', 'casa', 'caixaPostal', 'telefoneAlternativo', 'emailPessoal', 'biLocalEmissao', 'grupoSanguineo', 'conjuge', 'conjugeLocalServico', 'inss', 'banco', 'iban', 'numeroConta', 'localIncorporacao', 'categoriaDocente', 'funcaoActual', 'unidadeOrigem', 'postoExterno', 'paisNascimento']) if (k in x) x[k] ??= ''
    if (x.tipoDocente === '') x.tipoDocente = null
    // agregado familiar e vencimento ficam como texto (cifrado na base de dados)
    if ('agregado' in d) x.agregado = d.agregado?.length ? JSON.stringify(d.agregado) : ''
    if ('registo' in d) x.registo = d.registo ? JSON.stringify(d.registo) : ''
    if ('vencimento' in d) x.vencimento = d.vencimento === '' || d.vencimento === null || d.vencimento === undefined ? '' : String(Number(d.vencimento))
    if (x.email) x.email = x.email.toLowerCase()
    // empregados domiciliares têm a categoria própria (Trabalhador Domiciliar)
    if (x.vinculo === 'domiciliar') Object.assign(x, { carreiraCivil: 'trabalhador_domiciliar', categoriaCivil: 'Trabalhador Domiciliar' })
    // outras funções na Escola: sem repetir a principal; a domiciliar não acumula
    // o ramo gravado na ficha (pelo formulário) fica confirmado
    if ('ramo' in d && !('ramoPorConfirmar' in d)) x.ramoPorConfirmar = false
    if ('outrosVinculos' in d) x.outrosVinculos = x.vinculo === 'domiciliar' ? [] : [...new Set(d.outrosVinculos ?? [])].filter((v) => v !== x.vinculo)
    for (const k of ['motivoSaida', 'destinoSaida']) if (k in x) x[k] ??= ''
    // saiu da Escola: fica a data de saída (hoje, se não se escreveu outra); voltou: apaga a saída
    if (x.ativo === false && !x.dataSaidaEscola) x.dataSaidaEscola = new Date(this.agora().toISOString().slice(0, 10))
    if (x.ativo === true) Object.assign(x, { dataSaidaEscola: null, motivoSaida: '', destinoSaida: '' })
    return x
  }

  async #gravar(fn) {
    try {
      const r = await fn()
      // quem passa a ocupar o cargo de Comandante tem logo conta (entra com o NIP)
      await this.despachos?.sessao?.garantirContaDoComandante().catch((e) => console.error('Conta do Comandante:', e.message))
      // os civis da Repartição de Pessoal e Quadros: conta com o BI
      await this.despachos?.sessao?.garantirContasCivis().catch((e) => console.error('Contas dos civis:', e.message))
      return r
    } catch (e) {
      if (eDuplicado(e)) {
        const campo = Object.keys(CAMPOS_UNICOS).find((k) => String(e.meta?.target ?? e.meta?.driverAdapterError?.cause?.constraint?.fields ?? e.message).includes(k === 'numeroAgente' ? 'numero_agente' : k))
        throw conflito(`Já existe uma ficha com esse ${CAMPOS_UNICOS[campo] ?? 'identificador'}.`)
      }
      throw e
    }
  }

  async #marcarSincronizacao(tx, p) {
    if (vaiParaPortal(p)) {
      await tx.sincronizacao.upsert({ where: { pessoaId: p.id }, create: { pessoaId: p.id }, update: { estado: 'pendente', tentativas: 0, erro: '' } })
      this.aoMudarPortal?.()
    }
  }

  // a(o) domiciliar só fica afecta(o) a oficial superior ou general, dentro do limite do posto
  async #verificarDomiciliar(d, id = null) {
    if (d.vinculo !== 'domiciliar') {
      d.militarAlocadoId = null
      return
    }
    // ainda sem oficial (p. ex. importada): liga-se depois em «Empregados domiciliares»
    if (!d.militarAlocadoId) return
    const m = await this.bd.pessoa.findUnique({ where: { id: d.militarAlocadoId }, include: { _count: { select: { domiciliares: { where: { ativo: true, ...(id ? { id: { not: id } } : {}) } } } } } })
    if (!m || !temDireitoDomiciliar(m)) throw invalido('Só os oficiais superiores e generais têm empregados domiciliares.', 'militarAlocadoId')
    if (m._count.domiciliares >= limiteDomiciliares(m.posto)) throw invalido(`${m.nome} já tem ${m._count.domiciliares} empregado(s) domiciliar(es), o limite do posto.`, 'militarAlocadoId')
  }

  // despachado: o docente já está na relação nominal do corpo docente (carga das listas): não se pede despacho
  async criar(u, dados, { silencioso = false, despachado = false } = {}) {
    // registar uma ficha nova: quem edita fichas ou quem só regista (o Operador)
    if (!pode(u, 'registar')) exigir(u, 'editar')
    const d = this.#dados(dados)
    // de fora da Escola = colaborador; funcionário que dá aulas = efectivo
    if (tipoDocenteDe(d) !== (d.tipoDocente ?? null)) d.tipoDocente = tipoDocenteDe(d)
    // um docente novo só vale depois do despacho do Comandante
    const pedirDocente = Boolean(this.despachos) && !despachado && eDocente(d)
    if (pedirDocente) d.docentePendente = true
    const problema = problemaNaFicha(d, null, await this.listas?.todas())
    if (problema) throw invalido(problema[1], problema[0])
    if (d.tipo === 'civil') await this.#verificarDomiciliar(d)
    const p = await this.#gravar(() => this.bd.$transaction(async (tx) => {
      const n = await tx.pessoa.create({ data: d })
      await tx.evento.create({ data: { pessoaId: n.id, tipo: 'registo', data: this.agora(), descricao: 'Ficha criada no sistema.', criadoPor: u.email } })
      if (pedirDocente) await this.despachos.pedir(tx, u, { tipo: 'docente_novo', pessoaId: n.id, resumo: resumoDocente(n), dados: { categoriaDocente: n.categoriaDocente, tipoDocente: n.tipoDocente } })
      await this.#marcarSincronizacao(tx, n)
      return n
    }))
    if (!silencioso) await this.auditoria.registar(u, 'criar_ficha', `${p.nome} (#${p.id})`)
    return { ...comDerivados(p, this.agora()), ...(pedirDocente ? { aDespacho: ['docente_novo'] } : {}) }
  }

  // o que o Comandante deferiu (ou indeferiu) aplica-se aqui, sem voltar a pedir despacho
  async aplicarDespacho(u, id, dados) {
    return this.editar(u, id, dados, { despachado: true })
  }

  async editar(u, id, dados, { silencioso = false, despachado = false } = {}) {
    exigir(u, 'editar')
    const antes = await this.bd.pessoa.findUnique({ where: { id } })
    if (!antes) throw naoEncontrado('Ficha não encontrada.')
    const d = this.#dados({ ...dados, tipo: dados.tipo ?? antes.tipo })
    // de fora da Escola = colaborador; funcionário que dá aulas = efectivo (o vínculo manda no tipo de docente)
    const tipoCerto = tipoDocenteDe({ ...antes, ...d })
    if (tipoCerto !== null && tipoCerto !== (antes.tipoDocente ?? null) && tipoCerto !== d.tipoDocente) d.tipoDocente = tipoCerto
    // o que precisa do despacho do Comandante não se aplica já: fica num pedido (Secretária digital)
    const pedidos = []
    if (this.despachos && !despachado) {
      const depois = { ...antes, ...d }
      const antesDoc = eDocente(antes)
      const depoisDoc = eDocente(depois)
      if (!antesDoc && depoisDoc) {
        d.docentePendente = true
        pedidos.push({ tipo: 'docente_novo', resumo: resumoDocente(depois), dados: { categoriaDocente: depois.categoriaDocente, tipoDocente: depois.tipoDocente } })
      } else if (antesDoc && !depoisDoc) {
        if (antes.docentePendente) {
          // ainda não era docente (pedido por despachar): o pedido anula-se e fica como se pede
          d.docentePendente = false
          pedidos.push({ anular: 'docente_novo' })
        } else {
          const pedido = Object.fromEntries(['vinculo', 'outrosVinculos'].filter((k) => k in d).map((k) => [k, d[k]]))
          for (const k of Object.keys(pedido)) delete d[k]
          pedidos.push({ tipo: 'docente_saida', resumo: `${depois.nome} deixa de ser docente`, dados: pedido })
        }
      } else if (antesDoc && !antes.docentePendente && 'categoriaDocente' in d && (d.categoriaDocente ?? '') !== (antes.categoriaDocente ?? '')) {
        pedidos.push({ tipo: 'docente_categoria', resumo: `${depois.nome}: ${antes.categoriaDocente || 'sem categoria'} → ${d.categoriaDocente || 'sem categoria'}`, dados: { categoriaDocente: d.categoriaDocente ?? '', anterior: antes.categoriaDocente ?? '' } })
        delete d.categoriaDocente
      }
    }
    const problema = problemaNaFicha({ ...antes, ...d }, antes, await this.listas?.todas())
    if (problema) throw invalido(problema[1], problema[0])
    if ((d.tipo ?? antes.tipo) === 'civil' && ('vinculo' in d || 'militarAlocadoId' in d)) {
      const junto = { ...antes, ...d }
      await this.#verificarDomiciliar(junto, id)
      if (junto.vinculo !== 'domiciliar') d.militarAlocadoId = null
    }
    const p = await this.#gravar(() => this.bd.$transaction(async (tx) => {
      const n = await tx.pessoa.update({ where: { id }, data: d })
      for (const x of pedidos) {
        if (x.anular) await this.despachos.anular(tx, { tipo: x.anular, pessoaId: id })
        else await this.despachos.pedir(tx, u, { ...x, pessoaId: id })
      }
      const evento = (tipo, descricao, extra = {}) => tx.evento.create({ data: { pessoaId: id, tipo, data: this.agora(), descricao, criadoPor: u.email, ...extra } })
      if (antes.situacao && n.situacao !== antes.situacao) await evento('situacao', `${SITUACOES[antes.situacao]} → ${SITUACOES[n.situacao]}`)
      else if (n.situacao === 'activo' && antes.efectividade && n.efectividade !== antes.efectividade) await evento('situacao', `${EFECTIVIDADES[antes.efectividade]?.nome} → ${EFECTIVIDADES[n.efectividade]?.nome}`)
      if ((antes.estado ?? null) !== (n.estado ?? null)) await evento('estado', `${ESTADOS[antes.estado] ?? 'Ao serviço'} → ${ESTADOS[n.estado] ?? 'Ao serviço'}`)
      if (antes.posto && n.posto !== antes.posto) await evento('correcao', 'Posto corrigido na ficha (sem proposta).', { postoAnterior: antes.posto, postoNovo: n.posto })
      if (antes.ativo && !n.ativo) await evento('saida', [n.motivoSaida, n.destinoSaida && `Destino: ${n.destinoSaida}`].filter(Boolean).join(' · ') || d.observacoes || 'Deixou de servir na Escola.')
      if (!antes.ativo && n.ativo) await evento('colocacao', 'Voltou a servir na Escola.')
      if (vaiParaPortal(n) && ['nome', 'email', 'vinculo', 'outrosVinculos', 'posto', 'postoExterno', 'ramo', 'telefone', 'nip', 'unidadeId', 'unidadeOrigem', 'nacionalidade', 'genero', 'dataNascimento', 'naturalidade', 'provincia', 'habilitacao', 'areaFormacao', 'funcaoActual', 'especialidade', 'tipoDocente', 'categoriaDocente', 'ativo', 'docentePendente'].some((k) => String(antes[k]) !== String(n[k]))) await this.#marcarSincronizacao(tx, n)
      // deixou de ser docente/estudante ou saiu: o portal desativa a conta
      if (vaiParaPortal(antes) && !vaiParaPortal(n)) {
        await tx.sincronizacao.upsert({ where: { pessoaId: id }, create: { pessoaId: id }, update: { estado: 'pendente', tentativas: 0, erro: '' } })
        this.aoMudarPortal?.()
      }
      // a conta do sistema acompanha a unidade (expediente e mensagens) e fecha quando a pessoa sai
      if (n.unidadeId !== antes.unidadeId || n.ativo !== antes.ativo || n.nome !== antes.nome) await tx.utilizador.updateMany({ where: { pessoaId: id }, data: { unidadeId: n.unidadeId, nome: n.nome, ...(n.ativo ? {} : { ativo: false, versaoToken: { increment: 1 } }) } })
      return n
    }))
    if (!silencioso) await this.auditoria.registar(u, 'editar_ficha', `${p.nome} (#${p.id})`, { campos: Object.keys(dados) })
    const aDespacho = pedidos.filter((x) => x.tipo).map((x) => x.tipo)
    return { ...comDerivados(p, this.agora()), ...(aDespacho.length ? { aDespacho } : {}) }
  }

  /*
    Consulta do Bilhete de Identidade na base de dados do Estado (API do Estado):
    devolve os dados para preencher a ficha. Sem chave configurada, diz que está desligada.
  */
  async consultarBi(u, numero) {
    exigir(u, 'editar')
    const r = await this.dadosDoBi(numero)
    await this.auditoria.registar(u, 'consultar_bi', r.bi)
    return r
  }

  // os dados de um BI na base de dados do Estado (sem auditoria: quem chama regista)
  async dadosDoBi(numero) {
    const bi = String(numero ?? '').trim().toUpperCase().replace(/\s/g, '')
    if (!/^[0-9]{9}[A-Z]{2}[0-9]{3}$/.test(bi)) throw invalido('Número de BI inválido (ex.: 001234567LA041).', 'bi')
    const { url, chave } = this.config.bi
    if (!chave) throw new ErroDominio('A consulta do BI não está configurada neste servidor: falta a chave (BI_API_KEY). Corra o instalador outra vez (actualização) e indique a chave; o servidor precisa de acesso à internet. Até lá, preencha a ficha à mão.', 'indisponivel')
    let j
    try {
      const r = await this.enviar(`${url}?bi=${encodeURIComponent(bi)}`, { headers: { Authorization: `Basic ${chave}`, Accept: 'application/json' }, timeout: 15_000 })
      j = await r.json().catch(() => null)
    } catch {
      throw new ErroDominio('O serviço do BI não respondeu. Tente mais tarde ou preencha à mão.', 'indisponivel')
    }
    // 204: o BI não existe na base de dados do Estado
    if (!j || Number(j.code) !== 200 || !j.data) throw naoEncontrado(Number(j?.code) === 204 || !j?.message ? 'Não há dados deste BI na base de dados do Estado. Confirme o número.' : j.message)
    const x = j.data
    const junta = (...p) => p.map((v) => String(v ?? '').trim()).filter(Boolean).join(' ')
    const genero = /^f/i.test(x.gender_name ?? '') ? 'F' : /^m/i.test(x.gender_name ?? '') ? 'M' : null
    const estado = { solteiro: 'solteiro', solteira: 'solteiro', casado: 'casado', casada: 'casado', divorciado: 'divorciado', divorciada: 'divorciado', viuvo: 'viuvo', viuva: 'viuvo' }[String(x.marital_status_name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()] ?? null
    const provincia = PROVINCIAS.find((p) => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === String(x.birth_province_name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) ?? ''
    return {
      bi, nome: nomeProprio(junta(x.first_name, x.last_name)), dataNascimento: x.birth_date ? String(x.birth_date).slice(0, 10) : null, genero, estadoCivil: estado,
      pai: nomeProprio(junta(x.father_first_name, x.father_last_name)), mae: nomeProprio(junta(x.mother_first_name, x.mother_last_name)),
      naturalidade: x.birth_municipality_name ?? '', provincia,
      morada: [x.residence_neighbor, x.residence_commune_name, x.residence_municipality_name, x.residence_province_name].filter(Boolean).join(', '),
    }
  }

  // oficiais superiores e generais com as(os) suas(seus) domiciliares e os lugares livres
  async domiciliares(u) {
    exigir(u, 'ver')
    const posicoes = await posicoesUnidades(this.bd)
    const oficiais = await this.bd.pessoa.findMany({ where: { tipo: 'militar', ativo: true, situacao: { not: 'reforma' }, AND: [SO_EFECTIVO] }, include: { cargo: { select: { funcao: true } }, domiciliares: { where: { ativo: true }, select: { id: true, nome: true, numeroAgente: true, telefone: true, bi: true, dataAdmissao: true, fotoId: true } } } })
    return ordenarPorHierarquia(oficiais.filter(temDireitoDomiciliar).map((m) => ({
      unidadeId: m.unidadeId, funcao: m.cargo?.funcao, dataAntiguidadePosto: m.dataAntiguidadePosto, vinculo: m.vinculo,
      id: m.id, nome: m.nome, nip: m.nip, ramo: m.ramo, postoNome: nomeDoPosto(m.posto, m.ramo), grau: comDerivados(m).grau, fotoId: m.fotoId,
      limite: limiteDomiciliares(m.posto), alocados: m.domiciliares.length, livres: Math.max(0, limiteDomiciliares(m.posto) - m.domiciliares.length),
      domiciliares: m.domiciliares.map((x) => ({ ...x, dataAdmissao: x.dataAdmissao?.toISOString().slice(0, 10) ?? null })),
    })), posicoes)
  }

  /*
    Fichas com dados em falta (militares, civis e domiciliares activos): o que falta em cada uma, para se completar.
    Militar: NIP, posto, ramo, forma de serviço, BI, género, nascimento, ingresso, antiguidade no posto, unidade,
    cargo, habilitações, telefone e fotografia. Civil: n.º de agente, BI, género, nascimento, admissão, carreira,
    categoria, unidade, cargo, habilitações, telefone e fotografia. Domiciliar: o oficial, BI, género e nascimento.
  */
  async incompletas(u) {
    exigir(u, 'ver')
    const l = await this.bd.pessoa.findMany({ where: { ativo: true }, orderBy: { nome: 'asc' }, include: { unidade: { select: { nome: true } } } })
    const r = []
    for (const p of l) {
      const falta = []
      const tem = (v, t) => { if (v === null || v === undefined || v === '') falta.push(t) }
      if (p.vinculo === 'domiciliar') {
        tem(p.militarAlocadoId, 'Oficial'); tem(p.bi, 'BI'); tem(p.genero, 'Género'); tem(p.dataNascimento, 'Data de nascimento')
      } else {
        tem(p.bi, 'BI'); tem(p.genero, 'Género'); tem(p.dataNascimento, 'Data de nascimento'); tem(p.unidadeId, 'Unidade'); tem(p.cargoId, 'Cargo')
        tem(p.habilitacao, 'Habilitações'); tem(p.telefone, 'Telefone'); tem(p.fotoId, 'Fotografia')
        if (p.tipo === 'militar') { tem(p.nip, 'NIP'); tem(p.posto, 'Posto'); tem(p.ramo, 'Ramo'); tem(p.fps, 'Forma de serviço'); tem(p.dataIngresso, 'Data de ingresso'); tem(p.dataAntiguidadePosto, 'Antiguidade no posto') }
        else { tem(p.numeroAgente, 'N.º de agente'); tem(p.dataAdmissao, 'Data de admissão'); tem(p.carreiraCivil, 'Carreira'); tem(p.categoriaCivil, 'Categoria') }
      }
      if (falta.length) r.push({ id: p.id, nome: p.nome, tipo: p.vinculo === 'domiciliar' ? 'domiciliar' : p.tipo, nip: p.nip, numeroAgente: p.numeroAgente, postoNome: p.posto ? nomeDoPosto(p.posto, p.ramo) : p.categoriaCivil ?? '', unidadeNome: p.unidade?.nome ?? '', falta })
    }
    return ordenarLinhas(this.bd, r)
  }

  // todas as empregadas(os) domiciliares, com o oficial a que estão afectas(os) (ou sem nenhum)
  async todasDomiciliares(u) {
    exigir(u, 'ver')
    const l = await this.bd.pessoa.findMany({ where: { vinculo: 'domiciliar', ativo: true }, orderBy: { nome: 'asc' }, select: { id: true, nome: true, fotoId: true, militarAlocado: { select: { id: true, nome: true, nip: true, posto: true, ramo: true } } } })
    // pela hierarquia do oficial; as que não têm oficial no fim
    return ordenarLinhas(this.bd, l.map((x) => ({ id: x.id, nome: x.nome, fotoId: x.fotoId, oficial: x.militarAlocado ? { ...x.militarAlocado, postoNome: nomeDoPosto(x.militarAlocado.posto, x.militarAlocado.ramo) } : null })), (x) => x.oficial?.id)
  }

  // liga (ou muda) a(o) domiciliar ao oficial, pelo NIP dele
  async ligarDomiciliar(u, id, nip) {
    exigir(u, 'editar')
    const p = await this.bd.pessoa.findFirst({ where: { id, vinculo: 'domiciliar' }, select: { id: true, nome: true } })
    if (!p) throw naoEncontrado('Empregada(o) domiciliar não encontrada(o).')
    const m = await this.bd.pessoa.findFirst({ where: { tipo: 'militar', nip: String(nip ?? '').trim().toUpperCase() }, select: { id: true, nome: true } })
    if (!m) throw invalido(`Não há nenhum militar com o NIP ${String(nip ?? '').trim()}.`, 'nip')
    await this.#verificarDomiciliar({ vinculo: 'domiciliar', militarAlocadoId: m.id }, id)
    await this.bd.pessoa.update({ where: { id }, data: { militarAlocadoId: m.id } })
    await this.auditoria.registar(u, 'ligar_domiciliar', `${p.nome} → ${m.nome}`)
    return { id, oficial: m }
  }

  async porIdentificacao(ident) {
    return this.bd.pessoa.findFirst({ where: { OR: [{ nip: ident }, { numeroAgente: ident }] }, select: { id: true, nome: true } })
  }

  async #existe(id) {
    if (!(await this.bd.pessoa.count({ where: { id } }))) throw naoEncontrado('Ficha não encontrada.')
  }

  /*
    Cada ano lectivo em separado: quantos estudantes e docentes houve (pessoas diferentes), e de onde vieram —
    FAA por ramo, Polícia Nacional, estrangeiros e civis; nos estudantes, quantos terminaram; nos docentes,
    efectivos e colaboradores e quantos foram novos nesse ano (não estavam no ano anterior).
  */
  async resumoAcademico(u) {
    exigir(u, 'ver')
    const l = await this.bd.anoAcademico.findMany({ select: { anoLetivo: true, papel: true, tipoDocente: true, concluido: true, pessoa: { select: { id: true, tipo: true, ramo: true, nacionalidade: true, unidadeOrigem: true, genero: true } } } })
    const anos = new Map()
    const vazio = () => ({ total: 0, militares: 0, EXE: 0, FAN: 0, MGA: 0, policia: 0, estrangeiros: 0, civis: 0, mulheres: 0, concluiram: 0, efectivos: 0, colaboradores: 0, novos: 0, ids: new Map() })
    for (const x of l) {
      const a = anos.get(x.anoLetivo) ?? { anoLetivo: x.anoLetivo, estudante: vazio(), docente: vazio() }
      anos.set(x.anoLetivo, a)
      const g = a[x.papel]
      if (!g) continue
      const ja = g.ids.get(x.pessoa.id)
      if (ja) { if (x.concluido) ja.concluido = true; continue }
      g.ids.set(x.pessoa.id, { ...x, concluido: Boolean(x.concluido) })
    }
    const ordem = [...anos.values()].sort((a, b) => a.anoLetivo.localeCompare(b.anoLetivo))
    let anteriores = new Set()
    for (const a of ordem) {
      for (const papel of ['estudante', 'docente']) {
        const g = a[papel]
        for (const x of g.ids.values()) {
          const p = x.pessoa
          g.total++
          const o = origemDe(p)
          if (o === 'faa') { g.militares++; if (g[p.ramo] !== undefined) g[p.ramo]++ } else if (o === 'policia') g.policia++
          else if (o === 'estrangeiro') g.estrangeiros++
          else g.civis++
          if (p.genero === 'F') g.mulheres++
          if (x.concluido) g.concluiram++
          if (x.tipoDocente === 'colaborador') g.colaboradores++
          else if (papel === 'docente') g.efectivos++
          if (papel === 'docente' && !anteriores.has(p.id)) g.novos++
        }
      }
      anteriores = new Set(a.docente.ids.keys())
    }
    return ordem.reverse().map((a) => ({ anoLetivo: a.anoLetivo, estudantes: { ...a.estudante, ids: undefined }, docentes: { ...a.docente, ids: undefined } }))
  }

  // os anos lectivos de cada pessoa (para as listas de docentes e estudantes)
  async anosAcademicosDe(ids) {
    const l = ids.length ? await this.bd.anoAcademico.findMany({ where: { pessoaId: { in: ids } }, orderBy: [{ anoLetivo: 'desc' }, { id: 'asc' }] }) : []
    const m = new Map()
    for (const x of l) m.set(x.pessoaId, [...(m.get(x.pessoaId) ?? []), { id: x.id, anoLetivo: x.anoLetivo, papel: x.papel, curso: x.curso, tipoDocente: x.tipoDocente, concluido: x.concluido }])
    return m
  }

  async pessoasDoAno(anoLetivo, papel) {
    return [...new Set((await this.bd.anoAcademico.findMany({ where: { anoLetivo, papel }, select: { pessoaId: true } })).map((x) => x.pessoaId))]
  }

  // regista (ou tira) um ano lectivo de docente ou de estudante na ficha
  async marcarAnoAcademico(u, pessoaId, { anoLetivo, papel, curso = '', tipoDocente = null, concluido = null }) {
    exigir(u, 'editar')
    await this.#existe(pessoaId)
    if (!/^\d{4}\/\d{4}$/.test(anoLetivo) || Number(anoLetivo.slice(5)) !== Number(anoLetivo.slice(0, 4)) + 1) throw invalido('Ano lectivo inválido (ex.: 2026/2027).', 'anoLetivo')
    const chave = { pessoaId, anoLetivo, papel, curso: String(curso ?? '').trim() }
    // o curso com vagas (Cursos e matrículas): cheio, não entra mais ninguém
    if (papel === 'estudante' && chave.curso && !(await this.bd.anoAcademico.findUnique({ where: { pessoaId_anoLetivo_papel_curso: chave } }))) {
      const c = await this.bd.cursoMatricula?.findUnique({ where: { anoLetivo_nome: { anoLetivo, nome: chave.curso } } }).catch(() => null)
      const inscritos = c?.vagas ? await this.bd.anoAcademico.count({ where: { anoLetivo, papel: 'estudante', curso: chave.curso } }) : 0
      if (c?.vagas && inscritos >= c.vagas) throw conflito(`A turma do curso «${chave.curso}» está cheia (${inscritos} de ${c.vagas} vagas). Aumente as vagas em Cursos e matrículas.`)
    }
    const x = await this.bd.anoAcademico.upsert({ where: { pessoaId_anoLetivo_papel_curso: chave }, create: { ...chave, tipoDocente, concluido }, update: { tipoDocente, concluido } })
    // o curso do ano vai para a Gestão Escolar (que matricula o estudante na turma desse curso)
    const p = await this.bd.pessoa.findUnique({ where: { id: pessoaId } })
    if (vaiParaPortal(p)) await this.#marcarSincronizacao(this.bd, p)
    else await this.bd.sincronizacao.updateMany({ where: { pessoaId }, data: { estado: 'pendente', tentativas: 0, erro: '' } })
    this.aoMudarPortal?.()
    await this.auditoria.registar(u, 'editar_ficha', `ano lectivo ${anoLetivo} (${papel}) — ficha #${pessoaId}`)
    return x
  }

  async tirarAnoAcademico(u, pessoaId, id) {
    exigir(u, 'editar')
    const r = await this.bd.anoAcademico.deleteMany({ where: { id, pessoaId } })
    if (!r.count) throw naoEncontrado('Esse ano lectivo não está na ficha.')
    await this.auditoria.registar(u, 'editar_ficha', `tirado um ano lectivo — ficha #${pessoaId}`)
  }

  // cursos (art. 48.º)
  async guardarCurso(u, pessoaId, cursoId, dados) {
    exigir(u, 'editar')
    await this.#existe(pessoaId)
    const d = { ...dados, chave: dados.chave || null, inicio: dados.inicio ? new Date(dados.inicio) : null, fim: dados.fim ? new Date(dados.fim) : null }
    if (d.chave && !CURSOS_PROMOCAO[d.chave]) throw invalido('Curso de promoção desconhecido.', 'chave')
    const c = cursoId
      ? await this.bd.curso.update({ where: { id: cursoId, pessoaId }, data: d })
      : await this.bd.curso.create({ data: { ...d, pessoaId } })
    await this.auditoria.registar(u, cursoId ? 'editar_curso' : 'adicionar_curso', `${c.nome} (ficha #${pessoaId})`)
    return c
  }

  async removerCurso(u, pessoaId, cursoId) {
    exigir(u, 'editar')
    const r = await this.bd.curso.deleteMany({ where: { id: cursoId, pessoaId } })
    if (!r.count) throw naoEncontrado('Curso não encontrado.')
    await this.auditoria.registar(u, 'remover_curso', `#${cursoId} (ficha #${pessoaId})`)
  }

  // registos do histórico lançados à mão (louvores, punições, transferências…)
  async adicionarEvento(u, pessoaId, { tipo, data = null, descricao, documento, entidade, pena = '', postoNovo = null, cargoNome = '' }) {
    exigir(u, 'editar')
    await this.#existe(pessoaId)
    if (!EVENTOS_MANUAIS.includes(tipo)) throw invalido('Este tipo de registo faz-se por proposta.', 'tipo')
    if (postoNovo && !POSTOS[postoNovo]) throw invalido('Posto desconhecido.', 'postoNovo')
    // a data é opcional (registos antigos de que não se sabe o dia)
    const e = await this.bd.evento.create({ data: { pessoaId, tipo, data: data ? new Date(data) : null, descricao, documento, entidade, pena, postoNovo: postoNovo || null, cargoNome: cargoNome || '', criadoPor: u.email } })
    await this.auditoria.registar(u, 'adicionar_evento', `${TIPOS_EVENTO[tipo]} (ficha #${pessoaId})`)
    return e
  }

  async removerEvento(u, pessoaId, eventoId) {
    exigir(u, 'editar')
    const e = await this.bd.evento.findFirst({ where: { id: eventoId, pessoaId } })
    if (!e) throw naoEncontrado('Registo não encontrado.')
    if (!EVENTOS_MANUAIS.includes(e.tipo) || e.propostaId) throw invalido('Os registos que vêm de extractos não se apagam.')
    await this.bd.evento.delete({ where: { id: eventoId } })
    await this.auditoria.registar(u, 'remover_evento', `${TIPOS_EVENTO[e.tipo]} (ficha #${pessoaId})`)
  }

  // termina uma graduação (art. 67.º: cessa com o fim do cargo, a promoção ou por despacho)
  async terminarGraduacao(u, pessoaId, graduacaoId, { fim, motivo = '' }) {
    exigir(u, 'editar')
    const g = await this.bd.graduacao.findFirst({ where: { id: graduacaoId, pessoaId, ativa: true } })
    if (!g) throw naoEncontrado('Graduação em curso não encontrada.')
    await this.bd.$transaction([
      this.bd.graduacao.update({ where: { id: g.id }, data: { ativa: false, fim: new Date(fim) } }),
      this.bd.evento.create({ data: { pessoaId, tipo: 'fim_graduacao', data: new Date(fim), postoNovo: g.posto, descricao: motivo, criadoPor: u.email } }),
    ])
    await this.auditoria.registar(u, 'terminar_graduacao', `ficha #${pessoaId}`)
  }

  async guardarFoto(u, pessoaId, fotoId) {
    await this.#existe(pessoaId)
    const antes = await this.bd.pessoa.findUnique({ where: { id: pessoaId }, select: { fotoId: true } })
    // quem só regista fichas (o Operador) põe a fotografia numa ficha que ainda não tem; mudá-la é editar
    if (!(pode(u, 'registar') && !antes?.fotoId)) exigir(u, 'editar')
    const n = await this.bd.pessoa.update({ where: { id: pessoaId }, data: { fotoId } })
    // a fotografia nova vai também para a conta do Portal Académico (docentes e estudantes)
    if (vaiParaPortal(n)) await this.#marcarSincronizacao(this.bd, n)
    await this.auditoria.registar(u, 'mudar_foto', `ficha #${pessoaId}`)
    return antes.fotoId
  }

  /*
    Quem já tem ficha (pelo BI, NIP ou n.º de agente): ao registar um estudante que já fez um curso na Escola (ou
    que serve cá), não se faz outra ficha — mostra-se esta, com os cursos que já fez, para a juntar ao ano novo.
  */
  async existente(u, { bi = '', nip = '', numeroAgente = '' } = {}) {
    if (!pode(u, 'registar')) exigir(u, 'editar')
    const limpo = (v) => String(v ?? '').trim().toUpperCase().replace(/\s/g, '')
    const incluir = { anosAcademicos: { orderBy: [{ anoLetivo: 'desc' }, { id: 'asc' }] }, unidade: { select: { nome: true } } }
    // o BI procura-se sozinho (pelo índice, porque está cifrado); o NIP e o n.º de agente juntos
    let p = limpo(bi).length >= 6 ? await this.bd.pessoa.findFirst({ where: { bi: limpo(bi) }, include: incluir }) : null
    const ou = [['nip', nip], ['numeroAgente', numeroAgente]].map(([k, v]) => [k, limpo(v)]).filter(([, v]) => v.length >= 3).map(([k, v]) => ({ [k]: v }))
    if (!p && ou.length) p = await this.bd.pessoa.findFirst({ where: { OR: ou }, include: incluir })
    if (!p) return null
    return {
      id: p.id, nome: p.nome, tipo: p.tipo, vinculo: p.vinculo, vinculos: vinculosDe(p), ativo: p.ativo, fotoId: p.fotoId,
      nip: p.nip, numeroAgente: p.numeroAgente, postoNome: p.posto ? nomeDoPosto(p.posto, p.ramo) : p.postoExterno ?? '', unidadeNome: p.unidade?.nome ?? p.unidadeOrigem ?? '',
      anos: p.anosAcademicos.map((a) => ({ anoLetivo: a.anoLetivo, papel: a.papel, curso: a.curso, concluido: a.concluido })),
    }
  }

  /*
    O estudante que já fez um curso e entra noutro: a mesma ficha fica com o ano lectivo e o curso novos. Se já não
    estava na Escola, volta como estudante; se serve cá (efectivo, docente), passa a ser também estudante. A Gestão
    Escolar recebe-o e mostra-o em «Por matricular» (a matrícula é da Repartição).
  */
  async novoCursoDeEstudante(u, pessoaId, { anoLetivo, curso = '' }) {
    exigir(u, 'editar')
    const p = await this.bd.pessoa.findUnique({ where: { id: pessoaId } })
    if (!p) throw naoEncontrado('Ficha não encontrada.')
    if (p.vinculo === 'domiciliar') throw invalido('Esta ficha é de uma empregada(o) domiciliar.', 'vinculo')
    if (!String(curso ?? '').trim()) throw invalido('Escreva o curso que vai frequentar.', 'curso')
    const d = !p.ativo ? { ativo: true, vinculo: 'estudante', outrosVinculos: [] }
      : vinculosDe(p).includes('estudante') ? null : { outrosVinculos: [...(p.outrosVinculos ?? []), 'estudante'] }
    if (d) await this.editar(u, pessoaId, d, { silencioso: true })
    await this.marcarAnoAcademico(u, pessoaId, { anoLetivo, papel: 'estudante', curso })
    await this.auditoria.registar(u, 'editar_ficha', `${p.nome} (#${p.id}): novo curso em ${anoLetivo} — ${String(curso).trim()}`)
    return this.existente(u, { bi: p.bi ?? '', nip: p.nip ?? '', numeroAgente: p.numeroAgente ?? '' }).then((x) => x ?? { id: p.id, nome: p.nome })
  }

  /*
    O militar agregado (está na Escola, registado, à espera da nomeação) passa a efectivo quando a nomeação chega:
    o vínculo muda e fica na história da ficha a data e o documento (ordem ou despacho) da nomeação.
  */
  async nomearAgregado(u, pessoaId, { data, documento = '' }) {
    exigir(u, 'editar')
    const p = await this.bd.pessoa.findUnique({ where: { id: pessoaId } })
    if (!p) throw naoEncontrado('Ficha não encontrada.')
    if (p.vinculo !== 'agregado') throw invalido('Esta ficha não está agregada.', 'vinculo')
    await this.editar(u, pessoaId, { vinculo: 'funcionario', outrosVinculos: (p.outrosVinculos ?? []).filter((v) => v !== 'funcionario') }, { silencioso: true })
    const doc = String(documento ?? '').trim()
    const cargo = p.cargoId ? await this.bd.cargo.findUnique({ where: { id: p.cargoId }, select: { nome: true } }) : null
    // no cargo em que já estava (agregado): a nomeação para esse cargo fica na história, com a data de hoje no cargo
    if (cargo) {
      await this.bd.pessoa.update({ where: { id: pessoaId }, data: { dataCargo: new Date(data) } })
      await this.bd.evento.create({ data: { pessoaId, tipo: 'nomeacao', data: new Date(data), cargoNome: cargo.nome, documento: doc, descricao: 'Nomeado (deixa de estar agregado).', criadoPor: u.email } })
    } else {
      await this.bd.evento.create({ data: { pessoaId, tipo: 'colocacao', data: new Date(data), descricao: `Nomeado para a Escola (deixa de estar agregado)${doc ? ` — ${doc}` : ''}.`, criadoPor: u.email } })
    }
    await this.auditoria.registar(u, 'editar_ficha', `${p.nome} (#${p.id}): agregado → efectivo${doc ? ` (${doc})` : ''}`)
    return this.perfil(u, pessoaId)
  }

  /*
    Troca as fotografias de duas fichas (quando se puseram trocadas): cada uma fica com a da outra. Vai também
    para o Portal Académico das que lá estão.
  */
  async trocarFotos(u, a, b) {
    exigir(u, 'editar')
    if (a === b) throw invalido('Escolha duas pessoas diferentes.', 'b')
    const [pa, pb] = await Promise.all([a, b].map((id) => this.bd.pessoa.findUnique({ where: { id } })))
    if (!pa || !pb) throw naoEncontrado('Ficha não encontrada.')
    if (!pa.fotoId && !pb.fotoId) throw invalido('Nenhuma das duas tem fotografia.', 'a')
    await this.bd.$transaction(async (tx) => {
      const na = await tx.pessoa.update({ where: { id: a }, data: { fotoId: pb.fotoId } })
      const nb = await tx.pessoa.update({ where: { id: b }, data: { fotoId: pa.fotoId } })
      for (const n of [na, nb]) if (vaiParaPortal(n)) await this.#marcarSincronizacao(tx, n)
    })
    await this.auditoria.registar(u, 'mudar_foto', `fotografias trocadas entre ${pa.nome} (#${a}) e ${pb.nome} (#${b})`)
    return { a: { id: a, fotoId: pb.fotoId }, b: { id: b, fotoId: pa.fotoId } }
  }

  // a fotografia vê-se em todo o sistema (listas, mensagens, expediente)
  async fotoDe(u, pessoaId) {
    return (await this.bd.pessoa.findUnique({ where: { id: pessoaId }, select: { fotoId: true } }))?.fotoId ?? null
  }

  // lista de antiguidade (arts. 26.º e 29.º) dos militares no activo, por posto (ou todos)
  async antiguidade(u, { posto, ramo } = {}) {
    exigir(u, 'ver')
    const lista = await this.bd.pessoa.findMany({ where: { tipo: 'militar', ativo: true, situacao: 'activo', AND: [SO_EFECTIVO], ...(posto ? { posto } : {}), ...(ramo ? { ramo } : {}) }, include: { ...INCLUIR_LISTA, graduacoes: { select: { posto: true } } } })
    const hoje = this.agora()
    return ordenarAntiguidade(lista).map((p, i) => ({ ordem: i + 1, ...comDerivados(p, hoje), cursos: undefined, eventos: undefined, graduacoes: undefined }))
  }

  // quem está em condições de ser promovido (militares) ou de progredir (civis), com as condições da lei
  async elegiveis(u, { tipo = 'militar' } = {}) {
    exigir(u, 'ver')
    const hoje = this.agora()
    const lista = await this.bd.pessoa.findMany({ where: { tipo, ativo: true, AND: [SO_EFECTIVO] }, include: { ...INCLUIR_LISTA, eventos: { select: { tipo: true, data: true } } }, orderBy: { nome: 'asc' } })
    const emPropostaAberta = new Set((await this.bd.itemProposta.findMany({ where: { proposta: { estado: { in: ['rascunho', 'enviada'] }, tipo: { in: ['promocao', 'progressao'] } } }, select: { pessoaId: true } })).map((i) => i.pessoaId))
    const posicoes = await posicoesUnidades(this.bd)
    return ordenarPorHierarquia(lista.map((p) => {
      const v = tipo === 'militar' ? verificarPromocao({ ...p, historico: p.eventos }, { hoje }) : verificarProgressaoCivil(p, { hoje })
      const f = comDerivados(p, hoje)
      return { id: p.id, nome: p.nome, vinculo: p.vinculo, fotoId: p.fotoId, nip: p.nip, numeroAgente: p.numeroAgente, ramo: p.ramo, postoNome: f.postoNome, postoAbreviatura: f.postoAbreviatura, categoriaCivil: p.categoriaCivil, unidadeId: p.unidadeId, unidadeNome: f.unidadeNome, cargoId: p.cargoId, cargoNome: f.cargoNome, grau: f.grau, tempoNoPosto: f.tempoNoPosto ?? f.tempoNaCategoria, elegivel: v.elegivel, proposto: v.postoProposto ? nomeDoPosto(v.postoProposto, p.ramo) : v.categoriaProposta, modalidade: v.modalidade ?? null, emProposta: emPropostaAberta.has(p.id), estado: p.estado, faltas: v.condicoes.filter((c) => c.estado === 'falta').map((c) => c.texto), alertas: v.condicoes.filter((c) => c.estado === 'alerta').map((c) => c.texto), confirmar: v.condicoes.filter((c) => c.estado === 'confirmar').map((c) => c.texto), funcao: p.cargo?.funcao, dataAntiguidadePosto: p.dataAntiguidadePosto }
    }).filter((x) => x.proposto), posicoes)
  }

  // militares que passam à reserva ou à reforma nos próximos anos (art. 111.º e 114.º)
  async projecaoReserva(u, { anos = 5 } = {}) {
    exigir(u, 'ver')
    const hoje = this.agora()
    const limite = `${hoje.getUTCFullYear() + anos}-12-31`
    const lista = await this.bd.pessoa.findMany({ where: { tipo: 'militar', ativo: true, situacao: { in: ['activo', 'reserva'] }, AND: [SO_EFECTIVO] }, include: { unidade: { select: { nome: true } }, cargo: { select: { nome: true, funcao: true } } } })
    const r = []
    const cmp = comparadorHierarquico(await posicoesUnidades(this.bd))
    for (const p of lista) {
      const rr = reservaEReforma(p, hoje)
      const f = comDerivados(p, hoje)
      const base = { id: p.id, nome: p.nome, vinculo: p.vinculo, fotoId: p.fotoId, nip: p.nip, ramo: p.ramo, posto: p.posto, postoNome: f.postoNome, postoAbreviatura: f.postoAbreviatura, idade: f.idade, tempoServico: rr?.tempoServico ?? null, dataNascimento: p.dataNascimento ? p.dataNascimento.toISOString().slice(0, 10) : null, situacao: p.situacao, estado: p.estado, unidadeId: p.unidadeId, unidadeNome: f.unidadeNome, cargoNome: f.cargoNome, funcao: p.cargo?.funcao, dataAntiguidadePosto: p.dataAntiguidadePosto }
      // com a data já passada fica marcado «em atraso»: a situação na ficha ainda não foi mudada
      const hojeTxt = hoje.toISOString().slice(0, 10)
      if (p.situacao === 'activo' && rr?.reserva && rr.reserva.data <= limite) r.push({ ...base, passagem: 'reserva', data: rr.reserva.data, artigo: rr.reserva.artigo, idadeLimite: rr.reserva.idadeLimite, motivo: `${rr.reserva.idadeLimite} anos de idade (limite do posto)`, atrasado: rr.reserva.data <= hojeTxt })
      // a reforma: pela idade (60 anos; 65 os oficiais generais) ou pelos 35 anos de serviço, o que chegar primeiro
      const porIdade = rr?.reforma
      const porTempo = rr?.reformaPorTempo
      const ref = porIdade && (!porTempo || porIdade.data <= porTempo.data) ? { data: porIdade.data, artigo: porIdade.artigo, motivo: `${porIdade.idadeLimite} anos de idade` }
        : porTempo ? { data: porTempo.data, artigo: porTempo.artigo, motivo: `${porTempo.anos} anos de serviço` } : null
      if (ref && ref.data <= limite) r.push({ ...base, passagem: 'reforma', data: ref.data, artigo: ref.artigo, motivo: ref.motivo, idadeLimite: porIdade?.idadeLimite ?? null, atrasado: ref.data <= hojeTxt })
    }
    // pela ordem hierárquica (posto, unidade na orgânica, função, antiguidade); a mesma pessoa: a reserva antes da reforma
    return r.sort((a, b) => cmp(a, b) || a.data.localeCompare(b.data)).map((x, i) => ({ ...x, hierarquia: i + 1 }))
  }
}
