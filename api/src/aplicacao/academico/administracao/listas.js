import { ErroValidacao } from '../../../dominio/comum/erros.js'
import { ordenarPorHierarquia } from '../../../dominio/academico/pessoas/hierarquia.js'

/*
  As listas do ano lectivo (Administração Escolar): num só pedido, as turmas do ano, os discentes matriculados (com a
  turma e o curso) e os docentes das cadeiras (com as cadeiras e as horas). Com «pessoal», os dados pessoais (telefone,
  data de nascimento…) vêm ao vivo do Sistema de Pessoal — só na resposta, nunca guardados aqui.
*/
export class ServicoListas {
  constructor({ academico, contas, fichasPessoal = null, aprovacoes, conteudos = null }) {
    Object.assign(this, { academico, contas, fichasPessoal, aprovacoes, conteudos })
  }

  async listas(ctx, { anoLetivo, pessoal = false }) {
    ctx.actor.exigir('academico.ver')
    if (!/^\d{4}\/\d{4}$/.test(String(anoLetivo ?? ''))) throw new ErroValidacao('Escolha o ano lectivo.', { campo: 'anoLetivo' })
    const turmas = (await this.academico.listarTurmas()).filter((t) => t.anoLetivo === anoLetivo)
    const cursos = this.conteudos ? new Map((await this.conteudos.listar('cursos')).map((c) => [c.id, (c.dados ?? c).nome ?? c.titulo ?? c.id])) : new Map()
    // os discentes: as matrículas não anuladas de cada turma
    const discentes = []
    for (const t of turmas) {
      for (const m of await this.academico.matriculasDaTurma(t.id)) {
        if (m.estado === 'anulada') continue
        discentes.push({ ...m.estudante, matricula: m.estado, turma: t.nome, turmaId: t.id, curso: t.curso, cursoNome: cursos.get(t.curso) ?? t.nome })
      }
    }
    // os docentes do ano (a distribuição: cadeiras e horas), com a ficha da conta (fotografia, posto, NIP)
    const dist = await this.aprovacoes.listaDoAno(ctx, anoLetivo)
    const contas = new Map((await this.contas.listar({ tipo: 'docente' })).map((c) => [c.id, c]))
    const docentes = dist.docentes.map((d) => {
      const c = contas.get(d.id)
      return { ...d, temFoto: c?.temFoto ?? false, email: c?.email ?? '', ativo: c?.ativo ?? true, dados: { ...(c?.dados ?? {}) } }
    })
    let consultaPessoal = null
    if (pessoal && this.fichasPessoal) consultaPessoal = await this.fichasPessoal.completarContas([...discentes, ...docentes])
    return {
      anoLetivo, consultaPessoal,
      turmas: turmas.map((t) => ({ id: t.id, nome: t.nome, curso: t.curso, cursoNome: cursos.get(t.curso) ?? t.nome, ativa: t.ativa })),
      discentes: ordenarPorHierarquia(discentes),
      docentes, semDocente: dist.semDocente,
    }
  }
}
