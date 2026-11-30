import fs from 'node:fs'
import path from 'node:path'
import { exigir } from './sessao.js'
import { VINCULOS } from '../dominio/pessoal/ficha.js'

/*
  Estatísticas das alterações feitas nas fichas, num período (pela auditoria e pela história das fichas):
  quantas fichas se criaram e alteraram, por mês, por utilizador, que dados mudam mais, em que fichas (militares,
  civis, agregados…, por unidade) e os movimentos da carreira (promoções, nomeações…). Só números e nomes: nenhum
  dado pessoal das fichas sai daqui.
*/
const ACOES = {
  criar_ficha: 'Ficha criada', editar_ficha: 'Dados alterados', mudar_foto: 'Fotografia', adicionar_evento: 'Registo na história',
  remover_evento: 'Registo removido da história', remover_curso: 'Curso removido', terminar_graduacao: 'Graduação terminada',
  ligar_domiciliar: 'Domiciliar ligado ao oficial', importar_excel: 'Importação de Excel', aplicar_extracto: 'Extracto aplicado',
  anexar_documento: 'Documento anexado ao processo', remover_documento: 'Documento retirado do processo',
}
const CAMPOS = {
  nome: 'Nome', nomeGuerra: 'Nome de guerra', nip: 'NIP', numeroAgente: 'N.º de agente', bi: 'BI', tipo: 'Tipo', vinculo: 'Função na Escola',
  outrosVinculos: 'Outras funções', ramo: 'Ramo', posto: 'Posto', fps: 'Forma de serviço', quadroEspecial: 'Quadro especial', especialidade: 'Especialidade',
  situacao: 'Situação', efectividade: 'Efectividade', estado: 'Estado', unidadeId: 'Unidade', cargoId: 'Cargo', dataCargo: 'No cargo desde',
  dataNascimento: 'Data de nascimento', genero: 'Género', estadoCivil: 'Estado civil', naturalidade: 'Naturalidade', provincia: 'Província',
  municipio: 'Município', comuna: 'Comuna', pai: 'Pai', mae: 'Mãe', telefone: 'Telefone', telefoneAlternativo: 'Telefone alternativo',
  email: 'E-mail', emailPessoal: 'E-mail pessoal', morada: 'Morada', habilitacao: 'Habilitações', areaFormacao: 'Área de formação',
  dataIngresso: 'Data de ingresso', dataIngressoQP: 'Ingresso no QP', dataAntiguidadePosto: 'Antiguidade no posto', carreiraCivil: 'Carreira (civis)',
  categoriaCivil: 'Categoria (civis)', vinculoCivil: 'Vínculo (civis)', dataAdmissao: 'Admissão (civis)', dataCategoria: 'Na categoria desde',
  conjuge: 'Cônjuge', agregado: 'Agregado familiar', banco: 'Banco', iban: 'IBAN', numeroConta: 'N.º de conta', vencimento: 'Vencimento',
  ativo: 'Saída / regresso', motivoSaida: 'Motivo da saída', tipoDocente: 'Tipo de docente', categoriaDocente: 'Categoria de docente',
  funcaoActual: 'Função actual', observacoes: 'Observações', nacionalidade: 'Nacionalidade', paisNascimento: 'País de nascimento',
}
const EVENTOS = { promocao: 'Promoções', graduacao: 'Graduações', nomeacao: 'Nomeações', exoneracao: 'Exonerações', progressao: 'Progressões (civis)', situacao: 'Reserva / reforma', colocacao: 'Entradas na Escola', saida: 'Saídas da Escola', curso: 'Cursos', louvor: 'Louvores', punicao: 'Punições' }
const nomeCampo = (k) => CAMPOS[k] ?? k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
const contar = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n)
const lista = (m, rotulo = (k) => k) => [...m].map(([k, v]) => ({ chave: k, rotulo: rotulo(k), valor: v })).sort((a, b) => b.valor - a.valor)

export class ServicoEstatisticasFichas {
  constructor({ bd, pastaFotos = null }) {
    Object.assign(this, { bd, pastaFotos })
  }

