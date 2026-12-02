import { Conflito } from '../../dominio/comum/erros.js'
import { Prisma, eDuplicado } from '../bd/prisma.js'
import { notasDoTrabalhoVisiveis } from '../../dominio/academico/atividades/trabalhos.js'
import { ordenarPorHierarquia } from '../../dominio/academico/pessoas/hierarquia.js'

const iso = (d) => (d ? new Date(d).toISOString() : null)
const num = (d) => (d === null || d === undefined ? null : Number(d))
const contaResumo = { select: { id: true, nome: true, numero: true, email: true } }
// os docentes das cadeiras levam também os dados da conta, só para o posto (assinar as pautas e as listas)
const docenteResumo = { select: { id: true, nome: true, numero: true, email: true, dados: true } }
// a conta com o posto (para a ordem hierárquica e as listas), sem os outros dados pessoais
const comPosto = { select: { ...contaResumo.select, dados: true } }
// o posto, o NIP e o ramo (a Polícia Nacional como PNA): para as pautas, como no arquivo
const resumoComPosto = ({ dados, ...e }) => ({ ...e, posto: dados?.posto ?? '', nip: dados?.nip ?? '', ramo: dados?.origem === 'policia' ? 'PNA' : dados?.ramo ?? '', ...(dados?.ordemUnidade !== undefined ? { ordemUnidade: dados.ordemUnidade } : {}) })

const ordemPapel = { regente: 0, assistente: 1 }
// junta duas listas de estudantes sem repetir, pela ordem hierárquica (posto e, no mesmo posto, nome)
const juntarEstudantes = (a, b) => ordenarPorHierarquia([...new Map([...a, ...b].map((e) => [e.id, e])).values()])
// ficheiros de uma pasta, por ordem
const FICHEIROS_PASTA = { ficheiros: { orderBy: { ordem: 'asc' }, include: { ficheiro: { select: { id: true, nome: true, tipo: true, tamanho: true } } } } }

// cadeira com a turma e os docentes alocados (regente primeiro); "docente" é o regente.
// docentes = só os aprovados pelo Comandante (dão acesso à cadeira); docentesPropostos = à espera dele
const cadeiraLinha = (c) => {
  if (!c) return c
  const todos = (c.docentes || [])
    .map((d) => ({ id: d.docente.id, nome: d.docente.nome, email: d.docente.email, numero: d.docente.numero, posto: d.docente.dados?.posto ?? '', papel: d.papel, horas: d.horas, estado: d.estado ?? 'aprovada' }))
    .sort((a, b) => ordemPapel[a.papel] - ordemPapel[b.papel] || a.nome.localeCompare(b.nome))
  const docentes = todos.filter((d) => d.estado === 'aprovada')
  const regente = docentes.find((d) => d.papel === 'regente') || null
  return {
    id: c.id, turmaId: c.turmaId, codigo: c.codigo, nome: c.nome, periodo: c.periodo, horas: c.horas, descricao: c.descricao,
    programa: c.programa ?? '', programaFicheiroId: c.programaFicheiroId ?? null,
    notasPublicadas: c.notasPublicadas ?? [], publicacaoPedida: c.publicacaoPedida ?? null,
    bloco: c.bloco ?? '', creditos: c.creditos ?? 0, horasContacto: c.horasContacto ?? 0, horasNaoContacto: c.horasNaoContacto ?? 0, tii: Boolean(c.tii),
    departamento: c.departamento ?? '',
    docentes, docente: regente, docentesPropostos: todos.filter((d) => d.estado !== 'aprovada'),
    turma: c.turma ? { id: c.turma.id, nome: c.turma.nome, curso: c.turma.curso, anoLetivo: c.turma.anoLetivo, anoCurricular: c.turma.anoCurricular, distribuicao: c.turma.distribuicao ?? null } : undefined,
  }
}
const comDocentes = { docentes: { include: { docente: docenteResumo } }, turma: true }

const duplicado = (mensagem) => (erro) => {
  if (eDuplicado(erro)) throw new Conflito(mensagem)
  throw erro
}

// Acesso aos dados do portal académico (turmas, cadeiras, materiais, notas, trabalhos, …)
export class RepositorioAcademico {
  constructor({ prisma }) {
    this.prisma = prisma
  }

  // ---------- turmas e matrículas ----------

  async listarTurmas() {
    const linhas = await this.prisma.turma.findMany({
      orderBy: [{ anoLetivo: 'desc' }, { nome: 'asc' }],
      // os estudantes da turma: as matrículas activas e as já concluídas (as turmas de anos anteriores têm-nas concluídas)
      include: { _count: { select: { matriculas: { where: { estado: { in: ['ativa', 'concluida', 'suspensa'] } } }, cadeiras: true } } },
    })
    return linhas.map((t) => ({ id: t.id, curso: t.curso, anoLetivo: t.anoLetivo, anoCurricular: t.anoCurricular, nome: t.nome, ativa: t.ativa, anoFinal: t.anoFinal, estudantes: t._count.matriculas, cadeiras: t._count.cadeiras }))
  }

  turma(id) {
    return this.prisma.turma.findUnique({ where: { id: Number(id) } })
  }

  criarTurma(dados) {
    return this.prisma.turma.create({ data: dados }).catch(duplicado('Já existe uma turma com este nome neste curso e ano lectivo.'))
  }

  atualizarTurma(id, dados) {
    return this.prisma.turma.update({ where: { id }, data: dados }).catch(duplicado('Já existe uma turma com este nome neste curso e ano lectivo.'))
  }

  async matriculasDaTurma(turmaId) {
    // com o posto, o ramo e o NIP (para procurar na turma)
    const linhas = await this.prisma.matricula.findMany({ where: { turmaId }, include: { estudante: { select: { ...contaResumo.select, dados: true, fotoCaminho: true } } }, orderBy: { estudante: { nome: 'asc' } } })
    return ordenarPorHierarquia(linhas, (m) => m.estudante).map((m) => ({ id: m.id, estado: m.estado, numero: m.numero ?? '', criadaEm: iso(m.criadaEm), estudante: { id: m.estudante.id, nome: m.estudante.nome, numero: m.estudante.numero, email: m.estudante.email, dados: m.estudante.dados ?? {}, temFoto: Boolean(m.estudante.fotoCaminho) } }))
  }

