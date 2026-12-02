import { noCatalogo } from '../../../dominio/academico/cadeirasCatalogo.js'
import { CHAVE_CATALOGO } from './arquivo.js'
import { Conflito, ErroValidacao, NaoEncontrado } from '../../../dominio/comum/erros.js'
import { escolha, texto } from '../../../dominio/academico/comum/validacao.js'
import { PERIODOS, validarAlocacao } from '../../../dominio/academico/organizacao/cadeira.js'
import { validarHorario } from '../../../dominio/academico/organizacao/horario.js'

// Cadeiras: dados, período, programa, horários, alocação de docentes e cópia para o novo ano letivo.
export class ServicoCadeiras {
  constructor(dependencias) {
    Object.assign(this, dependencias)
  }

  #camposCadeira(dados) {
    const horas = Number(dados.horas ?? 0)
    if (!Number.isInteger(horas) || horas < 0 || horas > 1000) throw new ErroValidacao('Horas inválidas.', { campo: 'horas' })
    const codigo = texto(dados.codigo, 'codigo', 'Código', { min: 2, max: 20 }).toUpperCase()
    if (!/^[A-Z0-9-]+$/.test(codigo)) throw new ErroValidacao('O código só tem letras, números e hífens.', { campo: 'codigo' })
    const inteiro = (v, campo, rotulo, max) => {
      const n = Number(v ?? 0)
      if (!Number.isInteger(n) || n < 0 || n > max) throw new ErroValidacao(`${rotulo} inválido(as).`, { campo })
      return n
    }
    // plano de curso da ESG: bloco, créditos (UCréd), horas de contacto e de não contacto, UC do TII
    const horasContacto = inteiro(dados.horasContacto, 'horasContacto', 'Horas de contacto', 1000)
    const horasNaoContacto = inteiro(dados.horasNaoContacto, 'horasNaoContacto', 'Horas de não contacto', 1000)
    return {
      codigo, horas: horasContacto + horasNaoContacto > 0 && !horas ? horasContacto + horasNaoContacto : horas,
      bloco: String(dados.bloco ?? '').trim().toUpperCase().slice(0, 12), creditos: inteiro(dados.creditos, 'creditos', 'Unidades de crédito', 80),
      horasContacto, horasNaoContacto, tii: Boolean(dados.tii),
      periodo: escolha(String(dados.periodo ?? '1'), 'periodo', 'Período', Object.keys(PERIODOS)),
      nome: texto(dados.nome, 'nome', 'Nome', { min: 3, max: 150 }),
      descricao: texto(dados.descricao, 'descricao', 'Descrição', { max: 2000, obrigatorio: false }),
      // o departamento de ensino a que pertence
      departamento: String(dados.departamento ?? '').trim().slice(0, 120),
    }
  }

  async #cadeira(id) {
    const c = await this.academico.cadeira(id)
    if (!c) throw new NaoEncontrado('Cadeira não encontrada.')
    return c
  }

  // a cadeira pode ser criada sem docentes; a alocação faz-se depois
  async criarCadeira(ctx, turmaId, dados) {
    ctx.actor.exigir('academico.gerir')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const campos = this.#camposCadeira(dados)
    // sem departamento escolhido: o do catálogo das cadeiras (das relações do corpo docente), se a conhecer
    if (!campos.departamento && this.paginas) {
      const k = noCatalogo(campos.nome, (await this.paginas.ler(CHAVE_CATALOGO))?.cadeiras ?? [])
      if (k?.departamento) campos.departamento = k.departamento
    }
    const c = await this.academico.criarCadeira({ turmaId: t.id, ...campos })
    await this.auditoria.registar(ctx, { acao: 'criar_cadeira', colecao: 'cadeiras', alvoId: c.id, alvoTitulo: `${c.nome} (${t.nome})` })
    return this.academico.cadeira(c.id)
  }

  async editarCadeira(ctx, id, dados) {
    ctx.actor.exigir('academico.gerir')
    const c = await this.#cadeira(id)
    await this.academico.atualizarCadeira(c.id, this.#camposCadeira({ ...c, ...dados }))
    await this.auditoria.registar(ctx, { acao: 'editar_cadeira', colecao: 'cadeiras', alvoId: c.id, alvoTitulo: c.nome })
    return this.academico.cadeira(c.id)
  }

  async apagarCadeira(ctx, id) {
    ctx.actor.exigir('academico.gerir')
    const c = await this.#cadeira(id)
    await this.academico.apagarCadeira(c.id)
    await this.auditoria.registar(ctx, { acao: 'apagar_cadeira', colecao: 'cadeiras', alvoId: c.id, alvoTitulo: c.nome })
  }

  // ficha completa de uma cadeira no painel (dados, docentes, horário)
  async cadeira(ctx, id) {
    ctx.actor.exigir('academico.ver')
    const c = await this.#cadeira(id)
    const [horarios, programaFicheiro] = await Promise.all([
      this.academico.horariosDasCadeiras([c.id]),
      c.programaFicheiroId ? this.academico.ficheiro(c.programaFicheiroId) : null,
    ])
    return { ...c, horarios, programaFicheiro: programaFicheiro && { id: programaFicheiro.id, nome: programaFicheiro.nome, tamanho: programaFicheiro.tamanho } }
  }

  /*
    Programa da cadeira: escrito no próprio portal (HTML filtrado) e/ou em documento (PDF, Word).
    removerFicheiro: true tira o documento.
  */
  async programa(ctx, id, { texto: html, removerFicheiro }, ficheiro) {
    let c
    try {
      ctx.actor.exigir('academico.gerir')
      c = await this.#cadeira(id)
    } catch (e) {
      if (ficheiro) this.privados.apagar(ficheiro.caminho)
      throw e
    }
    const mudanca = {}
    if (html !== undefined) {
      if (String(html).length > 200_000) throw new ErroValidacao('O programa é demasiado longo.', { campo: 'texto' })
      mudanca.programa = this.filtroHtml(String(html))
    }
    if (ficheiro) {
      if (!this.privados.confirmarTipo(ficheiro.caminho, ficheiro.tipo)) {
        this.privados.apagar(ficheiro.caminho)
        throw new ErroValidacao('O ficheiro não corresponde ao tipo indicado.', { campo: 'ficheiro' })
      }
      const ficheiroId = ficheiro.caminho.split(/[\\/]/).pop().split('.')[0]
      await this.academico.criarFicheiro({ id: ficheiroId, caminho: this.privados.relativo(ficheiro.caminho), nome: ficheiro.nome, tipo: ficheiro.tipo, tamanho: ficheiro.tamanho })
      mudanca.programaFicheiroId = ficheiroId
    } else if (removerFicheiro === true || removerFicheiro === 'true') {
      mudanca.programaFicheiroId = null
    }
    await this.academico.atualizarCadeira(c.id, mudanca)
    await this.auditoria.registar(ctx, { acao: 'programa_cadeira', colecao: 'cadeiras', alvoId: c.id, alvoTitulo: c.nome })
    return this.cadeira(ctx, c.id)
  }

  // cadeiras de onde se pode copiar (todas, das turmas mais recentes para as mais antigas)
  async origensDeCopia(ctx) {
    ctx.actor.exigir('academico.ver')
    return (await this.academico.todasCadeiras()).map((c) => ({ id: c.id, codigo: c.codigo, nome: c.nome, turma: c.turma }))
  }

  // copia os conteúdos de uma cadeira (de outro ano) para esta
  async copiarParaCadeira(ctx, destinoId, { origemId, docentes }) {
    ctx.actor.exigir('academico.gerir')
    const [origem, destino] = [await this.#cadeira(origemId), await this.#cadeira(destinoId)]
    return this.copias.copiar(ctx, origem, destino, { docentes: Boolean(docentes) })
  }

  /*
    Novo ano letivo: para cada cadeira da turma de origem, cria a cadeira na turma nova (se não existir,
    com o mesmo código) e copia os conteúdos. Cadeiras que já têm conteúdos ficam como estão.
  */
  async copiarTurma(ctx, turmaId, { origemTurmaId, docentes }) {
    ctx.actor.exigir('academico.gerir')
    const destino = await this.academico.turma(turmaId)
    const origem = await this.academico.turma(origemTurmaId)
    if (!destino || !origem) throw new NaoEncontrado('Turma não encontrada.')
    if (destino.id === origem.id) throw new ErroValidacao('Escolha outra turma de origem.', { campo: 'origemTurmaId' })
    const [deOrigem, existentes] = await Promise.all([this.academico.cadeirasDasTurmas([origem.id]), this.academico.cadeirasDasTurmas([destino.id])])
    const resultado = []
    for (const o of deOrigem) {
      let alvo = existentes.find((x) => x.codigo === o.codigo)
      let criada = false
      if (!alvo) {
        const nova = await this.academico.criarCadeira({ turmaId: destino.id, codigo: o.codigo, nome: o.nome, periodo: o.periodo, horas: o.horas, descricao: o.descricao, bloco: o.bloco, creditos: o.creditos, horasContacto: o.horasContacto, horasNaoContacto: o.horasNaoContacto, tii: o.tii })
        alvo = await this.academico.cadeira(nova.id)
        criada = true
      } else if (await this.copiasRepo.temConteudos(alvo.id)) {
        resultado.push({ codigo: o.codigo, nome: o.nome, criada: false, copiada: false, motivo: 'já tinha conteúdos' })
        continue
      }
      const resumo = await this.copias.copiar(ctx, o, alvo, { docentes: Boolean(docentes) })
      resultado.push({ codigo: o.codigo, nome: o.nome, criada, copiada: true, ...resumo })
    }
    return { turma: { id: destino.id, nome: destino.nome }, origem: { id: origem.id, nome: origem.nome }, cadeiras: resultado }
  }

  // visão geral: cada docente com as suas cadeiras e horas; cadeiras sem regente
  async alocacao(ctx) {
    ctx.actor.exigir('academico.ver')
    // as turmas de todos os anos (as dos anos anteriores, vindas do arquivo, ficam inactivas): o ecrã filtra pelo ano,
    // e nos anos anteriores regista-se quem leccionou cada cadeira
    const [docentes, cadeiras] = await Promise.all([this.contas.listar({ tipo: 'docente' }), this.academico.todasCadeiras()])
    const porDocente = new Map(docentes.map((d) => [d.id, { docente: { id: d.id, nome: d.nome, numero: d.numero, email: d.email, ativo: d.ativo }, cadeiras: [], horas: 0 }]))
    for (const c of cadeiras) {
      for (const d of [...c.docentes, ...c.docentesPropostos]) {
        const linha = porDocente.get(d.id)
        if (!linha) continue
        linha.cadeiras.push({ id: c.id, codigo: c.codigo, nome: c.nome, turma: c.turma?.nome, anoLetivo: c.turma?.anoLetivo ?? '', periodo: c.periodo, papel: d.papel, horas: d.horas, estado: d.estado })
        linha.horas += d.horas
      }
    }
    // por turma: quantos docentes estão propostos e o pedido ao Comandante (pendente ou devolvido)
    const turmas = new Map()
    for (const c of cadeiras) {
      if (!c.turma) continue
      const t = turmas.get(c.turma.id) ?? { id: c.turma.id, nome: c.turma.nome, anoLetivo: c.turma.anoLetivo, distribuicao: c.turma.distribuicao, propostos: 0, cadeiras: 0, semDocentes: 0 }
      t.cadeiras++
      t.propostos += c.docentesPropostos.length
      if (!c.docentes.length && !c.docentesPropostos.length) t.semDocentes++
      turmas.set(t.id, t)
    }
    return {
      aprovacaoComandante: Boolean(this.aprovacaoComandante),
      turmas: [...turmas.values()],
      docentes: [...porDocente.values()].sort((a, b) => b.horas - a.horas || a.docente.nome.localeCompare(b.docente.nome)),
      cadeiras: cadeiras.map((c) => ({
        id: c.id, codigo: c.codigo, nome: c.nome, periodo: c.periodo, horas: c.horas, turma: c.turma, docentes: [...c.docentes, ...c.docentesPropostos],
        horasAlocadas: [...c.docentes, ...c.docentesPropostos].reduce((s, d) => s + d.horas, 0),
      })),
    }
  }

  /*
    Alocar mais depressa: cada cadeira do ano ainda sem docentes recebe os docentes que leccionaram a mesma cadeira
    (o mesmo código ou o mesmo nome) do mesmo curso no ano lectivo anterior, com o mesmo papel e as mesmas horas —
    propostos ao Comandante, como se se pusessem à mão. Os que já saíram da Escola não se copiam. Ajusta-se depois.
  */
  /*
    Substituir um docente por outro nas cadeiras de um ano lectivo (saiu, foi transferido, adoeceu): quem entra fica
    com o papel e as horas de quem sai (se já estava na cadeira, soma as horas). cadeiraIds: só nessas (por omissão,
    em todas as do ano onde está). Passa pela mesma alocação (proposto ao Comandante, se for preciso).
  */
  async substituirDocente(ctx, { de, para, anoLetivo, cadeiraIds = null }) {
    ctx.actor.exigir('academico.gerir')
    if (!/^\d{4}\/\d{4}$/.test(String(anoLetivo ?? ''))) throw new ErroValidacao('Escolha o ano lectivo.', { campo: 'anoLetivo' })
    if (Number(de) === Number(para)) throw new ErroValidacao('Escolha outro docente para entrar.', { campo: 'para' })
    const novo = await this.contas.porId(Number(para))
    if (!novo || novo.tipo !== 'docente') throw new ErroValidacao('Escolha o docente que entra.', { campo: 'para' })
    const turmas = (await this.academico.listarTurmas()).filter((t) => t.anoLetivo === anoLetivo)
    const so = cadeiraIds?.length ? new Set(cadeiraIds.map(Number)) : null
    const alvo = (await this.academico.cadeirasDasTurmas(turmas.map((t) => t.id)))
      .filter((c) => (!so || so.has(c.id)) && [...c.docentes, ...c.docentesPropostos].some((d) => d.id === Number(de)))
    if (!alvo.length) throw new ErroValidacao(`Esse docente não está em nenhuma cadeira de ${anoLetivo}.`, { campo: 'de' })
    const fichas = []
    for (const c of alvo) {
      const todos = [...c.docentes, ...c.docentesPropostos]
      const sai = todos.find((d) => d.id === Number(de))
      const ja = todos.find((d) => d.id === novo.id)
      const lista = todos.filter((d) => d.id !== sai.id && d.id !== novo.id).map((d) => ({ docenteId: d.id, papel: d.papel, horas: d.horas }))
      lista.push({ docenteId: novo.id, papel: sai.papel === 'regente' || ja?.papel === 'regente' ? 'regente' : (ja?.papel ?? sai.papel), horas: (sai.horas ?? 0) + (ja?.horas ?? 0) })
      const r = await this.alocarDocentes(ctx, c.id, lista)
      fichas.push(...(r.fichas ?? []))
    }
    return { cadeiras: alvo.length, nomes: alvo.map((c) => c.nome), fichas }
  }

  async copiarDoAnoAnterior(ctx, anoLetivo) {
    ctx.actor.exigir('academico.gerir')
    const m = /^(\d{4})\/(\d{4})$/.exec(String(anoLetivo ?? ''))
    if (!m) throw new ErroValidacao('Escolha o ano lectivo.', { campo: 'anoLetivo' })
    const anterior = `${Number(m[1]) - 1}/${Number(m[2]) - 1}`
    const todas = await this.academico.listarTurmas()
    const deste = todas.filter((t) => t.anoLetivo === anoLetivo)
    const doAnterior = todas.filter((t) => t.anoLetivo === anterior)
    if (!deste.length) throw new ErroValidacao(`Não há turmas no ano lectivo ${anoLetivo}.`)
    if (!doAnterior.length) throw new ErroValidacao(`Não há turmas no ano lectivo ${anterior} para copiar.`)
    const chave = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const antigas = await this.academico.cadeirasDasTurmas(doAnterior.map((t) => t.id))
    const cursoDe = new Map(doAnterior.map((t) => [t.id, t.curso]))
    const contas = new Map((await this.contas.listar({ tipo: 'docente' })).map((c) => [c.id, c]))
    let copiadas = 0
    let semPar = 0
    const fichas = []
    for (const c of await this.academico.cadeirasDasTurmas(deste.map((t) => t.id))) {
      if (c.docentes.length || c.docentesPropostos.length) continue
      const curso = deste.find((t) => t.id === c.turmaId)?.curso
      const par = antigas.find((x) => cursoDe.get(x.turmaId) === curso && x.docentes.length && (chave(x.codigo) === chave(c.codigo) || chave(x.nome) === chave(c.nome)))
      const lista = (par?.docentes ?? []).filter((d) => contas.get(d.id)?.ativo !== false).map((d) => ({ docenteId: d.id, papel: d.papel, horas: d.horas }))
      if (!lista.length) { semPar += 1; continue }
      const r = await this.alocarDocentes(ctx, c.id, lista)
      fichas.push(...(r.fichas ?? []))
      copiadas += 1
    }
    return { copiadas, semPar, anterior, fichas }
  }

  async alocarDocentes(ctx, cadeiraId, lista) {
    ctx.actor.exigir('academico.gerir', 'academico.distribuir', 'academico.homologar')
    const c = await this.#cadeira(cadeiraId)
    // quem altera depende de onde está a lista do ano: com o Director de Ensino, só ele; com o Comandante, só ele;
    // de resto, a Repartição de Administração Escolar
    const circuito = c.turma?.distribuicao?.estado
    if (circuito === 'director' || circuito === 'devolvida_director') {
      if (!ctx.actor.pode('academico.distribuir')) throw new Conflito('A lista dos docentes deste ano lectivo está com o Director de Ensino: só ele a altera agora.')
    } else if (circuito === 'pendente') {
      if (!ctx.actor.pode('academico.homologar')) throw new Conflito('A lista dos docentes deste ano lectivo está com o Comandante: só ele a altera agora.')
    } else ctx.actor.exigir('academico.gerir')
    const docentes = validarAlocacao(lista)
    for (const d of docentes) {
      const conta = await this.contas.porId(d.docenteId)
      if (!conta || conta.tipo !== 'docente') throw new ErroValidacao('Escolha um docente.', { campo: 'docentes' })
    }
    // quem entra de novo na cadeira fica proposto até o Comandante aprovar a distribuição da turma (o Comandante
    // aprova logo); quem já estava aprovado continua (mudar o papel ou as horas não lhe tira o acesso)
    const aprovados = new Set(c.docentes.map((d) => d.id))
    // um ano lectivo fechado (os anos anteriores): é só o registo de quem leccionou — fica aprovado, sem passar pelo
    // Comandante e sem dar acesso ao portal (as notas e as turmas desse ano continuam fechadas)
    const anoLetivo = c.turma?.anoLetivo ?? (await this.academico.turma?.(c.turmaId))?.anoLetivo
    const historico = anoLetivo ? Boolean((await this.anosLetivos?.prisma.anoLetivo.findUnique({ where: { id: anoLetivo }, select: { fechado: true } }).catch(() => null))?.fechado) : false
    // em circuito (com o Director ou com o Comandante), o que muda fica proposto até o Comandante aprovar a lista
    const emCircuito = ['director', 'devolvida_director', 'pendente'].includes(circuito)
    const direto = historico || (!emCircuito && (!this.aprovacaoComandante || ctx.actor.pode('academico.homologar')))
    await this.academico.definirDocentes(c.id, docentes.map((d) => ({ ...d, estado: direto || aprovados.has(d.docenteId) ? 'aprovada' : 'proposta' })))
    // foi o Comandante a alocar: já está aprovado — quem ainda não tinha acesso recebe-o agora (como na aprovação)
    let fichas = []
    if (direto && !historico) {
      const novos = docentes.filter((d) => !aprovados.has(d.docenteId))
      if (this.aprovacaoComandante) {
        // o Comandante a alocar: a primeira aprovação (conta verificada, e-mail e a ficha de acesso)
        const contas = await Promise.all(novos.map((d) => this.contas.porId(d.docenteId)))
        fichas = (await this.aprovacoes?.libertarDocentes(ctx, contas, { fichas: true }))?.fichas ?? []
      } else {
        // sem a aprovação do Comandante: a ficha de acesso só para quem ainda não a recebeu
        for (const d of novos) {
          const r = await this.aprovacoes?.darConta(ctx, d.docenteId, { ficha: true })
          if (r?.ficha) fichas.push(r.ficha)
        }
      }
    }
    const nova = await this.academico.cadeira(c.id)
    await this.auditoria.registar(ctx, {
      acao: 'alocar_docentes', colecao: 'cadeiras', alvoId: c.id, alvoTitulo: c.nome,
      detalhes: { docentes: nova.docentes.map((d) => `${d.nome} (${d.papel}, ${d.horas} h)`), propostos: nova.docentesPropostos.map((d) => `${d.nome} (${d.papel}, ${d.horas} h)`) },
    })
    return { ...nova, fichas }
  }

  async criarHorario(ctx, cadeiraId, dados) {
    ctx.actor.exigir('academico.gerir')
    const c = await this.academico.cadeira(cadeiraId)
    if (!c) throw new NaoEncontrado('Cadeira não encontrada.')
    return this.academico.criarHorario({ cadeiraId: c.id, ...validarHorario(dados) })
  }

  async apagarHorario(ctx, id) {
    ctx.actor.exigir('academico.gerir')
    await this.academico.apagarHorario(id)
  }

  /*
    Gera o horário semanal de uma turma (ver dominio/academico/horarios/gerar.js): sem choques na turma, nos docentes
    (também com as outras turmas do ano) e nas salas. simular (por omissão) só mostra a proposta; aplicar grava-a.
    substituir: apaga primeiro os horários que a turma já tem; sem ele, esses ficam e só se marcam as cadeiras sem
    horário.
  */
  async gerarHorario(ctx, turmaId, { tempos, dias, salas = [], aplicar = false, substituir = false } = {}) {
    ctx.actor.exigir(aplicar ? 'academico.gerir' : 'academico.ver')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const { gerarHorario, tempoDe } = await import('../../../dominio/academico/horarios/gerar.js')
    const { BLOCOS_HORARIO } = await import('./horarioMensal.js')
    const blocos = (Array.isArray(tempos) && tempos.length ? tempos : BLOCOS_HORARIO).slice(0, 12)
    if (blocos.some((b) => !tempoDe(b))) throw new ErroValidacao('Os tempos escrevem-se assim: 08:30-09:20.', { campo: 'tempos' })
    const diasOk = (Array.isArray(dias) && dias.length ? dias : [1, 2, 3, 4, 5]).map(Number).filter((d) => d >= 1 && d <= 6)
    const salasOk = [...new Set((salas ?? []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 30)
    // as semanas de cada período (das datas do ano lectivo; sem elas, 16 por semestre)
    const ano = await this.anosLetivos?.prisma.anoLetivo.findUnique({ where: { id: t.anoLetivo } }).catch(() => null)
    const semanasEntre = (a, b) => (a && b ? Math.max(1, Math.round((new Date(b) - new Date(a)) / (7 * 86_400_000))) : null)
    const semanas = { 1: semanasEntre(ano?.semestre1Inicio, ano?.semestre1Fim) ?? 16, 2: semanasEntre(ano?.semestre2Inicio, ano?.semestre2Fim) ?? 16, anual: semanasEntre(ano?.inicio, ano?.fim) ?? 32 }
    const docentesDe = (c) => [...(c.docentes ?? []), ...(c.docentesPropostos ?? [])].map((d) => d.id)
    const cadeiras = await this.academico.cadeirasDasTurmas([t.id])
    const proprios = await this.academico.horariosDasCadeiras(cadeiras.map((c) => c.id))
    // as outras turmas do mesmo ano: os horários dos seus docentes e das salas
    const outras = (await this.academico.listarTurmas()).filter((x) => x.anoLetivo === t.anoLetivo && x.id !== t.id)
    const cadOutras = outras.length ? await this.academico.cadeirasDasTurmas(outras.map((x) => x.id)) : []
    const porCadeira = new Map([...cadeiras, ...cadOutras].map((c) => [c.id, c]))
    const ocupa = (h, daTurma) => ({ diaSemana: h.diaSemana, inicio: h.inicio, fim: h.fim, sala: h.sala, periodo: porCadeira.get(h.cadeiraId)?.periodo ?? '1', docenteIds: docentesDe(porCadeira.get(h.cadeiraId) ?? {}), daTurma })
    const ocupados = (await this.academico.horariosDasCadeiras(cadOutras.map((c) => c.id))).map((h) => ocupa(h, false))
    if (!substituir) ocupados.push(...proprios.map((h) => ocupa(h, true)))
    const comHorario = new Set(proprios.map((h) => h.cadeiraId))
    const aMarcar = cadeiras.filter((c) => substituir || !comHorario.has(c.id)).map((c) => ({ id: c.id, codigo: c.codigo, nome: c.nome, periodo: String(c.periodo ?? '1'), horas: Number(c.horas) || 0, docenteIds: docentesDe(c) }))
    const r = gerarHorario({ cadeiras: aMarcar, ocupados, tempos: blocos, dias: diasOk, salas: salasOk, semanas })
    if (aplicar) {
      if (substituir) for (const h of proprios) await this.academico.apagarHorario(h.id)
      for (const h of r.horario) await this.academico.criarHorario({ cadeiraId: h.cadeiraId, diaSemana: h.diaSemana, inicio: h.inicio, fim: h.fim, sala: h.sala })
      await this.auditoria.registar(ctx, { acao: 'gerar_horario', colecao: 'horarios', alvoId: t.id, alvoTitulo: `Horário de ${t.nome}`, detalhes: { tempos: r.horario.length, substituir: Boolean(substituir), semLugar: r.semLugar.length } })
    }
    const nomes = new Map(cadeiras.flatMap((c) => [...(c.docentes ?? []), ...(c.docentesPropostos ?? [])]).map((d) => [d.id, d.nome]))
    return { ...r, horario: r.horario.map((h) => ({ ...h, docentes: h.docenteIds.map((id) => nomes.get(id)).filter(Boolean) })), aplicado: Boolean(aplicar), tempos: blocos, dias: diasOk, semanas, mantidos: substituir ? 0 : proprios.length }
  }
}
