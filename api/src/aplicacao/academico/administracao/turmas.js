import { Conflito, ErroValidacao, NaoEncontrado } from '../../../dominio/comum/erros.js'
import { escolha, texto } from '../../../dominio/academico/comum/validacao.js'
import { termosDoPlano } from '../../../dominio/academico/avaliacao/planoCurso.js'
import { comparador, termosDe } from '../../../dominio/comum/procura.js'

// a duração do curso em meses, do texto da ficha do curso («10 meses», «2 anos»); sem ela, null
export function mesesDoCurso(curso) {
  const t = String(curso?.dados?.duracao ?? curso?.duracao ?? '').toLowerCase()
  const m = /(\d+)\s*m[eê]s/.exec(t)
  if (m) return Number(m[1])
  const a = /(\d+)\s*ano/.exec(t)
  return a ? Number(a[1]) * 12 : null
}
import { ordenarPorHierarquia } from '../../../dominio/academico/pessoas/hierarquia.js'
import { senhaInicial } from '../../../dominio/academico/pessoas/contas.js'
import { ESTADOS_MATRICULA } from '../../../dominio/academico/matriculas/estados.js'
import { DEPARTAMENTOS_ENSINO, mesmoDepartamento } from '../../../dominio/academico/departamentos.js'
import { FORMATO_PADRAO, PECAS, edicaoDoNome, gerarNumero, siglaDoNome, validarFormato } from '../../../dominio/academico/matriculas/numero.js'

const ANO_LETIVO = /^\d{4}\/\d{4}$/

// Turmas e matrículas: a Administração Escolar matricula estudantes já registados pelo Pessoal e Quadros.
/*
  Os directores de curso: { [curso]: { utilizadorId, desde, designadoPor, aprovadoPor, proposta?, recusa? } }. A
  Administração Escolar propõe (proposta: { utilizadorId | null para retirar, pedidoPor, pedidoEm }); só vale quando o
  Comandante aprova (em «Por aprovar»); se recusar, fica a recusa com o motivo.
*/
export const CHAVE_DIRECTORES = 'directores-de-curso'

const CHAVE_FORMATO_MATRICULA = 'formato-matricula'

export class ServicoTurmas {
  constructor(dependencias) {
    Object.assign(this, dependencias)
  }