  async matriculasDoEstudante(estudanteId) {
    const linhas = await this.prisma.matricula.findMany({ where: { estudanteId }, include: { turma: true }, orderBy: { criadaEm: 'desc' } })
    return linhas.map((m) => ({ id: m.id, estado: m.estado, criadaEm: iso(m.criadaEm), turma: { id: m.turma.id, nome: m.turma.nome, curso: m.turma.curso, anoLetivo: m.turma.anoLetivo } }))
  }

  matricular(estudanteId, turmaId, numero = '') {
    return this.prisma.matricula.create({ data: { estudanteId, turmaId, numero } }).catch(duplicado('O estudante já está matriculado nesta turma.'))
  }

  // os números de matrícula já dados numa turma (para o seguinte não repetir)
  async numerosDaTurma(turmaId) {
    return (await this.prisma.matricula.findMany({ where: { turmaId, numero: { not: '' } }, select: { numero: true } })).map((x) => x.numero)
  }

  definirNumero(matriculaId, numero) {
    return this.prisma.matricula.update({ where: { id: matriculaId }, data: { numero } })
  }

  matricula(id) {
    return this.prisma.matricula.findUnique({ where: { id: Number(id) } })
  }

  alterarMatricula(id, estado) {
    return this.prisma.matricula.update({ where: { id }, data: { estado } })
  }

  // as notas já lançadas a um estudante nas cadeiras de uma turma (com notas, a matrícula não se apaga: anula-se)
  notasNaTurma(estudanteId, turmaId) {
    return this.prisma.notaPauta.count({ where: { estudanteId, cadeira: { turmaId }, OR: [{ p1: { not: null } }, { p2: { not: null } }, { exame: { not: null } }, { recurso: { not: null } }] } })
  }

  // tirar da turma quem foi matriculado por engano (sem notas): a matrícula e as linhas vazias das pautas
  apagarMatricula(m) {
    return this.prisma.$transaction([
      this.prisma.notaPauta.deleteMany({ where: { estudanteId: m.estudanteId, cadeira: { turmaId: m.turmaId } } }),
      this.prisma.matricula.delete({ where: { id: m.id } }),
    ])
  }

  /*
    Pôr outro estudante no lugar de um (desistiu, foi trocado): o novo fica com o número de matrícula; o que sai é
    apagado da turma ou, se já tinha notas, fica com a matrícula anulada (o histórico mantém-se).
  */
  async substituirMatricula(m, novoId, { comNotas }) {
    return this.prisma.$transaction(async (tx) => {
      if (comNotas) await tx.matricula.update({ where: { id: m.id }, data: { estado: 'anulada', numero: '' } })
      else {
        await tx.notaPauta.deleteMany({ where: { estudanteId: m.estudanteId, cadeira: { turmaId: m.turmaId } } })
        await tx.matricula.delete({ where: { id: m.id } })
      }
      return tx.matricula.create({ data: { estudanteId: novoId, turmaId: m.turmaId, numero: m.numero ?? '', estado: m.estado === 'anulada' ? 'ativa' : m.estado } })
    }).catch(duplicado('Esse estudante já está matriculado nesta turma.'))
  }

  // turmas em que o estudante tem matrícula ativa
  async turmasAtivas(estudanteId) {
    const linhas = await this.prisma.matricula.findMany({ where: { estudanteId, estado: 'ativa' }, select: { turmaId: true } })
    return linhas.map((l) => l.turmaId)
  }

  // todos os estudantes com alguma matrícula ativa (avisos gerais da Escola)
  async idsEstudantesAtivos() {
    const linhas = await this.prisma.matricula.findMany({ where: { estado: 'ativa', estudante: { ativo: true } }, distinct: ['estudanteId'], select: { estudanteId: true } })
    return linhas.map((l) => l.estudanteId)
  }

  // estudantes que entram na pauta: matrícula ativa ou já concluída (notas de anos anteriores)
  async estudantesDaPauta(turmaId) {
    const linhas = await this.prisma.matricula.findMany({
      where: { turmaId, estado: { in: ['ativa', 'concluida'] } },
      include: { estudante: comPosto },
      orderBy: { estudante: { nome: 'asc' } },
    })
    return ordenarPorHierarquia(linhas.map((m) => resumoComPosto(m.estudante)))
  }

  // matrículas de um estudante em todos os anos (percurso académico), da mais antiga para a mais recente
  async percursoDoEstudante(estudanteId) {
    const linhas = await this.prisma.matricula.findMany({
      where: { estudanteId, estado: { not: 'anulada' } },
      include: { turma: true },
      orderBy: [{ turma: { anoLetivo: 'asc' } }, { turma: { anoCurricular: 'asc' } }],
    })
    return linhas.map((m) => ({ id: m.id, estado: m.estado, turma: { id: m.turma.id, nome: m.turma.nome, curso: m.turma.curso, anoLetivo: m.turma.anoLetivo, anoCurricular: m.turma.anoCurricular } }))
  }

  // os estudantes da turma para as listas e os documentos: os activos e, nas turmas de anos anteriores, os que
  // concluíram (as contas já inactivas do histórico também contam)
  // os antigos alunos: as matrículas concluídas (e as das turmas que já não estão activas), com os dados de hoje
  async antigosAlunos() {
    const linhas = await this.prisma.matricula.findMany({
      where: { OR: [{ estado: 'concluida' }, { estado: 'ativa', turma: { ativa: false } }] },
      include: { estudante: { select: { ...contaResumo.select, dados: true, ativo: true } }, turma: { select: { id: true, nome: true, curso: true, anoLetivo: true } } },
    })
    return linhas.map((m) => ({ estudante: { ...m.estudante, dados: m.estudante.dados ?? {} }, turma: m.turma }))
  }

