import { Conflito, NaoEncontrado, ErroValidacao } from '../../../dominio/comum/erros.js'
import { FORMAS_AVALIACAO, FORMULAS, MODELOS_PLANO, TERMOS, TIPOS_AVALIACAO, validarPlano, verificarCargaHoraria } from '../../../dominio/academico/avaliacao/planoCurso.js'

/*
  Planos de curso da ESG (Administração Escolar): as regras de avaliação de cada curso num ano lectivo
  (blocos, coeficientes, ajuste do Comandante), os modelos dos planos 2026/2027 para carregar numa turma,
  a verificação da carga horária e a pauta geral pelo plano. As provas (TAI/TAG) e as notas de cada UC
  também se gerem daqui, como no portal.
*/
export class ServicoPlanosCurso {
  constructor(dependencias) {
    Object.assign(this, dependencias)
  }

  async listar(ctx) {
    ctx.actor.exigir('academico.ver')
    return { planos: await this.planosCurso.planos(), modelos: Object.fromEntries(Object.entries(MODELOS_PLANO).map(([k, m]) => [k, { nome: m.plano.nome, cadeiras: m.cadeiras.length }])), formulas: FORMULAS, termos: TERMOS, tipos: TIPOS_AVALIACAO, formas: FORMAS_AVALIACAO }
  }