  /*
    Pesquisa em todo o sistema (como na GENIUS): escreve-se um nome, um NIP, o número, uma turma ou uma cadeira e
    vai-se directo à ficha, à turma ou à pauta. Perdoa os acentos e um erro de escrita por palavra. As turmas e as
    cadeiras são as do ano lectivo do menu.
  */
  async procurar(ctx, q, anoLetivo) {
    ctx.actor.exigir('academico.ver')
    const termos = termosDe(q)
    if (!termos.length) return { pessoas: [], turmas: [], cadeiras: [] }
    const bate = comparador(termos)
    const contas = await this.contas.listar({}).catch(() => [])
    const pessoas = contas.filter((c) => bate([c.nome, c.numero, c.email, c.dados?.nip, c.dados?.posto].filter(Boolean).join(' ')))
      .slice(0, 12).map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, numero: c.numero ?? '', nip: c.dados?.nip ?? '', posto: c.dados?.posto ?? '', temFoto: Boolean(c.fotoCaminho ?? c.temFoto), ativo: c.ativo !== false }))
    const turmas = (await this.academico.listarTurmas()).filter((t) => !anoLetivo || t.anoLetivo === anoLetivo)
    const porId = new Map(turmas.map((t) => [t.id, t]))
    // a sigla do curso (CSCD, COAMP…) também encontra as turmas
    const siglas = new Map((await this.conteudos.listar('cursos')).map((c) => [c.id, c.dados?.sigla ?? '']))
    const cadeiras = turmas.length ? await this.academico.cadeirasDasTurmas(turmas.map((t) => t.id)) : []
    return {
      pessoas,
      turmas: turmas.filter((t) => bate(`${t.nome} ${t.anoLetivo} ${siglas.get(t.curso) ?? ''}`)).slice(0, 8).map((t) => ({ id: t.id, nome: t.nome, anoLetivo: t.anoLetivo })),
      cadeiras: cadeiras.filter((c) => bate(`${c.codigo} ${c.nome}`)).slice(0, 12).map((c) => ({ id: c.id, codigo: c.codigo, nome: c.nome, turma: porId.get(c.turmaId)?.nome ?? '' })),
    }
  }

  listarTurmas(ctx) {
    ctx.actor.exigir('academico.ver')
    return this.academico.listarTurmas()
  }

  async #cursoValido(curso) {
    const c = (await this.conteudos.listar('cursos')).find((x) => x.id === curso)
    if (!c) throw new ErroValidacao('Escolha um curso existente.', { campo: 'curso' })
    return c
  }

  #anoCurricular(valor) {
    const n = Number(valor ?? 1)
    if (!Number.isInteger(n) || n < 1 || n > 6) throw new ErroValidacao('Ano curricular entre 1 e 6.', { campo: 'anoCurricular' })
    return n
  }

  async criarTurma(ctx, { curso, anoLetivo, nome, anoCurricular }) {
    ctx.actor.exigir('academico.gerir')
    if (!ANO_LETIVO.test(anoLetivo || '')) throw new ErroValidacao('Ano lectivo no formato 2026/2027.', { campo: 'anoLetivo' })
    const [a, b] = anoLetivo.split('/').map(Number)
    if (b !== a + 1) throw new ErroValidacao('O ano lectivo tem dois anos seguidos (ex.: 2026/2027).', { campo: 'anoLetivo' })
    // o ano fica configurado (datas dos semestres) se ainda não estava
    await this.anosLetivos?.garantir(anoLetivo)
    const c = await this.#cursoValido(curso)
    // um curso de até 12 meses (os da Escola duram 10) tem um só ano: a turma é logo a final (trabalho de fim de curso,
    // conclusão, diplomas) e não há ano curricular
    const umSoAno = (mesesDoCurso(c) ?? 0) > 0 && mesesDoCurso(c) <= 12
    const turma = await this.academico.criarTurma({
      curso: c.id, anoLetivo, anoCurricular: umSoAno ? 1 : this.#anoCurricular(anoCurricular), nome: texto(nome, 'nome', 'Nome da turma', { min: 2, max: 80 }),
      ...(umSoAno ? { anoFinal: true } : {}),
    })
    await this.auditoria.registar(ctx, { acao: 'criar_turma', colecao: 'turmas', alvoId: turma.id, alvoTitulo: turma.nome })
    return turma
  }

  async editarTurma(ctx, id, { nome, ativa, anoCurricular, anoFinal }) {
    ctx.actor.exigir('academico.gerir')
    const t = await this.academico.turma(id)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    return this.academico.atualizarTurma(t.id, {
      ...(nome !== undefined ? { nome: texto(nome, 'nome', 'Nome da turma', { min: 2, max: 80 }) } : {}),
      ...(ativa !== undefined ? { ativa: Boolean(ativa) } : {}),
      ...(anoCurricular !== undefined ? { anoCurricular: this.#anoCurricular(anoCurricular) } : {}),
      ...(anoFinal !== undefined ? { anoFinal: Boolean(anoFinal) } : {}),
    })
  }

  // comPessoal: as listas que levam o telefone, o nascimento, a habilitação ou a função pedem-nos ao Sistema de Pessoal
  async turma(ctx, id, { comPessoal = false } = {}) {
    ctx.actor.exigir('academico.ver')
    const t = await this.academico.turma(id)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const [matriculas, cadeiras] = await Promise.all([this.academico.matriculasDaTurma(t.id), this.academico.cadeirasDasTurmas([t.id])])
    const consultaPessoal = comPessoal && this.fichasPessoal ? await this.fichasPessoal.completarContas(matriculas.map((m) => m.estudante)) : null
    const horarios = await this.academico.horariosDasCadeiras(cadeiras.map((c) => c.id))
    // os termos do curso (auditor/discente, TII/TFC), pelo plano de curso da turma
    const plano = this.planosCurso ? await this.planosCurso.daTurma(t) : null
    return { ...t, matriculas, cadeiras: cadeiras.map((c) => ({ ...c, horarios: horarios.filter((h) => h.cadeiraId === c.id) })), termos: termosDoPlano(plano, cadeiras), temPlano: Boolean(plano), ...(consultaPessoal ? { consultaPessoal } : {}), blocos: plano?.blocos ?? [] }
  }

  /*
    Lista do curso: os estudantes com matrícula activa em todas as turmas de um curso num ano lectivo, com a turma de
    cada um, pela ordem hierárquica (posto e, no mesmo posto, nome).
  */
  /*
    Directores de curso: a Repartição de Administração Escolar designa, para cada curso, uma das contas do painel que
    veem o Ensino (o Director de Curso, um chefe de departamento…). Fica na lista do curso, para assinar.
  */
  async directoresDeCurso(ctx) {
    ctx.actor.exigir('academico.ver')
    const guardado = (await this.paginas.ler(CHAVE_DIRECTORES)) ?? {}
    const contas = await this.#contasDoEnsino()
    // o posto do Director (para a assinatura dos documentos): o da ficha do docente, vinda do Pessoal
    const docentes = await this.contas.listar({ tipo: 'docente' }).catch(() => [])
    const semAc = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
    const postoDe = (u) => (docentes.find((d) => (u.pessoalRef && d.dados?.pessoalRef === u.pessoalRef)) ?? docentes.find((d) => semAc(d.nome) === semAc(u.nome)))?.dados?.posto ?? ''
    const porId = new Map(contas.map((u) => [u.id, { ...u, posto: u.posto || postoDe(u) }]))
    const directores = {}
    const propostas = {}
    const recusas = {}
    for (const [curso, x] of Object.entries(guardado)) {
      if (x.utilizadorId && porId.get(x.utilizadorId)) directores[curso] = { utilizadorId: x.utilizadorId, desde: x.desde, aprovadoPor: x.aprovadoPor ?? '', ...this.#resumoConta(porId.get(x.utilizadorId)) }
      if (x.proposta) propostas[curso] = { ...x.proposta, ...(x.proposta.utilizadorId && porId.get(x.proposta.utilizadorId) ? this.#resumoConta(porId.get(x.proposta.utilizadorId)) : { nome: x.proposta.utilizadorId ? '(conta já sem acesso)' : null }) }
      if (x.recusa) recusas[curso] = x.recusa
    }
    // o Director de um curso é um docente: só as contas do painel que são de um docente (a mesma ficha do Pessoal ou
    // o mesmo nome)
    // os candidatos: TODOS os docentes vindos do Pessoal (os activos, pela hierarquia); quem já tem conta no painel
    // leva-a (utilizadorId); quem não tem recebe-a ao ser escolhido (do Pessoal, entra com o NIP / n.º de agente)
    const candidatos = ctx.actor.pode('academico.gerir') ? this.#candidatos(docentes, contas) : []
    return { directores, propostas, recusas, aprovacaoComandante: Boolean(this.aprovacaoComandante), candidatos }
  }

  /*
    A Administração Escolar propõe o Director do curso (ou retirá-lo: utilizadorId null); o Comandante aprova em
    «Por aprovar». Sem a aprovação do Comandante ligada (ou se é o próprio Comandante), fica logo.
  */
  async definirDirectorDeCurso(ctx, cursoId, escolhido, docenteId = null) {
    ctx.actor.exigir('academico.gerir')
    const curso = (await this.conteudos.listar('cursos')).find((x) => x.id === cursoId)
    if (!curso) throw new NaoEncontrado('Curso não encontrado.')
    // escolhido pelo docente (qualquer docente): a conta do painel dele (criada do Pessoal, se ainda não a tem)
    const utilizadorId = docenteId ? await this.#contaDoDocente(ctx, docenteId) : escolhido
    const nomeCurso = (curso.dados ?? curso).nome
    let u = null
    if (utilizadorId !== null) {
      u = (await this.#soDocentes(await this.#contasDoEnsino())).find((x) => x.id === utilizadorId)
      if (!u) throw new ErroValidacao('O Director do curso tem de ser um docente com conta no painel (a conta vem do Sistema de Pessoal).', { campo: 'utilizadorId' })
    }
    const guardado = (await this.paginas.ler(CHAVE_DIRECTORES)) ?? {}
    const atual = guardado[cursoId] ?? {}
    const agora = this.relogio.agora().toISOString()
    if (!this.aprovacaoComandante || ctx.actor.pode('academico.homologar')) {
      guardado[cursoId] = u ? { utilizadorId: u.id, desde: agora, designadoPor: ctx.actor.nome ?? '', aprovadoPor: ctx.actor.nome ?? '' } : {}
      await this.paginas.guardar(CHAVE_DIRECTORES, guardado, ctx.actor.id)
      await this.auditoria.registar(ctx, { acao: u ? 'designar_director_curso' : 'retirar_director_curso', colecao: 'cursos', alvoId: cursoId, alvoTitulo: u ? `${nomeCurso}: ${u.nome}` : nomeCurso })
      return this.directoresDeCurso(ctx)
    }
    if ((atual.utilizadorId ?? null) === utilizadorId) {
      // volta ao que já está aprovado: a proposta em curso cai
      guardado[cursoId] = { ...atual, proposta: undefined, recusa: undefined }
    } else {
      guardado[cursoId] = { ...atual, proposta: { utilizadorId, pedidoPor: ctx.actor.nome ?? '', pedidoEm: agora }, recusa: undefined }
    }
    await this.paginas.guardar(CHAVE_DIRECTORES, guardado, ctx.actor.id)
    await this.auditoria.registar(ctx, { acao: 'propor_director_curso', colecao: 'cursos', alvoId: cursoId, alvoTitulo: u ? `${nomeCurso}: ${u.nome}` : `${nomeCurso}: retirar o Director` })
    return this.directoresDeCurso(ctx)
  }

  // as contas activas do painel cujo papel vê o Ensino (sem as de administração técnica)
  /*
    Estrutura do ensino num ano lectivo: os cursos (com o Director e as turmas) e os departamentos (com quem lá
    trabalha e as cadeiras de cada um). Quem é de um departamento (o chefe, os professores) vê só o seu.
  */
  async estruturaDoEnsino(ctx, anoLetivo) {
    ctx.actor.exigir('academico.ver')
    const turmas = (await this.academico.listarTurmas()).filter((t) => !anoLetivo || t.anoLetivo === anoLetivo)
    const cadeiras = turmas.length ? await this.academico.cadeirasDasTurmas(turmas.map((t) => t.id)) : []
    const porTurma = new Map(turmas.map((t) => [t.id, t]))
    const cursos = new Map((await this.conteudos.listar('cursos')).map((c) => [c.id, c]))
    const nomeCurso = (id) => cursos.get(id)?.titulo || cursos.get(id)?.dados?.nome || id
    const pessoas = (await this.utilizadores.listar()).filter((u) => u.ativo && u.departamento)
    const dirs = (await this.paginas?.ler(CHAVE_DIRECTORES)) ?? {}
    const contas = new Map((await this.utilizadores.listar()).map((u) => [u.id, u]))
    const nomes = [...DEPARTAMENTOS_ENSINO]
    for (const n of [...cadeiras.map((c) => c.departamento), ...pessoas.map((u) => u.departamento)]) if (n && !nomes.some((x) => mesmoDepartamento(x, n))) nomes.push(n)
    const linha = (c) => {
      const t = porTurma.get(c.turmaId)
      return { id: c.id, codigo: c.codigo, nome: c.nome, periodo: c.periodo, horas: c.horas, turmaId: c.turmaId, turma: t?.nome ?? '', curso: nomeCurso(t?.curso), departamento: c.departamento ?? '', docentes: c.docentes.map((d) => `${d.nome}${d.papel === 'assistente' ? ' (assist.)' : ''}`), propostos: c.docentesPropostos.length }
    }
    // o chefe e os professores de um departamento veem o seu; a Administração Escolar e o Comando veem tudo
    const meu = !ctx.actor.pode('academico.gerir') && ctx.actor.departamento ? ctx.actor.departamento : ''
    const departamentos = nomes.filter((n) => !meu || mesmoDepartamento(n, meu)).map((n) => ({
      nome: n,
      pessoas: pessoas.filter((u) => mesmoDepartamento(u.departamento, n)).map((u) => ({ id: u.id, nome: u.nome, cargo: u.cargo ?? '' })),
      cadeiras: cadeiras.filter((c) => mesmoDepartamento(c.departamento, n)).map(linha),
    }))
    return {
      anoLetivo: anoLetivo ?? '', meuDepartamento: meu,
      departamentos, semDepartamento: meu ? [] : cadeiras.filter((c) => !nomes.some((n) => mesmoDepartamento(c.departamento, n))).map(linha),
      cursos: meu ? [] : [...new Set(turmas.map((t) => t.curso))].map((id) => {
        const d = dirs[id]?.utilizadorId ? contas.get(dirs[id].utilizadorId) : null
        return { id, nome: nomeCurso(id), sigla: cursos.get(id)?.dados?.sigla ?? '', director: d ? { nome: d.nome, cargo: d.cargo ?? '' } : null, turmas: turmas.filter((t) => t.curso === id).map((t) => ({ id: t.id, nome: t.nome, estudantes: t.estudantes ?? 0, cadeiras: t.cadeiras ?? 0 })) }
      }),
    }
  }

  // muda o departamento de uma cadeira (a Administração Escolar)
  async departamentoDaCadeira(ctx, cadeiraId, departamento) {
    ctx.actor.exigir('academico.gerir')
    const c = await this.academico.cadeira(cadeiraId)
    if (!c) throw new NaoEncontrado('Cadeira não encontrada.')
    await this.academico.atualizarCadeira(c.id, { departamento: String(departamento ?? '').trim().slice(0, 120) })
    await this.auditoria.registar(ctx, { acao: 'editar_cadeira', colecao: 'cadeiras', alvoId: c.id, alvoTitulo: c.nome, detalhes: { departamento } })
    return { id: c.id, departamento: String(departamento ?? '').trim() }
  }

  async #contasDoEnsino() {
    const papeis = new Map((await this.papeis.listar()).map((p) => [p.id, p]))
    const veEnsino = (u) => (u.permissoes ?? papeis.get(u.papel)?.permissoes ?? []).includes('academico.ver')
    return (await this.utilizadores.listar()).filter((u) => u.ativo && !u.aprovacao && u.papel !== 'administrador' && veEnsino(u))
      .map((u) => ({ ...u, nomePapel: papeis.get(u.papel)?.nome ?? u.papel })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
  }

  // das contas do painel, só as que são de um docente (pela ficha do Pessoal ou, sem ela, pelo nome)
  async #soDocentes(contas) {
    const docentes = await this.contas.listar({ tipo: 'docente' }).catch(() => [])
    const sem = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^(\S+\.\s+)+/, '').replace(/\s+/g, ' ').trim()
    const refs = new Set(docentes.map((d) => d.dados?.pessoalRef).filter(Boolean))
    const nomes = new Set(docentes.map((d) => sem(d.nome)))
    return contas.filter((u) => (u.pessoalRef && refs.has(String(u.pessoalRef).replace(/^efectivo:/, ''))) || nomes.has(sem(u.nome)))
  }

  #candidatos(docentes, contas) {
    const sem = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^(\S+\.\s+)+/, '').replace(/\s+/g, ' ').trim()
    const ref = (u) => String(u.pessoalRef ?? '').replace(/^efectivo:/, '')
    return ordenarPorHierarquia(docentes.filter((d) => d.ativo !== false)).map((d) => {
      const u = contas.find((x) => (d.dados?.pessoalRef && ref(x) === d.dados.pessoalRef)) ?? contas.find((x) => sem(x.nome) === sem(d.nome))
      return { docenteId: d.id, utilizadorId: u?.id ?? null, nome: d.nome, posto: d.dados?.posto ?? '', cargo: u?.cargo || d.dados?.cargo || '', nomePapel: u?.nomePapel ?? '', temConta: Boolean(u), pessoalRef: d.dados?.pessoalRef ?? '' }
    })
  }

  // o docente escolhido para Director ainda sem conta no painel: cria-se a partir do Pessoal (papel Director de curso)
  async #contaDoDocente(ctx, docenteId) {
    const d = (await this.contas.listar({ tipo: 'docente' })).find((x) => x.id === docenteId)
    if (!d) throw new NaoEncontrado('Docente não encontrado.')
    const ja = this.#candidatos([d], await this.#contasDoEnsino())[0]
    if (ja?.utilizadorId) return ja.utilizadorId
    if (!d.dados?.pessoalRef || !this.criarContaDoPessoal) throw new ErroValidacao(`${d.nome} não veio do Sistema de Pessoal: crie-lhe primeiro a conta do painel em Utilizadores.`)
    const c = await this.criarContaDoPessoal(ctx, d.dados.pessoalRef, 'director_curso')
    return c.id
  }

  #resumoConta(u) {
    return { utilizadorId: u.id, nome: u.nome, posto: u.posto ?? '', cargo: u.cargo ?? '', papel: u.papel, nomePapel: u.nomePapel }
  }

  async listaDoCurso(ctx, cursoId, anoLetivo) {
    ctx.actor.exigir('academico.ver')
    // os cursos que não estão na lista dos cursos do site (os antigos, os de línguas, os de actualização): o nome é o da turma
    const doSite = (await this.conteudos.listar('cursos')).find((x) => x.id === cursoId)
    const todas = await this.academico.listarTurmas()
    if (!doSite && !todas.some((t) => t.curso === cursoId)) throw new NaoEncontrado('Curso não encontrado.')
    const curso = doSite ?? { id: cursoId, dados: { nome: cursoId } }
    const turmas = todas.filter((t) => t.curso === curso.id && (!anoLetivo || t.anoLetivo === anoLetivo))
    const estudantes = []
    for (const t of turmas) for (const e of await this.academico.estudantesDaTurmaParaListas(t.id)) estudantes.push({ ...e, turma: t.nome, turmaId: t.id })
    const d = curso.dados ?? curso
    return {
      curso: { id: curso.id, nome: d.nome, sigla: d.sigla ?? '', duracao: d.duracao ?? '' }, anoLetivo: anoLetivo || null,
      director: (await this.directoresDeCurso(ctx)).directores[curso.id] ?? null,
      turmas: turmas.map((t) => ({ id: t.id, nome: t.nome, anoLetivo: t.anoLetivo, estudantes: t.estudantes })),
      estudantes: ordenarPorHierarquia(estudantes),
    }
  }

  /*
    A conta do portal do estudante matriculado: fica activa e, se ainda não recebeu o acesso (nunca entrou nem se lhe
    deu a ficha), ganha a palavra-passe inicial — a ficha de acesso sai logo para imprimir e entregar em mão.
  */
  async #acesso(ctx, conta) {
    const c = await this.contas.porId(conta.id)
    if (!c) return null
    let mudou = false
    if (c.ativo === false) { c.ativo = true; mudou = true }
    let ficha = null
    if (!c.ultimoAcesso && !c.dados?.acessoEntregueEm && this.cifra) {
      const inicial = senhaInicial()
      c.mudarSenha(await this.cifra.cifrar(inicial))
      c.deveMudarSenha = true
      c.dados = { ...(c.dados ?? {}), acessoEntregueEm: this.relogio.agora().toISOString() }
      ficha = { ...c.publico(), senhaInicial: inicial }
      mudou = true
    }
    if (mudou) await this.contas.guardar(c)
    if (ficha) await this.auditoria.registar(ctx, { acao: 'conta_portal_matricula', colecao: 'contas_portal', alvoId: c.id, alvoTitulo: `${c.nome} (${c.numero})` })
    return ficha
  }

  /*
    O número de matrícula: o formato da Escola (configuração) com a sigla e a edição do curso (do site; das listas do
    Pessoal; ou tiradas do nome da turma) e o número de ordem seguinte nessa turma.
  */
  async formatoMatricula(ctx) {
    ctx.actor.exigir('academico.ver')
    const g = (await this.paginas.ler(CHAVE_FORMATO_MATRICULA)) ?? {}
    return { formato: g.formato || FORMATO_PADRAO, padrao: FORMATO_PADRAO, pecas: PECAS }
  }

  async guardarFormatoMatricula(ctx, formato) {
    ctx.actor.exigir('academico.gerir')
    const motivo = validarFormato(formato)
    if (motivo) throw new ErroValidacao(motivo, { campo: 'formato' })
    await this.paginas.guardar(CHAVE_FORMATO_MATRICULA, { formato: String(formato).trim() }, ctx.actor.id)
    await this.auditoria.registar(ctx, { acao: 'formato_matricula', colecao: 'matriculas', alvoTitulo: String(formato).trim() })
    return this.formatoMatricula(ctx)
  }

  async #pecasDaTurma(t) {
    const curso = (await this.conteudos?.listar('cursos').catch(() => []) ?? []).find((c) => c.id === t.curso)
    const dados = curso?.dados ?? curso ?? {}
    const docs = (await this.paginas.ler('documentos-academicos').catch(() => null)) ?? {}
    // a sigla e a edição que o Pessoal deu ao curso (Cursos e matrículas), vindas com os estudantes
    const doPessoal = (await this.academico.matriculasDaTurma(t.id).catch(() => [])).flatMap((m) => m.estudante?.dados?.anosPessoal ?? []).find((a) => a.anoLetivo === t.anoLetivo && (a.sigla || a.edicao))
    const sigla = dados.sigla || doPessoal?.sigla || siglaDoNome(t.nome)
    const edicao = String(docs.turmas?.[t.id]?.edicao ?? '').replace(/[^\d]/g, '') || doPessoal?.edicao || edicaoDoNome(t.nome)
    return { anoLetivo: t.anoLetivo, sigla, edicao }
  }

  async #proximoNumero(t, formato = null) {
    const f = formato ?? (await this.paginas.ler(CHAVE_FORMATO_MATRICULA))?.formato ?? FORMATO_PADRAO
    const pecas = await this.#pecasDaTurma(t)
    const usados = new Set(await this.academico.numerosDaTurma(t.id))
    let seq = usados.size + 1
    while (usados.has(gerarNumero(f, { ...pecas, seq }))) seq += 1
    return gerarNumero(f, { ...pecas, seq })
  }

  // dá (de novo) os números de toda a turma pela ordem hierárquica (posto e nome): 001 ao mais antigo
  async numerarTurma(ctx, turmaId) {
    ctx.actor.exigir('academico.gerir')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const f = (await this.paginas.ler(CHAVE_FORMATO_MATRICULA))?.formato ?? FORMATO_PADRAO
    const pecas = await this.#pecasDaTurma(t)
    const ms = (await this.academico.matriculasDaTurma(t.id)).filter((m) => m.estado !== 'anulada')
    for (const [i, m] of ms.entries()) await this.academico.definirNumero(m.id, gerarNumero(f, { ...pecas, seq: i + 1 }))
    await this.auditoria.registar(ctx, { acao: 'numerar_matriculas', colecao: 'matriculas', alvoId: t.id, alvoTitulo: `${t.nome}: ${ms.length} número(s)` })
    return { numerados: ms.length, exemplo: ms.length ? gerarNumero(f, { ...pecas, seq: 1 }) : gerarNumero(f, { ...pecas, seq: 1 }) }
  }

  // corrigir à mão o número de uma matrícula
  async mudarNumero(ctx, matriculaId, numero) {
    ctx.actor.exigir('academico.gerir')
    const m = await this.academico.matricula(matriculaId)
    if (!m) throw new NaoEncontrado('Matrícula não encontrada.')
    const n = String(numero ?? '').trim().slice(0, 40)
    if (n && (await this.academico.numerosDaTurma(m.turmaId)).includes(n) && n !== m.numero) throw new Conflito(`O número ${n} já está dado nesta turma.`)
    await this.academico.definirNumero(m.id, n)
    await this.auditoria.registar(ctx, { acao: 'numero_matricula', colecao: 'matriculas', alvoId: m.id, alvoTitulo: n || '(sem número)' })
    return { id: m.id, numero: n }
  }

  async matricular(ctx, turmaId, { estudanteId }) {
    ctx.actor.exigir('academico.gerir')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const e = await this.contas.porId(estudanteId)
    if (!e || e.tipo !== 'estudante') throw new ErroValidacao('Escolha um estudante.', { campo: 'estudanteId' })
    const m = await this.academico.matricular(e.id, t.id, await this.#proximoNumero(t))
    await this.auditoria.registar(ctx, { acao: 'matricular', colecao: 'matriculas', alvoId: m.id, alvoTitulo: `${e.nome} → ${t.nome}` })
    const ficha = await this.#acesso(ctx, e)
    return { ...m, fichas: ficha ? [ficha] : [] }
  }

  // matricula vários estudantes já registados (escolhidos da lista do Pessoal e Quadros)
  async matricularVarios(ctx, turmaId, { estudanteIds }) {
    ctx.actor.exigir('academico.gerir')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const ids = [...new Set((estudanteIds || []).map(Number))]
    if (!ids.length || ids.length > 300) throw new ErroValidacao('Escolha de 1 a 300 estudantes.', { campo: 'estudanteIds' })
    let matriculados = 0
    const fichas = []
    for (const id of ids) {
      const e = await this.contas.porId(id)
      if (!e || e.tipo !== 'estudante') throw new ErroValidacao('A lista tem quem não é estudante registado.', { campo: 'estudanteIds' })
      try {
        await this.academico.matricular(e.id, t.id, await this.#proximoNumero(t))
        matriculados += 1
        const ficha = await this.#acesso(ctx, e)
        if (ficha) fichas.push(ficha)
      } catch (erro) {
        if (!(erro instanceof Conflito)) throw erro
      }
    }
    await this.auditoria.registar(ctx, { acao: 'matricular', colecao: 'matriculas', alvoId: t.id, alvoTitulo: `${matriculados} estudante(s) → ${t.nome}` })
    return { matriculados, jaMatriculados: ids.length - matriculados, fichas }
  }

  /*
    Matrícula a partir de uma folha (CSV/Excel): só estudantes já registados pelo Pessoal e Quadros
    (encontrados pelo e-mail ou pelo número). Com simular, só diz o que faria a cada linha.
  */
  async importarEstudantes(ctx, turmaId, { linhas, simular = true }) {
    ctx.actor.exigir('academico.gerir')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    if (!Array.isArray(linhas) || !linhas.length) throw new ErroValidacao('A folha não tem estudantes.', { campo: 'linhas' })
    if (linhas.length > 500) throw new ErroValidacao('No máximo 500 estudantes de cada vez.', { campo: 'linhas' })
    const matriculados = new Set((await this.academico.matriculasDaTurma(t.id)).map((m) => m.estudante.id))
    const vistos = new Set()
    const resultado = []
    for (const [i, l] of linhas.entries()) {
      const linha = { linha: i + 1, nome: String(l.nome ?? '').trim(), email: String(l.email ?? '').trim().toLowerCase(), numero: String(l.numero ?? '').trim() }
      try {
        const conta = linha.email ? await this.contas.porEmail(linha.email) : linha.numero ? await this.contas.porNumero(linha.numero) : null
        if (!linha.email && !linha.numero) throw new ErroValidacao('Falta o e-mail ou o número de estudante.')
        if (!conta) throw new ErroValidacao('Não está registado: o registo é feito pelo Pessoal e Quadros.')
        if (conta.tipo !== 'estudante') throw new ErroValidacao('Esta conta é de um docente.')
        if (vistos.has(conta.id)) throw new ErroValidacao('Estudante repetido na folha.')
        vistos.add(conta.id)
        let acao = matriculados.has(conta.id) ? 'ja_matriculado' : 'matricular'
        if (!simular && acao === 'matricular') {
          await this.academico.matricular(conta.id, t.id).catch((e) => { if (e instanceof Conflito) acao = 'ja_matriculado'; else throw e })
        }
        resultado.push({ ...linha, nome: conta.nome, email: conta.email, numero: conta.numero, acao })
      } catch (e) {
        if (!(e instanceof ErroValidacao)) throw e
        resultado.push({ ...linha, acao: 'erro', erro: e.message })
      }
    }
    const resumo = Object.fromEntries(['matricular', 'ja_matriculado', 'erro'].map((k) => [k, resultado.filter((r) => r.acao === k).length]))
    if (!simular) await this.auditoria.registar(ctx, { acao: 'importar_estudantes', colecao: 'turmas', alvoId: t.id, alvoTitulo: t.nome, detalhes: resumo })
    return { simulacao: simular, resumo, linhas: resultado }
  }

  /*
    Passagem de ano: da turma de um ano curricular para a do ano seguinte do mesmo curso.
    Transita quem tem todas as cadeiras da turma aprovadas (ou dispensadas); não transita quem tem
    cadeiras reprovadas ou excluídas por faltas; fica por decidir quem ainda tem pautas por fechar
    (em curso, à espera de exame ou de recurso). Com executar = false só mostra o que aconteceria.
    Ao executar: matrícula na turma de destino e a da turma de origem passa a «concluída».
  */
  async transicao(ctx, turmaId, { destinoId, executar = false }) {
    ctx.actor.exigir('academico.gerir')
    const [t, d] = await Promise.all([this.academico.turma(turmaId), this.academico.turma(Number(destinoId))])
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    if (!d) throw new ErroValidacao('Escolha a turma do ano seguinte.', { campo: 'destinoId' })
    if (t.anoFinal) throw new ErroValidacao('É a turma de finalistas: o curso conclui-se em «Finalistas» (TFC e certificado), não passa a outro ano.')
    if (d.curso !== t.curso || d.anoCurricular !== t.anoCurricular + 1) throw new ErroValidacao(`A turma de destino tem de ser do mesmo curso e do ${t.anoCurricular + 1}.º ano.`, { campo: 'destinoId' })
    const [estudantes, cadeiras] = await Promise.all([this.academico.estudantesAtivosDaTurma(t.id), this.academico.cadeirasDasTurmas([t.id])])
    if (!cadeiras.length) throw new ErroValidacao('A turma não tem cadeiras.')
    const resultados = {}
    for (const c of cadeiras) {
      const pauta = await this.pautas.pauta(c)
      for (const l of pauta.linhas) (resultados[l.estudante.id] ??= []).push({ codigo: c.codigo, nome: c.nome, situacao: l.situacao, final: l.final })
    }
    const NOMES = { reprovado: 'reprovada', excluido: 'excluído por faltas', em_curso: 'em curso', exame: 'falta o exame', recurso: 'falta o recurso' }
    const linhas = estudantes.map((e) => {
      const r = resultados[e.id] ?? []
      const aprovadas = r.filter((x) => x.situacao === 'aprovado' || x.situacao === 'dispensado')
      const falhadas = r.filter((x) => x.situacao === 'reprovado' || x.situacao === 'excluido')
      const abertas = r.filter((x) => ['em_curso', 'exame', 'recurso'].includes(x.situacao))
      const decisao = falhadas.length ? 'nao_transita' : abertas.length || aprovadas.length < cadeiras.length ? 'por_decidir' : 'transita'
      return {
        estudante: { id: e.id, nome: e.nome, numero: e.numero }, decisao, aprovadas: aprovadas.length, cadeiras: cadeiras.length,
        pendentes: [...falhadas, ...abertas].map((x) => `${x.codigo} (${NOMES[x.situacao] ?? x.situacao})`),
      }
    })
    const resumo = { transita: linhas.filter((l) => l.decisao === 'transita').length, nao_transita: linhas.filter((l) => l.decisao === 'nao_transita').length, por_decidir: linhas.filter((l) => l.decisao === 'por_decidir').length }
    if (executar) {
      const daOrigem = new Map((await this.academico.matriculasDaTurma(t.id)).map((m) => [m.estudante.id, m]))
      for (const l of linhas.filter((x) => x.decisao === 'transita')) {
        try {
          await this.academico.matricular(l.estudante.id, d.id)
        } catch (e) {
          if (!(e instanceof Conflito) && e?.code !== 'P2002') throw e // já matriculado no destino
        }
        const m = daOrigem.get(l.estudante.id)
        if (m) await this.academico.alterarMatricula(m.id, 'concluida')
      }
      await this.auditoria.registar(ctx, { acao: 'passagem_de_ano', colecao: 'turmas', alvoId: t.id, alvoTitulo: `${t.nome} → ${d.nome}`, detalhes: resumo })
    }
    return { origem: { id: t.id, nome: t.nome, anoLetivo: t.anoLetivo, anoCurricular: t.anoCurricular }, destino: { id: d.id, nome: d.nome, anoLetivo: d.anoLetivo, anoCurricular: d.anoCurricular }, executada: Boolean(executar), resumo, linhas }
  }

  // tirar um estudante da turma (matriculado por engano): só sem notas; com notas, anula-se a matrícula
  async removerMatricula(ctx, id) {
    ctx.actor.exigir('academico.gerir')
    const m = await this.academico.matricula(id)
    if (!m) throw new NaoEncontrado('Matrícula não encontrada.')
    const n = await this.academico.notasNaTurma(m.estudanteId, m.turmaId)
    if (n) throw new Conflito(`O estudante já tem ${n} nota(s) lançada(s) nesta turma: não se apaga — mude o estado da matrícula para «Anulada» (fica no histórico).`)
    const e = await this.contas.porId(m.estudanteId)
    await this.academico.apagarMatricula(m)
    await this.auditoria.registar(ctx, { acao: 'remover_matricula', colecao: 'matriculas', alvoId: m.id, alvoTitulo: `${e?.nome ?? m.estudanteId} (turma ${m.turmaId})` })
  }

  // pôr outro estudante no lugar deste (fica com o número de matrícula)
  async substituirMatricula(ctx, id, { estudanteId }) {
    ctx.actor.exigir('academico.gerir')
    const m = await this.academico.matricula(id)
    if (!m) throw new NaoEncontrado('Matrícula não encontrada.')
    const novo = await this.contas.porId(Number(estudanteId))
    if (!novo || novo.tipo !== 'estudante') throw new ErroValidacao('Escolha o estudante que entra.', { campo: 'estudanteId' })
    if (novo.id === m.estudanteId) throw new ErroValidacao('Escolha outro estudante.', { campo: 'estudanteId' })
    const comNotas = (await this.academico.notasNaTurma(m.estudanteId, m.turmaId)) > 0
    const sai = await this.contas.porId(m.estudanteId)
    const r = await this.academico.substituirMatricula(m, novo.id, { comNotas })
    await this.auditoria.registar(ctx, { acao: 'substituir_matricula', colecao: 'matriculas', alvoId: r.id, alvoTitulo: `${sai?.nome ?? m.estudanteId} → ${novo.nome}`, detalhes: { turmaId: m.turmaId, anulada: comNotas } })
    const ficha = await this.#acesso(ctx, novo)
    return { ...r, anulada: comNotas, fichas: ficha ? [ficha] : [] }
  }

  async alterarMatricula(ctx, id, { estado }) {
    ctx.actor.exigir('academico.gerir')
    const m = await this.academico.matricula(id)
    if (!m) throw new NaoEncontrado('Matrícula não encontrada.')
    const r = await this.academico.alterarMatricula(m.id, escolha(estado, 'estado', 'Estado', ESTADOS_MATRICULA))
    await this.auditoria.registar(ctx, { acao: 'alterar_matricula', colecao: 'matriculas', alvoId: m.id, detalhes: { de: m.estado, para: estado } })
    return r
  }
}