  async estudantesDaTurmaParaListas(turmaId) {
    const linhas = await this.prisma.matricula.findMany({
      where: { turmaId, estado: { in: ['ativa', 'concluida'] } },
      include: { estudante: comPosto },
      orderBy: { estudante: { nome: 'asc' } },
    })
    return ordenarPorHierarquia(linhas.map((m) => resumoComPosto(m.estudante)))
  }

  async estudantesAtivosDaTurma(turmaId) {
    const linhas = await this.prisma.matricula.findMany({
      where: { turmaId, estado: 'ativa', estudante: { ativo: true } },
      include: { estudante: comPosto },
      orderBy: { estudante: { nome: 'asc' } },
    })
    return ordenarPorHierarquia(linhas.map((m) => resumoComPosto(m.estudante)))
  }

  // presenças de várias cadeiras: [{ cadeiraId, estudanteId, estado }] (indicadores)
  async presencasDasCadeiras(cadeiraIds) {
    const l = await this.prisma.presenca.findMany({ where: { aula: { cadeiraId: { in: cadeiraIds } } }, select: { estudanteId: true, estado: true, aula: { select: { cadeiraId: true } } } })
    return l.map((p) => ({ cadeiraId: p.aula.cadeiraId, estudanteId: p.estudanteId, estado: p.estado }))
  }

  // último acesso ao portal de cada conta: { id: ISO | null }
  async ultimosAcessos(ids) {
    const l = await this.prisma.contaPortal.findMany({ where: { id: { in: ids } }, select: { id: true, ultimoAcesso: true } })
    return Object.fromEntries(l.map((c) => [c.id, iso(c.ultimoAcesso)]))
  }

  // estudantes de uma cadeira: os da turma (matrícula ativa) e os inscritos nela (inscrição ativa)
  async estudantesDaCadeira(cadeira) {
    const [daTurma, inscritos] = await Promise.all([
      this.estudantesAtivosDaTurma(cadeira.turmaId),
      this.prisma.inscricaoCadeira.findMany({ where: { cadeiraId: cadeira.id, estado: 'ativa', estudante: { ativo: true } }, include: { estudante: comPosto } }),
    ])
    return juntarEstudantes(daTurma, inscritos.map((i) => ({ ...resumoComPosto(i.estudante), inscrito: true })))
  }

  // estudantes que entram na pauta da cadeira (também os de matrícula concluída)
  async estudantesDaPautaDaCadeira(cadeira) {
    const [daTurma, inscritos] = await Promise.all([
      this.estudantesDaPauta(cadeira.turmaId),
      this.prisma.inscricaoCadeira.findMany({ where: { cadeiraId: cadeira.id, estado: 'ativa' }, include: { estudante: comPosto } }),
    ])
    return juntarEstudantes(daTurma, inscritos.map((i) => ({ ...resumoComPosto(i.estudante), inscrito: true })))
  }

  // ids das cadeiras onde o estudante está inscrito (fora da turma)
  async cadeirasInscritas(estudanteId) {
    const l = await this.prisma.inscricaoCadeira.findMany({ where: { estudanteId, estado: 'ativa' }, select: { cadeiraId: true } })
    return l.map((i) => i.cadeiraId)
  }

  // ---------- inscrições em cadeiras ----------

  async inscricoesDaCadeira(cadeiraId) {
    const l = await this.prisma.inscricaoCadeira.findMany({ where: { cadeiraId }, include: { estudante: contaResumo }, orderBy: { criadaEm: 'asc' } })
    return l.map((i) => ({ ...i, criadaEm: iso(i.criadaEm) }))
  }

  async inscricoesDoEstudante(estudanteId) {
    const l = await this.prisma.inscricaoCadeira.findMany({ where: { estudanteId }, include: { cadeira: { include: { turma: true } } }, orderBy: { criadaEm: 'asc' } })
    return l.map((i) => ({ ...i, criadaEm: iso(i.criadaEm) }))
  }

  async inscricao(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return this.prisma.inscricaoCadeira.findUnique({ where: { id: n } })
  }

  inscricaoDe(estudanteId, cadeiraId) {
    return this.prisma.inscricaoCadeira.findUnique({ where: { estudanteId_cadeiraId: { estudanteId, cadeiraId } } })
  }

  // grava a inscrição (reativa uma anulada)
  gravarInscricao(i) {
    const dados = { motivo: i.motivo, observacao: i.observacao, estado: i.estado }
    return this.prisma.inscricaoCadeira.upsert({
      where: { estudanteId_cadeiraId: { estudanteId: i.estudanteId, cadeiraId: i.cadeiraId } },
      create: { estudanteId: i.estudanteId, cadeiraId: i.cadeiraId, ...dados }, update: dados,
    })
  }

  // ---------- cadeiras ----------

  async cadeira(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return cadeiraLinha(await this.prisma.unidadeCurricular.findUnique({ where: { id: n }, include: comDocentes }))
  }

  async cadeirasDasTurmas(turmaIds) {
    const linhas = await this.prisma.unidadeCurricular.findMany({
      where: { turmaId: { in: turmaIds } }, include: comDocentes, orderBy: [{ periodo: 'asc' }, { nome: 'asc' }],
    })
    return linhas.map(cadeiraLinha)
  }

  // cadeiras onde o docente está alocado (regente ou assistente)
  async cadeirasDoDocente(docenteId) {
    const linhas = await this.prisma.unidadeCurricular.findMany({
      where: { docentes: { some: { docenteId, estado: 'aprovada' } } }, include: comDocentes, orderBy: [{ turma: { anoLetivo: 'desc' } }, { nome: 'asc' }],
    })
    return linhas.map(cadeiraLinha)
  }

  // todas as cadeiras (para a alocação de docentes), das turmas ativas primeiro
  async todasCadeiras({ soAtivas = false } = {}) {
    const linhas = await this.prisma.unidadeCurricular.findMany({
      where: soAtivas ? { turma: { ativa: true } } : {}, include: comDocentes,
      orderBy: [{ turma: { anoLetivo: 'desc' } }, { turma: { nome: 'asc' } }, { periodo: 'asc' }, { nome: 'asc' }],
    })
    return linhas.map(cadeiraLinha)
  }