  /*
    As fotografias que estão mesmo nas fichas de hoje (fichas activas): com fotografia ligada e o ficheiro no disco,
    ligada mas sem o ficheiro (para pôr de novo) e sem fotografia, por tipo (militares, agregados, civis…).
  */
  async #fotografias() {
    const ps = await this.bd.pessoa.findMany({ where: { ativo: true }, select: { tipo: true, vinculo: true, fotoId: true } })
    const grupos = new Map()
    for (const p of ps) {
      const g = p.vinculo === 'agregado' ? 'Militares agregados' : p.vinculo === 'domiciliar' ? 'Domiciliares' : p.vinculo === 'estudante' ? 'Estudantes' : p.vinculo === 'docente' ? 'Docentes de fora' : p.tipo === 'militar' ? 'Militares' : 'Civis'
      const x = grupos.get(g) ?? { grupo: g, total: 0, comFotografia: 0, semFicheiro: 0, semFotografia: 0 }
      x.total++
      if (!p.fotoId) x.semFotografia++
      else if (this.pastaFotos && !fs.existsSync(path.join(this.pastaFotos, path.basename(p.fotoId)))) x.semFicheiro++
      else x.comFotografia++
      grupos.set(g, x)
    }
    const l = [...grupos.values()].sort((a, b) => b.total - a.total)
    const soma = (k) => l.reduce((n, x) => n + x[k], 0)
    return { grupos: l, total: soma('total'), comFotografia: soma('comFotografia'), semFicheiro: soma('semFicheiro'), semFotografia: soma('semFotografia') }
  }

  async calcular(u, { de, ate } = {}) {
    exigir(u, 'supervisionar')
    const hoje = new Date()
    const fim = ate ? new Date(`${ate}T23:59:59.999Z`) : hoje
    const inicio = de ? new Date(`${de}T00:00:00Z`) : new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() - 11, 1))
    const registos = await this.bd.auditoria.findMany({ where: { acao: { in: Object.keys(ACOES) }, quando: { gte: inicio, lte: fim } }, select: { quando: true, utilizador: true, acao: true, alvo: true, detalhes: true }, orderBy: { quando: 'asc' } })
    const idDe = (alvo) => { const m = /#(\d+)\)?/.exec(alvo ?? ''); return m ? Number(m[1]) : null }
    const ids = [...new Set(registos.map((r) => idDe(r.alvo)).filter(Boolean))]
    const [pessoas, utilizadores, eventos] = await Promise.all([
      ids.length ? this.bd.pessoa.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true, tipo: true, vinculo: true, ativo: true, unidade: { select: { nome: true } } } }) : [],
      this.bd.utilizador.findMany({ select: { email: true, nome: true } }),
      this.bd.evento.findMany({ where: { data: { gte: inicio, lte: fim } }, select: { tipo: true, data: true } }),
    ])
    const porId = new Map(pessoas.map((p) => [p.id, p]))
    const nomeUtilizador = new Map(utilizadores.map((x) => [x.email, x.nome]))

    // os meses do período (também os que não tiveram nada)
    const meses = []
    for (let d = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1)); d <= fim; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) meses.push(d.toISOString().slice(0, 7))
    const porMes = new Map(meses.map((m) => [m, { mes: m, criadas: 0, alteradas: 0, outras: 0, fichas: new Set() }]))
    const porAcao = new Map()
    const porCampo = new Map()
    const porUtilizador = new Map()
    const porTipo = new Map()
    const porUnidade = new Map()
    const porFicha = new Map()
    const fichas = new Set()
    let criadas = 0
    let fotosPorPessoas = 0

    for (const r of registos) {
      const id = idDe(r.alvo)
      const mes = r.quando.toISOString().slice(0, 7)
      const m = porMes.get(mes)
      const tipoRegisto = r.acao === 'criar_ficha' ? 'criadas' : r.acao === 'editar_ficha' ? 'alteradas' : 'outras'
      if (m) { m[tipoRegisto]++; if (id) m.fichas.add(id) }
      if (r.acao === 'criar_ficha') criadas++
      contar(porAcao, r.acao)
      const q = porUtilizador.get(r.utilizador) ?? { utilizador: r.utilizador, nome: nomeUtilizador.get(r.utilizador) ?? r.utilizador, total: 0, criadas: 0, alteradas: 0, outras: 0, fichas: new Set() }
      q.total++
      q[tipoRegisto]++
      if (id) q.fichas.add(id)
      porUtilizador.set(r.utilizador, q)
      if (r.acao === 'editar_ficha') for (const c of Array.isArray(r.detalhes?.campos) ? r.detalhes.campos : []) contar(porCampo, c)
      if (r.acao === 'mudar_foto') { contar(porCampo, 'fotografia'); if (!/^carregamento/i.test(r.utilizador)) fotosPorPessoas++ }
      if (!id) continue
      fichas.add(id)
      contar(porFicha, id)
      const p = porId.get(id)
      const tipo = !p ? 'Ficha já apagada' : p.vinculo === 'agregado' ? 'Militares agregados' : p.vinculo === 'domiciliar' ? 'Domiciliares' : p.vinculo === 'estudante' ? 'Estudantes' : p.vinculo === 'docente' ? 'Docentes de fora' : p.tipo === 'militar' ? 'Militares' : 'Civis'
      contar(porTipo, tipo)
      contar(porUnidade, p?.unidade?.nome || 'Sem unidade')
    }
    const porEvento = new Map()
    for (const e of eventos) contar(porEvento, e.tipo)

    return {
      periodo: { de: inicio.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10) },
      // fotografiasMudadas: as que os utilizadores puseram ou mudaram (a carga das relações nominais conta à parte)
      totais: { registos: registos.length, criadas, fichasAlteradas: fichas.size, utilizadores: porUtilizador.size, fotografiasMudadas: fotosPorPessoas, fotografiasDaCarga: (porAcao.get('mudar_foto') ?? 0) - fotosPorPessoas, movimentos: eventos.length },
      fotografias: await this.#fotografias(),
      porMes: [...porMes.values()].map(({ fichas: f, ...m }) => ({ ...m, fichas: f.size })),
      porAcao: lista(porAcao, (k) => ACOES[k] ?? k),
      porCampo: lista(porCampo, (k) => (k === 'fotografia' ? 'Fotografia' : nomeCampo(k))),
      porUtilizador: [...porUtilizador.values()].map(({ fichas: f, ...q }) => ({ ...q, fichas: f.size })).sort((a, b) => b.total - a.total),
      porTipo: lista(porTipo),
      porUnidade: lista(porUnidade).slice(0, 30),
      maisAlteradas: lista(porFicha).slice(0, 15).map((x) => { const p = porId.get(x.chave); return { id: x.chave, nome: p?.nome ?? `Ficha #${x.chave}`, vinculo: p ? VINCULOS[p.vinculo] ?? p.vinculo : '', unidade: p?.unidade?.nome ?? '', valor: x.valor } }),
      movimentos: lista(porEvento, (k) => EVENTOS[k] ?? k),
    }
  }
}
