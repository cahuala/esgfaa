import { ASSINANTES, calcularAssinantes } from './assinantes.js'
import { conflito, invalido, naoEncontrado } from '../erros.js'
import { exigir, pode } from './sessao.js'
import { nomeDoPosto } from '../dominio/pessoal/hierarquia.js'
import { emSerie } from '../infraestrutura/bd.js'
import { proximoProtocolo } from './expediente.js'

/*
  Documentos pessoais emitidos a partir da ficha (declarações, guias de marcha, fichas…). Cada emissão fica
  registada (quem, quando, com que opções); as declarações têm um número por ano: «N.º 402/26».
  Quem assina (o Comandante, o Chefe da Repartição…) define-se uma vez, em «assinaturas».
*/
export const TIPOS_DOCUMENTO_PESSOAL = {
  declaracao_efectividade: { nome: 'Declaração de efectividade', serie: 'declaracao' },
  declaracao_efectividade_vencimento: { nome: 'Declaração de efectividade (com o vencimento)', serie: 'declaracao' },
  declaracao_efectividade_discente: { nome: 'Declaração de efectividade (discente)', serie: 'declaracao' },
  declaracao_salario: { nome: 'Declaração de salário', serie: 'declaracao' },
  declaracao_servico: { nome: 'Declaração de serviço', serie: 'declaracao' },
  declaracao_servico_efectividade: { nome: 'Declaração de serviço (confirmar a efectividade)', serie: 'declaracao' },
  declaracao_servico_domiciliar: { nome: 'Declaração de serviço (empregada(o) domiciliar)', serie: 'declaracao' },
  declaracao_bfa_credito: { nome: 'Declaração — Crédito Pessoal (BFA)', serie: 'declaracao' },
  declaracao_bfa_adiantamento: { nome: 'Declaração — Adiantamento Salarial (BFA)', serie: 'declaracao' },
  declaracao_bpc_salario: { nome: 'Declaração — BPC Salário', serie: 'declaracao' },
  declaracao_bpc_credito: { nome: 'Declaração — Crédito Bancário (BPC)', serie: 'declaracao' },
  guia_ferias: { nome: 'Guia de férias (30 dias)' },
  guia_licenca: { nome: 'Guia de férias adicionais (licença disciplinar)' },
  guia_dispensa: { nome: 'Guia de dispensa militar' },
  guia_dispensa_civil: { nome: 'Guia de dispensa civil' },
  guia_dispensa_discente: { nome: 'Guia de dispensa do discente' },
  guia_apresentacao: { nome: 'Guia de apresentação' },
  ficha_individual: { nome: 'Ficha individual' },
  ficha_mecanografica: { nome: 'Ficha mecanográfica' },
  ficha_registo_biografico: { nome: 'Ficha de registo biográfico' },
  ficha_disciplinar: { nome: 'Ficha disciplinar' },
  ficha_avaliacao: { nome: 'Ficha de avaliação individual (FAI)' },
  proposta_nomeacao: { nome: 'Proposta de nomeação' },
  processo_promocao: { nome: 'Processo individual de promoção (PIP)' },
  sintese_biografica: { nome: 'Síntese biográfica' },
  ficha_docente: { nome: 'Ficha para cadastramento dos docentes' },
}


export class ServicoDocumentosEmitidos {
  constructor({ bd, auditoria, agora = () => new Date() }) {
    Object.assign(this, { bd, auditoria, agora })
  }

  // quem assina hoje: quem ocupa cada cargo (ou o substituto, ou o nome escrito à mão se o cargo estiver vago)
  async assinaturas(u) {
    exigir(u, 'ver')
    const d = await this.bd.definicao.findUnique({ where: { chave: 'assinaturas' } })
    return { ...(await calcularAssinantes(this.bd, d?.valor ?? {}, this.agora())), catalogo: Object.fromEntries(Object.entries(ASSINANTES).map(([k, a]) => [k, { titulo: a.titulo, usos: a.usos }])) }
  }

  // guarda o cargo (e o substituto) de cada assinatura, e o nome à mão para quando o cargo estiver vago
  async guardarAssinaturas(u, valor) {
    exigir(u, 'administrar')
    for (const k of Object.keys(ASSINANTES)) for (const c of ['cargoId', 'substitutoId']) {
      if (valor[k]?.[c] && !(await this.bd.cargo.count({ where: { id: valor[k][c] } }))) throw invalido('Cargo desconhecido.', c)
    }
    await this.bd.definicao.upsert({ where: { chave: 'assinaturas' }, create: { chave: 'assinaturas', valor }, update: { valor } })
    await this.auditoria.registar(u, 'definir_assinaturas', 'Assinaturas dos documentos')
    return this.assinaturas(u)
  }