  // publicação de notas pedida ao Comandante (null = nenhuma)
  async pedirPublicacao(cadeiraId, pedido) {
    await this.prisma.unidadeCurricular.update({ where: { id: cadeiraId }, data: { publicacaoPedida: pedido ?? Prisma.DbNull } })
  }

  // substitui a alocação de docentes de uma cadeira (cada um com o estado: proposta | aprovada)
  async definirDocentes(cadeiraId, docentes) {
    const p = this.prisma
    await p.$transaction([
      p.docencia.deleteMany({ where: { cadeiraId } }),
      p.docencia.createMany({ data: docentes.map((d) => ({ cadeiraId, ...d })) }),
    ])
  }

  criarCadeira(dados) {
    return this.prisma.unidadeCurricular.create({ data: dados }).catch(duplicado('Já existe uma cadeira com este código nesta turma.'))
  }

  atualizarCadeira(id, dados) {
    return this.prisma.unidadeCurricular.update({ where: { id }, data: dados }).catch(duplicado('Já existe uma cadeira com este código nesta turma.'))
  }

  apagarCadeira(id) {
    return this.prisma.unidadeCurricular.delete({ where: { id } })
  }

  // ---------- capítulos (secções) ----------

  secoes(cadeiraId) {
    return this.prisma.secaoCadeira.findMany({ where: { cadeiraId }, orderBy: [{ ordem: 'asc' }, { id: 'asc' }] })
  }

  secao(id) {
    const n = Number(id)
    return Number.isSafeInteger(n) && n > 0 ? this.prisma.secaoCadeira.findUnique({ where: { id: n } }) : null
  }

  async criarSecao(dados) {
    const ultima = await this.prisma.secaoCadeira.aggregate({ where: { cadeiraId: dados.cadeiraId }, _max: { ordem: true } })
    return this.prisma.secaoCadeira.create({ data: { ...dados, ordem: (ultima._max.ordem ?? 0) + 1 } })
  }

  atualizarSecao(id, dados) {
    return this.prisma.secaoCadeira.update({ where: { id }, data: dados })
  }

  // as atividades do capítulo apagado passam para a secção geral (onDelete: SetNull)
  apagarSecao(id) {
    return this.prisma.secaoCadeira.delete({ where: { id } })
  }

  async ordenarSecoes(cadeiraId, ids) {
    const p = this.prisma
    await p.$transaction(ids.map((id, i) => p.secaoCadeira.updateMany({ where: { id, cadeiraId }, data: { ordem: i + 1 } })))
  }

  // grava as restrições de acesso de uma atividade
  restringirAtividade(tipo, id, dados) {
    const modelo = { material: this.prisma.material, trabalho: this.prisma.trabalho, questionario: this.prisma.questionario, inquerito: this.prisma.inquerito, workshop: this.prisma.workshop }[tipo]
    return modelo.update({ where: { id }, data: dados })
  }

  // muda uma atividade (material, trabalho, questionário) de capítulo
  moverAtividade(tipo, id, secaoId) {
    const modelo = { material: this.prisma.material, trabalho: this.prisma.trabalho, questionario: this.prisma.questionario, inquerito: this.prisma.inquerito, workshop: this.prisma.workshop }[tipo]
    return modelo.update({ where: { id }, data: { secaoId } })
  }

  // ---------- materiais e avisos ----------

