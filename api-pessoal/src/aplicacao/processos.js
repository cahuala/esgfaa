import { conflito, invalido, naoEncontrado } from '../erros.js'
import { emSerie } from '../infraestrutura/bd.js'
import { abreviaturaDoPosto, nomeDoPosto } from '../dominio/pessoal/hierarquia.js'
import { exigir } from './sessao.js'
import { ordenarPorHierarquia } from '../dominio/pessoal/ordem.js'
import { SO_EFECTIVO } from '../dominio/pessoal/ficha.js'
import { posicoesUnidades } from './ordem.js'

export const TIPOS_DOCUMENTO = {
  bi: 'Bilhete de Identidade', foto: 'Fotografia', certificado: 'Certificado de habilitações', diploma: 'Diploma de curso militar',
  extracto_promocao: 'Extracto de promoção', extracto_nomeacao: 'Extracto de nomeação', extracto_graduacao: 'Extracto de graduação', extracto_exoneracao: 'Extracto de exoneração',
  extracto_reserva: 'Extracto de passagem à reserva', extracto_reforma: 'Extracto de reforma', extracto_progressao: 'Extracto de progressão', extracto_curso: 'Extracto de nomeação para curso', extracto: 'Extracto',
  louvor: 'Louvor / condecoração', punicao: 'Punição', saude: 'Inspecção médica', contrato: 'Contrato', declaracao: 'Declaração', outro: 'Outro',
}
export const ESTADOS_PROCESSO = { activo: 'Activo', encapado: 'Encapado', em_falta: 'Pasta em falta', arquivado: 'Arquivado' }
const dia = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null)

// o que falta na ficha para o processo individual estar actualizado
export function dadosEmFalta(p, docs = []) {
  const f = []
  const falta = (cond, texto) => { if (!cond) f.push(texto) }
  falta(p.bi, 'N.º do BI'); falta(p.dataNascimento, 'Data de nascimento'); falta(p.genero, 'Género'); falta(p.fotoId, 'Fotografia')
  falta(p.telefone, 'Telefone'); falta(p.habilitacao, 'Habilitações'); falta(p.pai || p.mae, 'Filiação'); falta(p.provincia, 'Naturalidade (província)')
  falta(p.unidadeId, 'Unidade')
  if (p.tipo === 'militar') {
    falta(p.dataIngresso, 'Data de ingresso nas FAA'); falta(p.dataAntiguidadePosto, 'Antiguidade no posto'); falta(p.quadroEspecial, 'Quadro especial')
    falta(docs.some((d) => d.tipo === 'extracto_promocao'), 'Extracto de promoção ao posto actual')
  } else falta(p.dataAdmissao, 'Data de admissão')
  falta(docs.some((d) => d.tipo === 'bi'), 'Cópia do BI digitalizada')
  return f
}

/*
  Processos individuais: n.º PI-NNNNN de cada pessoa, onde está a pasta física
  (estante > prateleira > posição), o estado, os documentos digitalizados e o que falta actualizar.
*/
export class ServicoProcessos {
  constructor({ bd, auditoria, ficheiros, listas = null }) {
    Object.assign(this, { bd, auditoria, ficheiros, listas })
  }