  /*
    A numeração das declarações: por ano, a partir do número que a Repartição escolhe da primeira vez (ex.: as
    declarações de 2026 começam no 402, a seguir às que já se fizeram à mão). Depois segue sozinha; o número sai
    impresso na declaração («Nº402/26»), a não ser que se escolha deixá-lo em branco.
  */
  async #inicioNumeracao(ano, bd = this.bd) {
    const d = await bd.definicao.findUnique({ where: { chave: 'numeracao-declaracoes' } })
    const v = Number(d?.valor?.[ano])
    return Number.isInteger(v) && v > 0 ? v : null
  }

  async numeracao(u) {
    exigir(u, 'emitir')
    const ano = this.agora().getFullYear()
    const ultimo = (await this.bd.documentoEmitido.aggregate({ where: { serie: 'declaracao', ano }, _max: { numero: true } }))._max.numero ?? 0
    const inicio = await this.#inicioNumeracao(ano)
    return { ano, inicio, ultimo, proximo: Math.max(ultimo, (inicio ?? 1) - 1) + 1, definida: Boolean(inicio) || ultimo > 0 }
  }

  async definirNumeracao(u, { inicio }) {
    exigir(u, 'emitir')
    const n = Number(inicio)
    if (!Number.isInteger(n) || n < 1 || n > 999_999) throw invalido('Escreva o número da primeira declaração (1 ou mais).', 'inicio')
    const atual = await this.numeracao(u)
    if (n <= atual.ultimo) throw invalido(`Já se emitiu a declaração Nº${atual.ultimo}/${String(atual.ano).slice(-2)}: o número tem de ser maior.`, 'inicio')
    const d = await this.bd.definicao.findUnique({ where: { chave: 'numeracao-declaracoes' } })
    const valor = { ...(d?.valor ?? {}), [atual.ano]: n }
    await this.bd.definicao.upsert({ where: { chave: 'numeracao-declaracoes' }, create: { chave: 'numeracao-declaracoes', valor }, update: { valor } })
    await this.auditoria.registar(u, 'numeracao_declaracoes', `Declarações de ${atual.ano} a partir do Nº${n}`)
    return this.numeracao(u)
  }

  /*
    O salário dos docentes (para as declarações): os militares pelo posto e pela categoria de docente (ex.: todos os
    Coronéis Assistentes estagiários têm o mesmo); os civis pela categoria. Vai-se preenchendo à medida que se tiram as
    declarações: a primeira vez pergunta-se e fica guardado para todos os do mesmo posto e categoria.
  */
  async salariosDocentes(u) {
    exigir(u, 'ver')
    const d = await this.bd.definicao.findUnique({ where: { chave: 'salarios-docentes' } })
    return { militar: d?.valor?.militar ?? {}, civil: d?.valor?.civil ?? {}, historico: d?.valor?.historico ?? [] }
  }

  async guardarSalarioDocente(u, { tipo, categoria, posto = '', valor }) {
    // quem emite as declarações (ao tirá-las) ou quem trata das tabelas salariais
    if (!pode(u, 'emitir')) exigir(u, 'administrar')
    if (!['militar', 'civil'].includes(tipo)) throw invalido('Tipo inválido.', 'tipo')
    if (!String(categoria ?? '').trim()) throw invalido('Falta a categoria de docente.', 'categoria')
    if (tipo === 'militar' && !String(posto).trim()) throw invalido('Falta o posto.', 'posto')
    const v = valor === null ? null : Number(valor)
    if (v !== null && !(v > 0 && v < 100_000_000)) throw invalido('Escreva o salário em kwanzas.', 'valor')
    const t = await this.salariosDocentes(u)
    if (tipo === 'militar') {
      t.militar[categoria] = { ...(t.militar[categoria] ?? {}) }
      if (v === null) delete t.militar[categoria][posto]; else t.militar[categoria][posto] = v
    } else if (v === null) delete t.civil[categoria]; else t.civil[categoria] = v
    // cada mudança fica no histórico, com a data (as declarações já emitidas guardam o valor que levaram)
    t.historico = [{ tipo, categoria, posto: tipo === 'militar' ? posto : '', valor: v, desde: this.agora().toISOString().slice(0, 10), por: u.email ?? u.nome ?? '' }, ...(t.historico ?? [])].slice(0, 500)
    await this.bd.definicao.upsert({ where: { chave: 'salarios-docentes' }, create: { chave: 'salarios-docentes', valor: t }, update: { valor: t } })
    await this.auditoria.registar(u, 'salario_docente', `${categoria}${tipo === 'militar' ? ` · ${posto}` : ' (civis)'}: ${v === null ? 'retirado' : `${v} KZ`}`)
    return t
  }

  // regista os documentos escolhidos; as declarações recebem o número seguinte da série no ano
  async emitir(u, pessoaId, documentos) {
    exigir(u, 'emitir')
    const p = await this.bd.pessoa.findUnique({ where: { id: pessoaId }, select: { id: true, nome: true } })
    if (!p) throw naoEncontrado('Ficha não encontrada.')
    if (!documentos.length) throw invalido('Escolha pelo menos um documento.')
    for (const d of documentos) if (!TIPOS_DOCUMENTO_PESSOAL[d.tipo]) throw invalido(`Documento desconhecido: ${d.tipo}.`)
    const ano = this.agora().getFullYear()
    // os pedidos ao mesmo tempo atendem-se um a um (emSerie): cada declaração tem o seu número e um
    // segundo clique na mesma declaração já encontra a primeira
    const r = await emSerie(this.bd, `documentos-emitidos-${ano}`, async (tx) => {
      // como no SIGP: a mesma declaração, com a mesma finalidade, à mesma pessoa há menos de 24 h é repetição
      // (só segue se se confirmar: dados.repetir)
      const desde = new Date(this.agora().getTime() - 86_400_000)
      for (const d of documentos.filter((x) => TIPOS_DOCUMENTO_PESSOAL[x.tipo].serie && !x.dados?.repetir)) {
        const antes = await tx.documentoEmitido.findMany({ where: { pessoaId, tipo: d.tipo, criadoEm: { gte: desde } }, select: { numero: true, ano: true, dados: true } })
        const igual = antes.find((x) => String(x.dados?.finalidade ?? '') === String(d.dados?.finalidade ?? ''))
        if (igual) throw conflito(`${TIPOS_DOCUMENTO_PESSOAL[d.tipo].nome} para ${p.nome}${d.dados?.finalidade ? ` (${d.dados.finalidade})` : ''} já foi emitida há menos de 24 h (Nº${String(igual.numero).padStart(3, '0')}/${String(igual.ano).slice(-2)}). [repetir]`)
      }
      const feitos = []
      // dentro da mesma transacção (cada pedido segura uma só ligação à base)
      const inicioDeclaracoes = documentos.some((d) => TIPOS_DOCUMENTO_PESSOAL[d.tipo].serie === 'declaracao') ? await this.#inicioNumeracao(ano, tx) : null
      for (const d of documentos) {
        const serie = TIPOS_DOCUMENTO_PESSOAL[d.tipo].serie ?? ''
        // o seguinte da série no ano, nunca abaixo do número em que a Repartição disse que começavam
        const inicio = serie === 'declaracao' ? inicioDeclaracoes : null
        const numero = serie ? Math.max((await tx.documentoEmitido.aggregate({ where: { serie, ano }, _max: { numero: true } }))._max.numero ?? 0, (inicio ?? 1) - 1) + 1 : null
        feitos.push(await tx.documentoEmitido.create({ data: { pessoaId, tipo: d.tipo, serie, ano, numero, dados: d.dados ?? {}, emitidoPor: u.email, criadoEm: this.agora() } }))
      }
      return feitos
    })
    // a guia de férias fica também registada como licença de férias (se ainda não estiver)
    for (const d of documentos.filter((x) => x.tipo === 'guia_ferias' && /^\d{4}-\d{2}-\d{2}$/.test(x.dados?.inicio ?? '') && Number(x.dados?.dias) > 0)) {
      const inicio = new Date(`${d.dados.inicio}T00:00:00Z`)
      const fim = new Date(inicio.getTime() + (Number(d.dados.dias) - 1) * 86_400_000)
      const ja = await this.bd.licenca.findFirst({ where: { pessoaId, tipo: 'ferias', inicio: { lte: fim }, fim: { gte: inicio } } })
      if (!ja) await this.bd.licenca.create({ data: { pessoaId, tipo: 'ferias', inicio, fim, dias: Number(d.dados.dias), despacho: 'Guia de marcha (plano de férias)', criadoPor: u.email } })
    }
    // as declarações e as guias saem da Escola: ficam no livro do expediente (saída, já arquivada), com protocolo
    for (const x of r.filter((x) => x.tipo.startsWith('declaracao_') || x.tipo.startsWith('guia_'))) {
      const nome = TIPOS_DOCUMENTO_PESSOAL[x.tipo].nome
      await this.#expedienteSaida(u, { tipo: x.tipo.startsWith('guia_') ? 'guia' : 'declaracao', numero: x.numero ? `Nº${String(x.numero).padStart(3, '0')}/${String(x.ano).slice(-2)}` : '', assunto: `${nome} — ${p.nome}`, resumo: String(x.dados?.finalidade ?? '') })
    }
    await this.auditoria.registar(u, 'emitir_documentos', `${p.nome} (#${p.id})`, { documentos: documentos.map((d) => d.tipo) })
    return r.map((x) => ({ id: x.id, tipo: x.tipo, nome: TIPOS_DOCUMENTO_PESSOAL[x.tipo].nome, numero: x.numero, ano: x.ano, criadoEm: x.criadoEm }))
  }

  async #expedienteSaida(u, { tipo, numero, assunto, resumo }) {
    const ano = this.agora().getUTCFullYear()
    return emSerie(this.bd, `expediente-${ano}`, async (tx) => tx.expediente.create({ data: { protocolo: await proximoProtocolo(tx, ano), sentido: 'saida', tipo, numero, assunto: assunto.slice(0, 300), resumo: resumo.slice(0, 2000), origemUnidadeId: u.unidadeId ?? null, estado: 'arquivado', criadoPorId: u.id, criadoEm: this.agora() } }))
  }

  async historico(u, pessoaId) {
    exigir(u, 'ver')
    const l = await this.bd.documentoEmitido.findMany({ where: { pessoaId }, orderBy: { criadoEm: 'desc' }, take: 200 })
    return l.map((x) => ({ id: x.id, tipo: x.tipo, nome: TIPOS_DOCUMENTO_PESSOAL[x.tipo]?.nome ?? x.tipo, numero: x.numero, ano: x.ano, dados: x.dados, emitidoPor: x.emitidoPor, criadoEm: x.criadoEm }))
  }

  /*
    Controlo das declarações (como no SIGP): todas as emitidas, com o número, a finalidade, quem emitiu e
    quantas vezes se imprimiram. q procura no nome, NIP, n.º de agente ou n.º da declaração.
  */
  async declaracoes(u, { q = '', tipo = '', de = '', ate = '' } = {}) {
    exigir(u, 'ver')
    const where = { serie: 'declaracao', ...(tipo ? { tipo } : {}) }
    if (de || ate) where.criadoEm = { ...(de ? { gte: new Date(`${de}T00:00:00Z`) } : {}), ...(ate ? { lte: new Date(`${ate}T23:59:59Z`) } : {}) }
    const l = await this.bd.documentoEmitido.findMany({ where, orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: 2000, include: { pessoa: { select: { id: true, nome: true, nip: true, numeroAgente: true, tipo: true, posto: true, ramo: true, fotoId: true, vinculo: true, cargo: { select: { nome: true } } } } } })
    const termo = q.trim().toLowerCase()
    const linhas = l.map((x) => ({
      id: x.id, tipo: x.tipo, nome: TIPOS_DOCUMENTO_PESSOAL[x.tipo]?.nome ?? x.tipo, numero: x.numero, ano: x.ano, referencia: `Nº${String(x.numero).padStart(3, '0')}/${String(x.ano).slice(-2)}`,
      finalidade: x.dados?.finalidade ?? '', dados: x.dados, emitidoPor: x.emitidoPor, criadoEm: x.criadoEm, impressoes: x.impressoes, ultimaImpressao: x.ultimaImpressao,
      pessoa: { ...x.pessoa, postoNome: x.pessoa.posto ? nomeDoPosto(x.pessoa.posto, x.pessoa.ramo) : '', cargoNome: x.pessoa.cargo?.nome ?? '', cargo: undefined },
    }))
    return termo ? linhas.filter((x) => [x.pessoa.nome, x.pessoa.nip, x.pessoa.numeroAgente, x.referencia, x.finalidade, x.nome].some((v) => String(v ?? '').toLowerCase().includes(termo))) : linhas
  }

  async registarImpressao(u, ids) {
    exigir(u, 'emitir')
    const r = await this.bd.documentoEmitido.updateMany({ where: { id: { in: ids } }, data: { impressoes: { increment: 1 }, ultimaImpressao: this.agora() } })
    await this.auditoria.registar(u, 'imprimir_declaracoes', `${r.count} declaração(ões)`, { ids })
    return { impressas: r.count }
  }
}