  #material(m, unicos = {}) {
    if (!m) return null
    const { ficheiros, ...resto } = m
    return {
      ...resto, publicadoEm: iso(m.publicadoEm), inicio: iso(m.inicio), disponivelDe: iso(m.disponivelDe),
      ficheiros: (ficheiros || []).map((x) => ({ id: x.ficheiro.id, nome: x.ficheiro.nome, tipo: x.ficheiro.tipo, tamanho: x.ficheiro.tamanho })),
      // material de um só ficheiro: nome e tipo, para o portal o mostrar na página (PDF, vídeo, imagem)
      ficheiro: m.ficheiroId ? unicos[m.ficheiroId] || null : null,
    }
  }

  // { id: { id, nome, tipo, tamanho } } dos ficheiros únicos destes materiais
  async #ficheirosUnicos(materiais) {
    const ids = [...new Set(materiais.map((m) => m?.ficheiroId).filter(Boolean))]
    if (!ids.length) return {}
    const linhas = await this.prisma.ficheiro.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true, tipo: true, tamanho: true } })
    return Object.fromEntries(linhas.map((f) => [f.id, f]))
  }

  async materiais(cadeiraId) {
    const linhas = await this.prisma.material.findMany({ where: { cadeiraId }, orderBy: [{ publicadoEm: 'asc' }, { id: 'asc' }], include: FICHEIROS_PASTA })
    const unicos = await this.#ficheirosUnicos(linhas)
    return linhas.map((m) => this.#material(m, unicos))
  }

  criarMaterial(dados) {
    return this.prisma.material.create({ data: dados })
  }

  // muda os campos e, numa pasta, junta e retira ficheiros
  async editarMaterial(id, dados, { juntar = [], retirar = [], ordemBase = 0 } = {}) {
    await this.prisma.$transaction([
      this.prisma.material.update({ where: { id }, data: dados }),
      this.prisma.materialFicheiro.deleteMany({ where: { materialId: id, ficheiroId: { in: retirar } } }),
      this.prisma.materialFicheiro.createMany({ data: juntar.map((ficheiroId, i) => ({ materialId: id, ficheiroId, ordem: ordemBase + i })) }),
    ])
  }

  async material(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    const m = await this.prisma.material.findUnique({ where: { id: n }, include: FICHEIROS_PASTA })
    return this.#material(m, await this.#ficheirosUnicos([m]))
  }

  apagarMaterial(id) {
    return this.prisma.material.delete({ where: { id } })
  }

  async avisosDaCadeira(cadeiraId) {
    const linhas = await this.prisma.avisoCadeira.findMany({ where: { cadeiraId }, orderBy: { criadoEm: 'desc' } })
    return linhas.map((a) => ({ ...a, criadoEm: iso(a.criadoEm) }))
  }

  criarAvisoCadeira(dados) {
    return this.prisma.avisoCadeira.create({ data: dados })
  }

  avisoCadeira(id) {
    return this.prisma.avisoCadeira.findUnique({ where: { id: Number(id) } })
  }

  apagarAvisoCadeira(id) {
    return this.prisma.avisoCadeira.delete({ where: { id } })
  }

  // avisos recentes das cadeiras indicadas (página inicial do portal)
  async avisosRecentes(cadeiraIds, limite = 6) {
    const linhas = await this.prisma.avisoCadeira.findMany({
      where: { cadeiraId: { in: cadeiraIds } }, orderBy: { criadoEm: 'desc' }, take: limite, include: { cadeira: { select: { nome: true } } },
    })
    return linhas.map((a) => ({ id: a.id, cadeiraId: a.cadeiraId, cadeira: a.cadeira.nome, titulo: a.titulo, texto: a.texto, criadoEm: iso(a.criadoEm) }))
  }

  async avisosGerais(turmaIds) {
    const linhas = await this.prisma.avisoGeral.findMany({
      where: { estado: 'publicado', OR: [{ turmaId: null }, ...(turmaIds ? [{ turmaId: { in: turmaIds } }] : [])] },
      orderBy: { criadoEm: 'desc' }, take: 50, include: { turma: { select: { nome: true } } },
    })
    return linhas.map((a) => ({ id: a.id, turmaId: a.turmaId, turma: a.turma?.nome || null, titulo: a.titulo, texto: a.texto, criadoEm: iso(a.criadoEm) }))
  }

  async todosAvisosGerais() {
    const linhas = await this.prisma.avisoGeral.findMany({ orderBy: { criadoEm: 'desc' }, take: 200, include: { turma: { select: { nome: true, anoLetivo: true } } } })
    return linhas.map((a) => ({ id: a.id, turmaId: a.turmaId, turma: a.turma?.nome || null, anoLetivo: a.turma?.anoLetivo ?? null, titulo: a.titulo, texto: a.texto, estado: a.estado, aprovacao: a.aprovacao, criadoEm: iso(a.criadoEm) }))
  }

  async avisoGeral(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    const a = await this.prisma.avisoGeral.findUnique({ where: { id: n }, include: { turma: { select: { nome: true } } } })
    return a && { id: a.id, turmaId: a.turmaId, turma: a.turma?.nome || null, titulo: a.titulo, texto: a.texto, estado: a.estado, aprovacao: a.aprovacao, criadoEm: iso(a.criadoEm) }
  }

  // avisos gerais à espera do Comandante
  async avisosGeraisPendentes() {
    const linhas = await this.prisma.avisoGeral.findMany({ where: { estado: 'pendente' }, orderBy: { criadoEm: 'asc' }, include: { turma: { select: { nome: true } } } })
    return linhas.map((a) => ({ id: a.id, turmaId: a.turmaId, turma: a.turma?.nome || null, titulo: a.titulo, texto: a.texto, aprovacao: a.aprovacao, criadoEm: iso(a.criadoEm) }))
  }

  contarAvisosGeraisPendentes() {
    return this.prisma.avisoGeral.count({ where: { estado: 'pendente' } })
  }

  criarAvisoGeral(dados) {
    return this.prisma.avisoGeral.create({ data: { ...dados, aprovacao: dados.aprovacao ?? Prisma.DbNull } })
  }

  decidirAvisoGeral(id, estado, aprovacao) {
    return this.prisma.avisoGeral.update({ where: { id: Number(id) }, data: { estado, aprovacao } })
  }

  apagarAvisoGeral(id) {
    return this.prisma.avisoGeral.deleteMany({ where: { id: Number(id) } })
  }

  // ---------- pautas ----------

  #linhaPauta(n) {
    return { estudanteId: n.estudanteId, cadeiraId: n.cadeiraId, p1: num(n.p1), p2: num(n.p2), exame: num(n.exame), recurso: num(n.recurso), observacao: n.observacao }
  }

  // notas de uma cadeira: { [estudanteId]: { p1, p2, exame, recurso, observacao } }
  async pautaDaCadeira(cadeiraId) {
    const linhas = await this.prisma.notaPauta.findMany({ where: { cadeiraId } })
    return Object.fromEntries(linhas.map((n) => [n.estudanteId, this.#linhaPauta(n)]))
  }

  // notas de um estudante: { [cadeiraId]: { p1, p2, exame, recurso, observacao } }
  async notasDoEstudante(estudanteId, cadeiraIds) {
    const linhas = await this.prisma.notaPauta.findMany({ where: { estudanteId, cadeiraId: { in: cadeiraIds } } })
    return Object.fromEntries(linhas.map((n) => [n.cadeiraId, this.#linhaPauta(n)]))
  }

  // grava a pauta de uma cadeira de uma só vez (linha sem notas nem observação é apagada)
  async gravarPauta(cadeiraId, linhas) {
    const p = this.prisma
    await p.$transaction(linhas.map(({ estudanteId, ...notas }) => {
      const vazia = ['p1', 'p2', 'exame', 'recurso'].every((k) => notas[k] === null) && !notas.observacao
      return vazia
        ? p.notaPauta.deleteMany({ where: { cadeiraId, estudanteId } })
        : p.notaPauta.upsert({ where: { cadeiraId_estudanteId: { cadeiraId, estudanteId } }, create: { cadeiraId, estudanteId, ...notas }, update: notas })
    }))
  }

  // composição das componentes calculadas: { p1: [{ tipo, id, peso }], … }
  async composicoes(cadeiraId) {
    const linhas = await this.prisma.composicaoNota.findMany({ where: { cadeiraId } })
    return Object.fromEntries(linhas.map((l) => [l.componente, l.itens]))
  }

  guardarComposicao(cadeiraId, componente, itens) {
    if (!itens) return this.prisma.composicaoNota.deleteMany({ where: { cadeiraId, componente } })
    return this.prisma.composicaoNota.upsert({ where: { cadeiraId_componente: { cadeiraId, componente } }, create: { cadeiraId, componente, itens }, update: { itens } })
  }

  // escreve na pauta os valores calculados de uma componente ({ estudanteId: valor | null })
  async gravarComponente(cadeiraId, componente, valores) {
    const p = this.prisma
    await p.$transaction(Object.entries(valores).map(([id, valor]) => p.notaPauta.upsert({
      where: { cadeiraId_estudanteId: { cadeiraId, estudanteId: Number(id) } },
      create: { cadeiraId, estudanteId: Number(id), [componente]: valor },
      update: { [componente]: valor },
    })))
  }

  publicarNotas(cadeiraId, componentes) {
    return this.prisma.unidadeCurricular.update({ where: { id: cadeiraId }, data: { notasPublicadas: componentes } })
  }

  // ---------- trabalhos e entregas ----------

  async trabalhos(cadeiraId) {
    const linhas = await this.prisma.trabalho.findMany({ where: { cadeiraId }, orderBy: { prazo: 'asc' } })
    return linhas.map((t) => ({ ...t, prazo: iso(t.prazo), criadoEm: iso(t.criadoEm) }))
  }

  async trabalho(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    const t = await this.prisma.trabalho.findUnique({ where: { id: n } })
    return t && { ...t, prazo: iso(t.prazo), criadoEm: iso(t.criadoEm) }
  }

  criarTrabalho(dados) {
    return this.prisma.trabalho.create({ data: dados })
  }

  atualizarTrabalho(id, dados) {
    return this.prisma.trabalho.update({ where: { id }, data: dados })
  }

  apagarTrabalho(id) {
    return this.prisma.trabalho.delete({ where: { id } })
  }

  // próximos prazos de trabalhos nas cadeiras indicadas
  async proximosPrazos(cadeiraIds, desde, limite = 8) {
    const linhas = await this.prisma.trabalho.findMany({
      where: { cadeiraId: { in: cadeiraIds }, prazo: { gte: desde } }, orderBy: { prazo: 'asc' }, take: limite, include: { cadeira: { select: { nome: true } } },
    })
    return linhas.map((t) => ({ id: t.id, cadeiraId: t.cadeiraId, cadeira: t.cadeira.nome, titulo: t.titulo, prazo: iso(t.prazo) }))
  }

  paraEntrega = (e) => e && ({
    id: e.id, trabalhoId: e.trabalhoId, estudanteId: e.estudanteId, texto: e.texto, comentario: e.comentario,
    ficheiros: (e.ficheiros || []).sort((x, y) => x.ordem - y.ordem).map((f) => ({ id: f.ficheiro.id, nome: f.ficheiro.nome, tipo: f.ficheiro.tipo, tamanho: f.ficheiro.tamanho })),
    entregueEm: iso(e.entregueEm), nota: num(e.nota), correcao: e.correcao, corrigidaEm: iso(e.corrigidaEm),
    correcaoFicheiroId: e.correcaoFicheiroId, grelha: e.grelha || {}, anotacoes: e.anotacoes || {},
    ...(e.estudante ? { estudante: e.estudante } : {}),
    grupoId: e.grupoId ?? null,
    ...(e.grupo ? { grupo: { id: e.grupo.id, nome: e.grupo.nome, membros: e.grupo.membros.map((m) => m.estudanteId) } } : {}),
  })

  #comFicheiros = {
    ficheiros: { include: { ficheiro: { select: { id: true, nome: true, tipo: true, tamanho: true } } } },
    grupo: { select: { id: true, nome: true, membros: { select: { estudanteId: true } } } },
  }

  async entregaDoEstudante(trabalhoId, estudanteId) {
    return this.paraEntrega(await this.prisma.entrega.findUnique({ where: { trabalhoId_estudanteId: { trabalhoId, estudanteId } }, include: this.#comFicheiros }))
  }

  // entregas do estudante (as suas e as do seu grupo, nos trabalhos em grupo): { trabalhoId: entrega }
  async entregasDoEstudante(estudanteId, trabalhoIds) {
    const grupos = (await this.prisma.membroGrupo.findMany({ where: { estudanteId }, select: { grupoId: true } })).map((m) => m.grupoId)
    const linhas = await this.prisma.entrega.findMany({
      where: { trabalhoId: { in: trabalhoIds }, OR: [{ estudanteId, grupoId: null }, { grupoId: { in: grupos }, trabalho: { emGrupo: true } }] },
      include: this.#comFicheiros,
    })
    return Object.fromEntries(linhas.map((e) => [e.trabalhoId, this.paraEntrega(e)]))
  }

  // entrega de cada estudante num trabalho (a do grupo vale para todos os membros): { estudanteId: entrega }
  async entregasPorEstudante(trabalhoId) {
    const r = {}
    for (const e of await this.entregasDoTrabalho(trabalhoId)) {
      for (const id of e.grupo ? e.grupo.membros : [e.estudanteId]) r[id] = e
      r[e.estudanteId] ??= e
    }
    return r
  }

  temEntregasDoGrupo(grupoId) {
    return this.prisma.entrega.count({ where: { grupoId } }).then((n) => n > 0)
  }

  async entregaDoGrupo(trabalhoId, grupoId) {
    return this.paraEntrega(await this.prisma.entrega.findUnique({ where: { trabalhoId_grupoId: { trabalhoId, grupoId } }, include: this.#comFicheiros }))
  }

  async entregasDoTrabalho(trabalhoId) {
    const linhas = await this.prisma.entrega.findMany({ where: { trabalhoId }, include: { estudante: contaResumo, ...this.#comFicheiros }, orderBy: { entregueEm: 'asc' } })
    return linhas.map((e) => this.paraEntrega(e))
  }

  async entrega(id) {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n < 1) return null
    return this.paraEntrega(await this.prisma.entrega.findUnique({ where: { id: n }, include: this.#comFicheiros }))
  }

  // entrega (ou substitui a anterior, enquanto o prazo permitir): ficheiros e/ou texto
  // entregueEm: a hora do relógio do serviço (a mesma com que se verificou o prazo)
  async gravarEntrega({ trabalhoId, estudanteId, grupoId = null, ficheiroIds, texto, comentario, entregueEm = new Date() }) {
    const p = this.prisma
    const e = await p.$transaction(async (tx) => {
      const limpar = { texto, comentario, entregueEm, nota: null, correcao: '', corrigidaEm: null, correcaoFicheiroId: null, grelha: {} }
      // em grupo: uma só entrega do grupo; quem entregou por último fica como autor
      const x = grupoId
        ? await tx.entrega.upsert({ where: { trabalhoId_grupoId: { trabalhoId, grupoId } }, create: { trabalhoId, estudanteId, grupoId, texto, comentario, entregueEm }, update: { ...limpar, estudanteId } })
        : await tx.entrega.upsert({ where: { trabalhoId_estudanteId: { trabalhoId, estudanteId } }, create: { trabalhoId, estudanteId, texto, comentario, entregueEm }, update: limpar })
      await tx.entregaFicheiro.deleteMany({ where: { entregaId: x.id } })
      if (ficheiroIds.length) await tx.entregaFicheiro.createMany({ data: ficheiroIds.map((ficheiroId, ordem) => ({ entregaId: x.id, ficheiroId, ordem })) })
      return x
    })
    return this.entrega(e.id)
  }

  async corrigirEntrega(id, dados) {
    await this.prisma.entrega.update({ where: { id }, data: { ...dados, corrigidaEm: new Date() } })
    return this.entrega(id)
  }

  // ---------- prorrogações de prazo ----------

  async prorrogacoes(trabalhoId) {
    const linhas = await this.prisma.prorrogacao.findMany({ where: { trabalhoId } })
    return Object.fromEntries(linhas.map((p) => [p.estudanteId, { prazo: iso(p.prazo), motivo: p.motivo }]))
  }

  async prorrogacao(trabalhoId, estudanteId) {
    const p = await this.prisma.prorrogacao.findUnique({ where: { trabalhoId_estudanteId: { trabalhoId, estudanteId } } })
    return p && { prazo: iso(p.prazo), motivo: p.motivo }
  }

  // prorrogações de um estudante em vários trabalhos: { trabalhoId: { prazo } }
  async prorrogacoesDoEstudante(estudanteId, trabalhoIds) {
    const linhas = await this.prisma.prorrogacao.findMany({ where: { estudanteId, trabalhoId: { in: trabalhoIds } } })
    return Object.fromEntries(linhas.map((p) => [p.trabalhoId, { prazo: iso(p.prazo), motivo: p.motivo }]))
  }

  definirProrrogacao(trabalhoId, estudanteId, dados) {
    if (!dados) return this.prisma.prorrogacao.deleteMany({ where: { trabalhoId, estudanteId } })
    return this.prisma.prorrogacao.upsert({ where: { trabalhoId_estudanteId: { trabalhoId, estudanteId } }, create: { trabalhoId, estudanteId, ...dados }, update: dados })
  }

  // ---------- horário ----------

  async horariosDasCadeiras(cadeiraIds) {
    const linhas = await this.prisma.horario.findMany({
      where: { cadeiraId: { in: cadeiraIds } }, orderBy: [{ diaSemana: 'asc' }, { inicio: 'asc' }], include: { cadeira: { select: { nome: true, codigo: true } } },
    })
    return linhas.map((h) => ({ id: h.id, cadeiraId: h.cadeiraId, cadeira: h.cadeira.nome, codigo: h.cadeira.codigo, diaSemana: h.diaSemana, inicio: h.inicio, fim: h.fim, sala: h.sala }))
  }

  criarHorario(dados) {
    return this.prisma.horario.create({ data: dados })
  }

  apagarHorario(id) {
    return this.prisma.horario.deleteMany({ where: { id: Number(id) } })
  }

  // ---------- aulas e presenças ----------

  async aulas(cadeiraId) {
    const linhas = await this.prisma.aula.findMany({ where: { cadeiraId }, orderBy: { data: 'desc' }, include: { presencas: true } })
    return linhas.map((a) => ({ id: a.id, data: a.data, sumario: a.sumario, presencas: Object.fromEntries(a.presencas.map((p) => [p.estudanteId, p.estado])) }))
  }

  aula(id) {
    return this.prisma.aula.findUnique({ where: { id: Number(id) } })
  }

  // uma presença (presenças rápidas por código): fica «presente», sem mexer nas outras
  marcarPresenca(aulaId, estudanteId, estado) {
    return this.prisma.presenca.upsert({ where: { aulaId_estudanteId: { aulaId, estudanteId } }, create: { aulaId, estudanteId, estado }, update: { estado } })
  }

  async registarAula({ cadeiraId, data, sumario, presencas }) {
    const p = this.prisma
    return p.$transaction(async (tx) => {
      const aula = await tx.aula.create({ data: { cadeiraId, data, sumario } })
      if (presencas.length) await tx.presenca.createMany({ data: presencas.map((x) => ({ aulaId: aula.id, estudanteId: x.estudanteId, estado: x.estado })) })
      return aula
    })
  }

  async atualizarAula(id, { sumario, presencas }) {
    const p = this.prisma
    await p.$transaction([
      p.aula.update({ where: { id }, data: { sumario } }),
      p.presenca.deleteMany({ where: { aulaId: id } }),
      p.presenca.createMany({ data: presencas.map((x) => ({ aulaId: id, estudanteId: x.estudanteId, estado: x.estado })) }),
    ])
  }

  apagarAula(id) {
    return this.prisma.aula.delete({ where: { id } })
  }

  async presencasDoEstudante(estudanteId, cadeiraIds) {
    const linhas = await this.prisma.presenca.findMany({
      where: { estudanteId, aula: { cadeiraId: { in: cadeiraIds } } }, include: { aula: { select: { cadeiraId: true, data: true, sumario: true } } },
    })
    return linhas.map((p) => ({ cadeiraId: p.aula.cadeiraId, data: p.aula.data, sumario: p.aula.sumario, estado: p.estado }))
  }

  // ---------- pedidos ----------

  async pedidos({ estudanteId, estado } = {}) {
    const linhas = await this.prisma.pedido.findMany({
      where: { ...(estudanteId ? { estudanteId } : {}), ...(estado ? { estado } : {}) },
      orderBy: { criadoEm: 'desc' }, take: 1000, include: { estudante: contaResumo },
    })
    return linhas.map((p) => ({ ...p, criadoEm: iso(p.criadoEm), atualizadoEm: iso(p.atualizadoEm) }))
  }

  pedido(id) {
    return this.prisma.pedido.findUnique({ where: { id: Number(id) } })
  }

  criarPedido(dados) {
    return this.prisma.pedido.create({ data: dados })
  }

  atualizarPedido(id, dados) {
    return this.prisma.pedido.update({ where: { id }, data: { ...dados, atualizadoEm: new Date() } })
  }

  // ---------- ficheiros privados ----------

  criarFicheiro(dados) {
    return this.prisma.ficheiro.create({ data: dados })
  }

  ficheiro(id) {
    return /^[0-9a-f-]{36}$/.test(String(id)) ? this.prisma.ficheiro.findUnique({ where: { id: String(id) } }) : null
  }

  // ---------- vídeos curtos (como os estados do WhatsApp) ----------

  criarVideoCurto(dados) {
    return this.prisma.videoCurto.create({ data: dados })
  }

  videoCurto(id) {
    return this.prisma.videoCurto.findUnique({ where: { id } })
  }

  apagarVideoCurto(id) {
    return this.prisma.videoCurto.delete({ where: { id } })
  }

  // os vídeos destas cadeiras desde a data, do mais recente, com o nome de quem os publicou
  async videosCurtos(cadeiraIds, desde, limite = 200) {
    const l = await this.prisma.videoCurto.findMany({
      where: { cadeiraId: { in: cadeiraIds }, criadoEm: { gte: desde } },
      orderBy: { criadoEm: 'desc' }, take: limite,
      include: { cadeira: { select: { id: true, nome: true, codigo: true } } },
    })
    const autores = new Map((await this.prisma.contaPortal.findMany({ where: { id: { in: [...new Set(l.map((v) => v.autorId).filter(Boolean))] } }, select: { id: true, nome: true } })).map((c) => [c.id, c.nome]))
    return l.map((v) => ({ ...v, autor: autores.get(v.autorId) ?? '' }))
  }

  // a que pertence um ficheiro (para decidir quem o pode descarregar)
  async usoDoFicheiro(id) {
    const p = this.prisma
    const [material, trabalho, entrega, pedido, programa, workshop, anexo, video, enunciado, plano] = await Promise.all([
      p.material.findFirst({ where: { OR: [{ ficheiroId: id }, { ficheiros: { some: { ficheiroId: id } } }] }, select: { id: true, cadeiraId: true, secao: { select: { visivel: true } } } }),
      p.trabalho.findFirst({ where: { ficheiroId: id }, select: { id: true, cadeiraId: true, secao: { select: { visivel: true } } } }),
      p.entrega.findFirst({ where: { OR: [{ ficheiros: { some: { ficheiroId: id } } }, { correcaoFicheiroId: id }] }, select: { estudanteId: true, correcaoFicheiroId: true, trabalho: { select: { cadeiraId: true, anonimo: true, notasOcultas: true, notasLibertadasEm: true } }, grupo: { select: { membros: { select: { estudanteId: true } } } } } }),
      p.pedido.findFirst({ where: { ficheiroId: id }, select: { estudanteId: true } }),
      p.unidadeCurricular.findFirst({ where: { programaFicheiroId: id }, select: { id: true } }),
      p.submissaoWorkshop.findFirst({ where: { ficheiroId: id }, select: { estudanteId: true, workshop: { select: { cadeiraId: true } }, avaliacoes: { select: { avaliadorId: true } } } }),
      p.forumAnexo.findUnique({ where: { ficheiroId: id }, select: { topico: { select: { cadeiraId: true } }, resposta: { select: { topico: { select: { cadeiraId: true } } } } } }),
      p.videoCurto.findFirst({ where: { OR: [{ ficheiroId: id }, { capaId: id }] }, select: { cadeiraId: true } }),
      p.enunciadoProva.findUnique({ where: { ficheiroId: id }, select: { cadeiraId: true } }),
      p.planoCurso.findFirst({ where: { ficheiroId: id }, select: { curso: true, anoLetivo: true } }),
    ])
    if (material) return { tipo: 'material', cadeiraId: material.cadeiraId, escondido: material.secao?.visivel === false, atividade: `material-${material.id}` }
    if (trabalho) return { tipo: 'enunciado', cadeiraId: trabalho.cadeiraId, escondido: trabalho.secao?.visivel === false, atividade: `trabalho-${trabalho.id}` }
    if (entrega) return { tipo: 'entrega', cadeiraId: entrega.trabalho.cadeiraId, estudanteId: entrega.estudanteId, correcaoPorLibertar: entrega.correcaoFicheiroId === id && !notasDoTrabalhoVisiveis(entrega.trabalho), estudantes: entrega.grupo ? entrega.grupo.membros.map((m) => m.estudanteId) : [entrega.estudanteId] }
    if (pedido) return { tipo: 'pedido', estudanteId: pedido.estudanteId }
    if (programa) return { tipo: 'programa', cadeiraId: programa.id }
    if (workshop) return { tipo: 'workshop', cadeiraId: workshop.workshop.cadeiraId, estudantes: [workshop.estudanteId, ...workshop.avaliacoes.map((a) => a.avaliadorId)] }
    if (anexo) return { tipo: 'forum', cadeiraId: anexo.topico?.cadeiraId ?? anexo.resposta.topico.cadeiraId }
    if (video) return { tipo: 'video_curto', cadeiraId: video.cadeiraId }
    if (enunciado) return { tipo: 'enunciado_prova', cadeiraId: enunciado.cadeiraId }
    if (plano) return { tipo: 'plano_curso', curso: plano.curso, anoLetivo: plano.anoLetivo }
    return null
  }
}
