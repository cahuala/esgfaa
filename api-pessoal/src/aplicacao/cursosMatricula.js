import { conflito, invalido, naoEncontrado } from '../erros.js'
import { nomeDoPosto } from '../dominio/pessoal/hierarquia.js'
import { ordenarPorHierarquia } from '../dominio/pessoal/ordem.js'
import { exigir } from './sessao.js'

/*
  Os cursos em que o Pessoal matricula os estudantes, ano a ano: cria-se o curso (o nome, a sigla, a edição e o
  número de vagas) e vão-se pondo os estudantes — os que já têm ficha escolhem-se; os novos registam-se primeiro.
  Chegando às vagas, a turma está cheia: só se acrescenta mais alguém aumentando as vagas. O curso de cada estudante
  fica nos anos académicos da ficha e segue para a Gestão Escolar, onde a Administração Escolar matricula na turma e
  atribui o número de matrícula.
*/
const ANO = /^(\d{4})\/(\d{4})$/
const texto = (v, max) => String(v ?? '').trim().slice(0, max)

export class ServicoCursosMatricula {
  constructor({ bd, auditoria, pessoas }) {
    Object.assign(this, { bd, auditoria, pessoas })
  }

  #validarAno(anoLetivo) {
    const m = ANO.exec(String(anoLetivo ?? ''))
    if (!m || Number(m[2]) !== Number(m[1]) + 1) throw invalido('Ano lectivo inválido (ex.: 2026/2027).', 'anoLetivo')
  }

  async #estudantesDe(c) {
    const anos = await this.bd.anoAcademico.findMany({ where: { anoLetivo: c.anoLetivo, papel: 'estudante', curso: c.nome }, select: { pessoaId: true, concluido: true } })
    if (!anos.length) return []
    const ps = await this.bd.pessoa.findMany({
      where: { id: { in: anos.map((a) => a.pessoaId) } },
      select: { id: true, nome: true, nip: true, numeroAgente: true, posto: true, postoExterno: true, ramo: true, tipo: true, fotoId: true, ativo: true, unidadeOrigem: true, unidade: { select: { nome: true } } },
    })
    return ordenarPorHierarquia(ps, new Map()).map((p) => ({
      id: p.id, nome: p.nome, nip: p.nip || p.numeroAgente || '', posto: p.posto ? nomeDoPosto(p.posto, p.ramo) : p.postoExterno || (p.tipo === 'civil' ? 'Civil' : ''),
      ramo: p.ramo ?? '', fotoId: p.fotoId, ativo: p.ativo, unidade: p.unidadeOrigem || p.unidade?.nome || '',
      concluido: anos.find((a) => a.pessoaId === p.id)?.concluido ?? null,
    }))
  }

  // os cursos do ano, com quantos estão inscritos (e quem, ao abrir um)
  async listar(u, anoLetivo) {
    exigir(u, 'ver')
    this.#validarAno(anoLetivo)
    const cursos = await this.bd.cursoMatricula.findMany({ where: { anoLetivo }, orderBy: { nome: 'asc' } })
    const contagem = await this.bd.anoAcademico.groupBy({ by: ['curso'], where: { anoLetivo, papel: 'estudante' }, _count: true })
    const n = new Map(contagem.map((x) => [x.curso, x._count]))
    // os cursos das fichas que ainda não foram criados aqui (as cargas das listas de cada ano): também aparecem
    const semCurso = contagem.filter((x) => x.curso && !cursos.some((c) => c.nome === x.curso)).map((x) => ({ id: null, anoLetivo, nome: x.curso, sigla: '', edicao: '', vagas: 0, inscritos: x._count, cheio: false, porCriar: true }))
    return [...cursos.map((c) => ({ ...c, inscritos: n.get(c.nome) ?? 0, cheio: c.vagas > 0 && (n.get(c.nome) ?? 0) >= c.vagas })), ...semCurso]
  }

  async curso(u, id) {
    exigir(u, 'ver')
    const c = await this.bd.cursoMatricula.findUnique({ where: { id } })
    if (!c) throw naoEncontrado('Curso não encontrado.')
    const estudantes = await this.#estudantesDe(c)
    return { ...c, inscritos: estudantes.length, cheio: c.vagas > 0 && estudantes.length >= c.vagas, estudantes }
  }

  async guardar(u, id, d) {
    exigir(u, 'editar')
    const atual = id ? await this.bd.cursoMatricula.findUnique({ where: { id } }) : null
    if (id && !atual) throw naoEncontrado('Curso não encontrado.')
    const anoLetivo = d.anoLetivo ?? atual?.anoLetivo
    this.#validarAno(anoLetivo)
    const nome = texto(d.nome ?? atual?.nome, 200)
    if (nome.length < 5) throw invalido('Escreva o nome do curso (ex.: 32.º Curso Superior de Comando e Direcção).', 'nome')
    const vagas = Number(d.vagas ?? atual?.vagas ?? 0)
    if (!Number.isInteger(vagas) || vagas < 0 || vagas > 500) throw invalido('Vagas: de 0 (sem limite) a 500.', 'vagas')
    const dados = { nome, sigla: texto(d.sigla ?? atual?.sigla, 20).toUpperCase(), edicao: texto(d.edicao ?? atual?.edicao, 10), vagas }
    if (atual) {
      const inscritos = await this.bd.anoAcademico.count({ where: { anoLetivo: atual.anoLetivo, papel: 'estudante', curso: atual.nome } })
      if (vagas > 0 && vagas < inscritos) throw invalido(`O curso já tem ${inscritos} estudante(s): as vagas não podem ser menos.`, 'vagas')
    }
    try {
      const c = await this.bd.$transaction(async (tx) => {
        const r = atual ? await tx.cursoMatricula.update({ where: { id }, data: { ...dados, anoLetivo } }) : await tx.cursoMatricula.create({ data: { ...dados, anoLetivo, criadoPor: u.nome ?? '' } })
        // mudou o nome ou o ano lectivo: os estudantes acompanham (o curso das fichas é o nome, no ano)
        const mudou = atual && (atual.nome !== nome || atual.anoLetivo !== anoLetivo)
        if (mudou) await tx.anoAcademico.updateMany({ where: { anoLetivo: atual.anoLetivo, papel: 'estudante', curso: atual.nome }, data: { curso: nome, anoLetivo } })
        return r
      })
      if (atual && (atual.nome !== nome || atual.anoLetivo !== anoLetivo)) await this.#reenviar(anoLetivo, nome)
      await this.auditoria.registar(u, atual ? 'editar_curso_matricula' : 'criar_curso_matricula', `${nome} (${anoLetivo}) · ${vagas || 'sem limite de'} vagas`)
      return this.curso(u, c.id)
    } catch (e) {
      if (e?.code === 'P2002') throw conflito(`Já existe o curso «${nome}» em ${anoLetivo}.`)
      throw e
    }
  }

  async apagar(u, id) {
    exigir(u, 'editar')
    const c = await this.bd.cursoMatricula.findUnique({ where: { id } })
    if (!c) throw naoEncontrado('Curso não encontrado.')
    if (await this.bd.anoAcademico.count({ where: { anoLetivo: c.anoLetivo, papel: 'estudante', curso: c.nome } })) throw conflito('O curso tem estudantes: tire-os primeiro.')
    await this.bd.cursoMatricula.delete({ where: { id } })
    await this.auditoria.registar(u, 'apagar_curso_matricula', `${c.nome} (${c.anoLetivo})`)
  }

  // pôr um estudante no curso (já com ficha): com a turma cheia, recusa
  async inscrever(u, id, pessoaId) {
    exigir(u, 'editar')
    const c = await this.bd.cursoMatricula.findUnique({ where: { id } })
    if (!c) throw naoEncontrado('Curso não encontrado.')
    const p = await this.bd.pessoa.findUnique({ where: { id: pessoaId }, select: { id: true, nome: true, vinculo: true, outrosVinculos: true, ativo: true } })
    if (!p) throw naoEncontrado('Ficha não encontrada.')
    if (await this.bd.anoAcademico.findFirst({ where: { pessoaId, anoLetivo: c.anoLetivo, papel: 'estudante', curso: c.nome } })) throw conflito(`${p.nome} já está neste curso.`)
    const inscritos = await this.bd.anoAcademico.count({ where: { anoLetivo: c.anoLetivo, papel: 'estudante', curso: c.nome } })
    if (c.vagas > 0 && inscritos >= c.vagas) throw conflito(`A turma está cheia (${inscritos} de ${c.vagas} vagas). Para acrescentar ${p.nome}, aumente primeiro as vagas do curso.`)
    // quem não era estudante (o militar funcionário que vai fazer um curso) passa a sê-lo também
    if (p.vinculo !== 'estudante' && !(p.outrosVinculos ?? []).includes('estudante')) {
      await this.bd.pessoa.update({ where: { id: p.id }, data: { outrosVinculos: [...(p.outrosVinculos ?? []), 'estudante'] } })
    }
    await this.pessoas.marcarAnoAcademico(u, p.id, { anoLetivo: c.anoLetivo, papel: 'estudante', curso: c.nome })
    await this.auditoria.registar(u, 'inscrever_curso_matricula', `${p.nome} → ${c.nome} (${c.anoLetivo})`)
    const r = await this.curso(u, id)
    return { ...r, aviso: r.cheio ? `A turma ficou cheia: ${r.inscritos} de ${r.vagas} vagas.` : null }
  }

  async retirar(u, id, pessoaId) {
    exigir(u, 'editar')
    const c = await this.bd.cursoMatricula.findUnique({ where: { id } })
    if (!c) throw naoEncontrado('Curso não encontrado.')
    const r = await this.bd.anoAcademico.deleteMany({ where: { pessoaId, anoLetivo: c.anoLetivo, papel: 'estudante', curso: c.nome } })
    if (!r.count) throw naoEncontrado('Esse estudante não está neste curso.')
    await this.bd.sincronizacao.updateMany({ where: { pessoaId }, data: { estado: 'pendente', tentativas: 0, erro: '' } })
    this.pessoas.aoMudarPortal?.()
    await this.auditoria.registar(u, 'retirar_curso_matricula', `ficha #${pessoaId} ← ${c.nome} (${c.anoLetivo})`)
    return this.curso(u, id)
  }

  // um curso que mudou de nome: os estudantes voltam a ser enviados à Gestão Escolar
  async #reenviar(anoLetivo, curso) {
    const ids = (await this.bd.anoAcademico.findMany({ where: { anoLetivo, papel: 'estudante', curso }, select: { pessoaId: true } })).map((x) => x.pessoaId)
    if (ids.length) await this.bd.sincronizacao.updateMany({ where: { pessoaId: { in: ids } }, data: { estado: 'pendente', tentativas: 0, erro: '' } })
    this.pessoas.aoMudarPortal?.()
  }
}