  // os tipos de documento em uso (Configurações › Listas do sistema)
  async #tipos() {
    return this.listas ? (await this.listas.todas()).tiposDocumento : TIPOS_DOCUMENTO
  }

  async catalogo(u, { incompletos } = {}) {
    exigir(u, 'ver')
    const l = await this.bd.pessoa.findMany({ where: { ativo: true, AND: [SO_EFECTIVO] }, include: { processo: true, unidade: { select: { nome: true } }, cargo: { select: { funcao: true } }, documentos: { select: { tipo: true } } }, orderBy: { nome: 'asc' } })
    const r = l.map((p) => {
      const falta = dadosEmFalta(p, p.documentos)
      return {
        posto: p.posto, vinculo: p.vinculo, missaoServico: p.estado === 'missao_servico', unidadeId: p.unidadeId, funcao: p.cargo?.funcao, dataAntiguidadePosto: p.dataAntiguidadePosto,
        id: p.id, nome: p.nome, tipo: p.tipo, nip: p.nip, numeroAgente: p.numeroAgente, ramo: p.ramo, fotoId: p.fotoId, postoNome: p.posto ? nomeDoPosto(p.posto, p.ramo) : p.categoriaCivil || 'Civil',
        unidadeNome: p.unidade?.nome ?? '', numero: p.processo?.numero ?? '', estante: p.processo?.estante ?? '', prateleira: p.processo?.prateleira ?? '', posicao: p.processo?.posicao ?? '', abreviatura: p.posto ? abreviaturaDoPosto(p.posto, p.ramo) : '', localizacao: p.processo ? [p.processo.estante, p.processo.prateleira, p.processo.posicao].filter(Boolean).join(' › ') : '',
        estado: p.processo?.estado ?? '', estadoNome: ESTADOS_PROCESSO[p.processo?.estado] ?? 'Sem processo', documentos: p.documentos.length, emFalta: falta, completo: !falta.length,
      }
    })
    const ordenada = ordenarPorHierarquia(r, await posicoesUnidades(this.bd))
    return incompletos ? ordenada.filter((x) => !x.completo) : ordenada
  }

  async guardar(u, pessoaId, { estante = '', prateleira = '', posicao = '', estado = 'activo', observacoes = '' }) {
    exigir(u, 'editar')
    if (!ESTADOS_PROCESSO[estado]) throw invalido('Estado desconhecido.', 'estado')
    const p = await this.bd.pessoa.findUnique({ where: { id: pessoaId }, include: { processo: true } })
    if (!p) throw naoEncontrado('Ficha não encontrada.')
    const dados = { estante, prateleira, posicao, estado, observacoes }
    if (estante && prateleira && posicao) {
      const ocupada = await this.bd.processo.findFirst({ where: { estante, prateleira, posicao, pessoaId: { not: pessoaId } }, include: { pessoa: { select: { nome: true } } } })
      if (ocupada) throw conflito(`Essa posição da estante já tem o processo ${ocupada.numero} (${ocupada.pessoa.nome}).`)
    }
    if (p.processo) return this.bd.processo.update({ where: { pessoaId }, data: dados })
    // n.º sequencial PI-00001; os pedidos ao mesmo tempo numeram-se um a um (emSerie)
    const r = await emSerie(this.bd, 'processos', async (tx) => {
      let n = (await tx.processo.count()) + 1
      while (await tx.processo.findUnique({ where: { numero: `PI-${String(n).padStart(5, '0')}` }, select: { pessoaId: true } })) n++
      return tx.processo.create({ data: { ...dados, pessoaId, numero: `PI-${String(n).padStart(5, '0')}` } })
    })
    await this.auditoria.registar(u, 'abrir_processo', `${r.numero}: ${p.nome}`)
    return r
  }

  async documentos(u, pessoaId) {
    exigir(u, 'ver')
    const tipos = await this.#tipos()
    return (await this.bd.documentoPessoal.findMany({ where: { pessoaId }, orderBy: [{ data: 'desc' }, { id: 'desc' }] })).map((d) => ({ ...d, data: dia(d.data), tipoNome: tipos[d.tipo] ?? d.tipo }))
  }

  async adicionarDocumento(u, pessoaId, { tipo, titulo, data }, ficheiro) {
    exigir(u, 'editar')
    const tipos = await this.#tipos()
    if (!tipos[tipo]) throw invalido('Tipo de documento desconhecido.', 'tipo')
    if (!(await this.bd.pessoa.count({ where: { id: pessoaId } }))) throw naoEncontrado('Ficha não encontrada.')
    const f = await this.ficheiros.guardar(ficheiro)
    const d = await this.bd.documentoPessoal.create({ data: { pessoaId, tipo, titulo: titulo || tipos[tipo], data: data ? new Date(data) : null, ...f, criadoPor: u.email } })
    await this.auditoria.registar(u, 'anexar_documento', `${d.titulo} (ficha #${pessoaId})`)
    return { ...d, data: dia(d.data), tipoNome: tipos[d.tipo] }
  }

  async ficheiro(u, id) {
    exigir(u, 'ver')
    const d = await this.bd.documentoPessoal.findUnique({ where: { id } })
    if (!d) throw naoEncontrado('Documento não encontrado.')
    await this.auditoria.registar(u, 'abrir_documento', `${d.titulo} (ficha #${d.pessoaId})`)
    return { caminho: this.ficheiros.caminho(d.ficheiro), nome: d.nomeOriginal, mime: d.mime }
  }

  async removerDocumento(u, id) {
    exigir(u, 'editar')
    const d = await this.bd.documentoPessoal.findUnique({ where: { id } })
    if (!d) throw naoEncontrado('Documento não encontrado.')
    await this.bd.documentoPessoal.delete({ where: { id } })
    // o mesmo extracto pode estar no processo de vários: só se apaga o ficheiro quando ninguém o usa
    const usado = (await this.bd.documentoPessoal.count({ where: { ficheiro: d.ficheiro } })) + (await this.bd.extracto.count({ where: { ficheiro: d.ficheiro } }))
    if (!usado) this.ficheiros.apagar(d.ficheiro)
    await this.auditoria.registar(u, 'remover_documento', `${d.titulo} (ficha #${d.pessoaId})`)
  }
}