  // o plano de um ano fechado fica como estava (cada ano tem a sua versão do plano)
  async #exigirAberto(anoLetivo) {
    const a = anoLetivo ? await this.anosLetivos?.prisma.anoLetivo.findUnique({ where: { id: anoLetivo } }).catch(() => null) : null
    if (a?.fechado) throw new Conflito(`O ano lectivo ${anoLetivo} está fechado: o plano de curso desse ano fica como estava. Para o ano novo, copie-o (Turma › Plano de curso).`)
  }

  async guardar(ctx, id, dados) {
    ctx.actor.exigir('academico.gerir')
    const limpo = validarPlano(dados)
    await this.#exigirAberto(limpo.anoLetivo)
    if (id) await this.#exigirAberto((await this.planosCurso.plano(Number(id)))?.anoLetivo)
    const p = await this.planosCurso.guardarPlano(id ? Number(id) : null, limpo).catch((e) => {
      if (e?.code === 'P2002') throw new ErroValidacao('Já existe um plano para este curso e ano lectivo.', { campo: 'anoLetivo' })
      throw e
    })
    await this.auditoria.registar(ctx, { acao: id ? 'editar_plano_curso' : 'criar_plano_curso', colecao: 'planos_curso', alvoId: p.id, alvoTitulo: p.nome })
    return p
  }

  async apagar(ctx, id) {
    ctx.actor.exigir('academico.gerir')
    const p = await this.planosCurso.plano(id)
    if (!p) throw new NaoEncontrado('Plano não encontrado.')
    await this.#exigirAberto(p.anoLetivo)
    await this.planosCurso.apagarPlano(p.id)
    await this.auditoria.registar(ctx, { acao: 'apagar_plano_curso', colecao: 'planos_curso', alvoId: p.id, alvoTitulo: p.nome })
  }

  /*
    Carrega um modelo (ex.: o plano do 32.º CSCD 2026/2027) numa turma: cria o plano do curso e do ano
    lectivo da turma (se ainda não existir) e as UC com o bloco, as horas e os créditos. As UC que a turma
    já tem (pelo código) ficam com o bloco, as horas e os créditos do modelo.
  */
  async carregarModelo(ctx, turmaId, chave) {
    ctx.actor.exigir('academico.gerir')
    const m = MODELOS_PLANO[chave]
    if (!m) throw new ErroValidacao('Modelo desconhecido.', { campo: 'modelo' })
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    await this.#exigirAberto(t.anoLetivo)
    let plano = await this.planosCurso.daTurma(t)
    if (!plano) plano = await this.planosCurso.guardarPlano(null, validarPlano({ ...m.plano, curso: t.curso, anoLetivo: t.anoLetivo }))
    const existentes = await this.academico.cadeirasDasTurmas([t.id])
    let criadas = 0
    let atualizadas = 0
    for (const c of m.cadeiras) {
      const dados = { periodo: c.periodo, bloco: c.bloco, creditos: c.creditos, horasContacto: c.horasContacto, horasNaoContacto: c.horasNaoContacto, horas: c.horasContacto + c.horasNaoContacto, tii: Boolean(c.tii) }
      const ja = existentes.find((x) => x.codigo === c.codigo)
      if (ja) { await this.academico.atualizarCadeira(ja.id, dados); atualizadas++ } else { await this.academico.criarCadeira({ turmaId: t.id, codigo: c.codigo, nome: c.nome, periodo: c.periodo, descricao: '', ...dados }); criadas++ }
    }
    await this.auditoria.registar(ctx, { acao: 'carregar_plano_curso', colecao: 'planos_curso', alvoId: plano.id, alvoTitulo: `${plano.nome} → ${t.nome}`, detalhes: { criadas, atualizadas } })
    return { plano, criadas, atualizadas }
  }

  // o documento do plano (PDF): quem está numa turma deste curso e ano lectivo pode abri-lo no portal
  async documento(ctx, id, { removerFicheiro }, ficheiro) {
    try {
      ctx.actor.exigir('academico.gerir')
      const p = await this.planosCurso.plano(id)
      if (!p) throw new NaoEncontrado('Plano não encontrado.')
      let ficheiroId = null
      if (ficheiro) {
        if (ficheiro.tipo !== 'application/pdf' || !this.privados.confirmarTipo(ficheiro.caminho, ficheiro.tipo)) throw new ErroValidacao('O plano do curso tem de ser um PDF.', { campo: 'ficheiro' })
        ficheiroId = ficheiro.caminho.split(/[\\/]/).pop().split('.')[0]
        await this.academico.criarFicheiro({ id: ficheiroId, caminho: this.privados.relativo(ficheiro.caminho), nome: ficheiro.nome, tipo: ficheiro.tipo, tamanho: ficheiro.tamanho })
      } else if (removerFicheiro !== true && removerFicheiro !== 'true') throw new ErroValidacao('Escolha o PDF do plano do curso.', { campo: 'ficheiro' })
      const g = await this.planosCurso.guardarPlano(p.id, { ficheiroId })
      await this.auditoria.registar(ctx, { acao: ficheiro ? 'enviar_documento_plano' : 'remover_documento_plano', colecao: 'planos_curso', alvoId: p.id, alvoTitulo: p.nome })
      return g
    } catch (e) {
      if (ficheiro) this.privados.apagar(ficheiro.caminho)
      throw e
    }
  }

  // o plano da turma, as UC com os blocos e os avisos da carga horária
  async daTurma(ctx, turmaId) {
    ctx.actor.exigir('academico.ver')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const [plano, cadeiras] = await Promise.all([this.planosCurso.daTurma(t), this.academico.cadeirasDasTurmas([t.id])])
    const ucs = cadeiras.map((c) => ({ id: c.id, codigo: c.codigo, nome: c.nome, periodo: c.periodo, bloco: c.bloco, creditos: c.creditos, horasContacto: c.horasContacto, horasNaoContacto: c.horasNaoContacto, tii: c.tii }))
    const avisos = verificarCargaHoraria(ucs)
    if (plano) for (const u of ucs) if (plano.blocos.length && !plano.blocos.some((b) => b.sigla === u.bloco)) avisos.push(`${u.codigo} ${u.nome}: sem bloco do plano.`)
    const anterior = plano ? null : await this.#anterior(t)
    return { turma: t, plano, ucs, avisos, anterior: anterior && { id: anterior.id, nome: anterior.nome, anoLetivo: anterior.anoLetivo }, modelos: Object.fromEntries(Object.entries(MODELOS_PLANO).map(([k, x]) => [k, x.plano.nome])) }
  }

  // o plano mais recente do mesmo curso antes do ano da turma
  async #anterior(t) {
    return (await this.planosCurso.planos()).filter((p) => p.curso === t.curso && p.anoLetivo < t.anoLetivo).sort((a, b) => b.anoLetivo.localeCompare(a.anoLetivo))[0] ?? null
  }

  /*
    Plano com versões: o plano do ano novo começa como cópia do do ano anterior (as regras, os blocos e os
    coeficientes) e as UC da turma desse ano (bloco, créditos, horas, TII) — depois muda-se só o do ano novo; o do
    ano anterior fica como estava.
  */
  async copiarAnterior(ctx, turmaId) {
    ctx.actor.exigir('academico.gerir')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    await this.#exigirAberto(t.anoLetivo)
    if (await this.planosCurso.daTurma(t)) throw new Conflito('Esta turma já tem plano de curso.')
    const a = await this.#anterior(t)
    if (!a) throw new NaoEncontrado('Não há plano deste curso em anos anteriores.')
    const nome = a.nome.includes(a.anoLetivo) ? a.nome.replace(a.anoLetivo, t.anoLetivo) : `${a.nome} (${t.anoLetivo})`
    const plano = await this.planosCurso.guardarPlano(null, validarPlano({ ...a, nome, curso: t.curso, anoLetivo: t.anoLetivo }))
    // as UC da turma do mesmo curso nesse ano
    const turmaAnterior = (await this.academico.listarTurmas()).find((x) => x.curso === t.curso && x.anoLetivo === a.anoLetivo)
    const deAntes = turmaAnterior ? await this.academico.cadeirasDasTurmas([turmaAnterior.id]) : []
    const existentes = await this.academico.cadeirasDasTurmas([t.id])
    let criadas = 0
    let atualizadas = 0
    for (const c of deAntes) {
      const dados = { periodo: c.periodo, bloco: c.bloco, creditos: c.creditos, horasContacto: c.horasContacto, horasNaoContacto: c.horasNaoContacto, horas: c.horas, tii: Boolean(c.tii) }
      const ja = existentes.find((x) => x.codigo === c.codigo)
      if (ja) { await this.academico.atualizarCadeira(ja.id, dados); atualizadas++ } else { await this.academico.criarCadeira({ turmaId: t.id, codigo: c.codigo, nome: c.nome, descricao: '', ...dados }); criadas++ }
    }
    await this.auditoria.registar(ctx, { acao: 'copiar_plano_curso', colecao: 'planos_curso', alvoId: plano.id, alvoTitulo: `${a.nome} → ${plano.nome}`, detalhes: { criadas, atualizadas } })
    return { plano, criadas, atualizadas }
  }

  async pautaGeral(ctx, turmaId) {
    ctx.actor.exigir('academico.ver')
    const t = await this.academico.turma(turmaId)
    if (!t) throw new NaoEncontrado('Turma não encontrada.')
    const r = await this.esg.pautaGeral(t)
    if (!r) throw new NaoEncontrado('Esta turma não tem plano de curso da ESG.')
    return { turma: t, ...r }
  }

  // ---------- provas e notas de uma UC (como o docente) ----------

  async #cadeira(id) {
    const c = await this.academico.cadeira(id)
    if (!c) throw new NaoEncontrado('Cadeira não encontrada.')
    return c
  }

  async criarProva(ctx, cadeiraId, dados) {
    ctx.actor.exigir('academico.notas')
    return this.esg.criarAvaliacao(ctx, await this.#cadeira(cadeiraId), dados)
  }

  async editarProva(ctx, cadeiraId, provaId, dados) {
    ctx.actor.exigir('academico.notas')
    return this.esg.editarAvaliacao(ctx, await this.#cadeira(cadeiraId), provaId, dados)
  }

  async apagarProva(ctx, cadeiraId, provaId) {
    ctx.actor.exigir('academico.notas')
    return this.esg.apagarAvaliacao(ctx, await this.#cadeira(cadeiraId), provaId)
  }

  async notasProva(ctx, cadeiraId, provaId, linhas) {
    ctx.actor.exigir('academico.notas', 'academico.homologar')
    return this.esg.gravarNotas(ctx, await this.#cadeira(cadeiraId), provaId, linhas)
  }

  async publicarProva(ctx, cadeiraId, provaId, publicar) {
    ctx.actor.exigir('academico.notas', 'academico.homologar')
    return this.esg.publicar(ctx, await this.#cadeira(cadeiraId), provaId, publicar)
  }

  /*
    Os programas das unidades curriculares, tirados dos planos de curso (instalador/conversores/programas.py): o
    objectivo geral, os objectivos específicos e o plano das sessões de cada UC. Vão para o «Programa» das cadeiras das
    turmas desse curso e ano lectivo (a cadeira reconhece-se pelo nome); uma cadeira que já tem programa fica como está.
    dados: { cursos: [{ curso: 'cscd'|'cemc'|'ceao'|'coamp', anoLetivo, ficheiro, ucs: [{ nome, sigla, carga,
    objectivoGeral, objectivosEspecificos, sessoes: [{ tema, sessao, objectivo, tempos, metodo }] }] }] }
  */
  async carregarProgramas(ctx, dados) {
    ctx.actor.exigir('academico.gerir')
    const CURSO = { cscd: /superior.de.comando/, cemc: /estado.maior.conjunto/, ceao: /estrategia.e.arte/, coamp: /asseguramento/ }
    const sem = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const pal = (v) => new Set(sem(v).replace(/\(.*?\)/g, ' ').split(/[^a-z]+/).filter((w) => w.length > 3))
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const turmas = await this.academico.listarTurmas()
    const resultado = { preenchidas: 0, jaTinham: 0, semCadeira: [] }
    for (const c of dados?.cursos ?? []) {
      const rx = CURSO[c.curso]
      const doCurso = turmas.filter((t) => rx && rx.test(sem(t.curso)) && t.anoLetivo === c.anoLetivo)
      const cadeiras = doCurso.length ? await this.academico.cadeirasDasTurmas(doCurso.map((t) => t.id)) : []
      for (const u of c.ucs ?? []) {
        if (/^(total|diversos)$/i.test(String(u.nome).trim())) continue
        const pu = pal(u.nome)
        // a cadeira com o mesmo nome (sem acentos) ou com mais palavras em comum (pelo menos 60 % das da UC)
        const eTii = /trabalho de (investigacao|fim)/.test(sem(u.nome)) || /^(TII|TFC)$/.test(u.sigla ?? '')
        const escolhidas = eTii ? cadeiras.filter((x) => x.tii) : cadeiras.filter((x) => sem(x.nome) === sem(u.nome) || (u.sigla && x.codigo === u.sigla))
        if (!escolhidas.length && !eTii) {
          const notas = cadeiras.map((x) => ({ x, n: [...pal(x.nome)].filter((w) => pu.has(w)).length / Math.max(1, Math.min(pu.size, pal(x.nome).size)) })).filter((y) => y.n >= 0.6).sort((a, b) => b.n - a.n)
          if (notas.length && (notas.length === 1 || notas[0].n > notas[1].n)) escolhidas.push(...notas.filter((y) => y.n === notas[0].n).map((y) => y.x))
        }
        if (!escolhidas.length) { resultado.semCadeira.push(`${c.curso.toUpperCase()} ${c.anoLetivo}: ${u.nome}`); continue }
        const html = [
          u.carga ? `<p><strong>Carga:</strong> ${esc(u.carga)}</p>` : '',
          u.objectivoGeral ? `<h4>Objectivo geral</h4><p>${esc(u.objectivoGeral)}</p>` : '',
          u.objectivosEspecificos?.length ? `<h4>Objectivos específicos</h4><ul>${u.objectivosEspecificos.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : '',
          u.sessoes?.length ? `<h4>Plano das sessões</h4><table><thead><tr><th>Sessão</th><th>Tema / OE</th><th>Objectivo de aprendizagem</th><th>TE</th><th>Método</th></tr></thead><tbody>${u.sessoes.map((x) => `<tr><td>${esc(x.sessao)}</td><td>${esc(x.tema)}</td><td>${esc(x.objectivo)}</td><td>${esc(x.tempos)}</td><td>${esc(x.metodo)}</td></tr>`).join('')}</tbody></table>` : '',
          `<p><small>Do plano de curso ${esc(c.anoLetivo)}${c.ficheiro ? ` (${esc(String(c.ficheiro).split('/').pop())})` : ''}.</small></p>`,
        ].join('')
        for (const x of escolhidas) {
          const atual = await this.academico.cadeira(x.id)
          if (atual?.programa && String(atual.programa).trim()) { resultado.jaTinham++; continue }
          await this.academico.atualizarCadeira(x.id, { programa: this.filtroHtml ? this.filtroHtml(html) : html })
          resultado.preenchidas++
        }
      }
    }
    await this.auditoria.registar(ctx, { acao: 'carregar_programas', colecao: 'cadeiras', alvoTitulo: `${resultado.preenchidas} programa(s) dos planos de curso`, detalhes: { jaTinham: resultado.jaTinham, semCadeira: resultado.semCadeira.length } })
    return resultado
  }

  /*
    As cadeiras do arquivo não têm horas nem créditos (os documentos da época não os trazem): ficam com os do plano
    mais recente do mesmo curso (o mesmo ano curricular) que os tem — a cadeira com o mesmo código ou nome, o TII com o
    TII/TFC, ou a única cujas palavras estão todas no nome da outra (e que nenhuma outra cadeira da turma reclama).
    Só nas que não têm horas nem créditos; a descrição (vazia) diz de onde vieram. As que não têm par ficam como estão.
  */
  async horasDoPlanoActual(ctx) {
    ctx.actor.exigir('academico.gerir')
    const sem = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    const pal = (v) => new Set(sem(v).split(' ').filter((w) => w.length > 3))
    const turmas = await this.academico.listarTurmas()
    const cadeirasDe = new Map()
    const daTurma = async (id) => {
      if (!cadeirasDe.has(id)) cadeirasDe.set(id, await this.academico.cadeirasDasTurmas([id]))
      return cadeirasDe.get(id)
    }
    const temHoras = (c) => c.creditos > 0 || c.horasContacto > 0
    const resultado = { preenchidas: 0, semPar: [] }
    for (const t of turmas) {
      const faltam = (await daTurma(t.id)).filter((c) => !temHoras(c))
      if (!faltam.length) continue
      // a turma mais recente do mesmo curso (e ano curricular) com as horas no plano
      let ref = null
      for (const r of turmas.filter((x) => x.curso === t.curso && x.anoLetivo > t.anoLetivo && (x.anoCurricular ?? 1) === (t.anoCurricular ?? 1)).sort((a, b) => b.anoLetivo.localeCompare(a.anoLetivo))) {
        if ((await daTurma(r.id)).some(temHoras)) { ref = r; break }
      }
      if (!ref) continue
      const modelo = (await daTurma(ref.id)).filter(temHoras)
      const par = new Map()
      for (const c of faltam) {
        let m = modelo.find((y) => y.codigo === c.codigo || sem(y.nome) === sem(c.nome)) ?? (c.tii ? modelo.find((y) => y.tii) : null)
        if (!m) {
          const pc = pal(c.nome)
          const todas = modelo.filter((y) => { const py = pal(y.nome); return pc.size && py.size && ([...pc].every((w) => py.has(w)) || [...py].every((w) => pc.has(w))) })
          if (todas.length === 1) m = todas[0]
        }
        if (m) par.set(c, m)
      }
      // a mesma cadeira do plano para duas da turma não dá (as horas contavam duas vezes)
      const usadas = [...par.values()].reduce((n, m) => n.set(m.id, (n.get(m.id) ?? 0) + 1), new Map())
      for (const c of faltam) {
        const m = par.get(c)
        if (!m || usadas.get(m.id) > 1) { resultado.semPar.push(`${t.anoLetivo} ${t.nome}: ${c.codigo} ${c.nome}`); continue }
        const nota = `Horas e créditos do plano de curso ${ref.anoLetivo} (${m.codigo} ${m.nome}): o plano de ${t.anoLetivo} não os tinha.`
        await this.academico.atualizarCadeira(c.id, {
          creditos: m.creditos, horasContacto: m.horasContacto, horasNaoContacto: m.horasNaoContacto, horas: m.horas || m.horasContacto + m.horasNaoContacto,
          ...(String(c.descricao ?? '').trim() ? {} : { descricao: nota }),
        })
        resultado.preenchidas++
      }
    }
    if (resultado.preenchidas) await this.auditoria.registar(ctx, { acao: 'horas_do_plano_actual', colecao: 'cadeiras', alvoTitulo: `${resultado.preenchidas} cadeira(s) do arquivo com as horas do plano actual`, detalhes: { semPar: resultado.semPar.length } })
    return resultado
  }
}
