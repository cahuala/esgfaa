import { invalido, naoEncontrado, semPermissao } from '../erros.js'
import { pode } from './sessao.js'

/*
  Reuniões do Comandante com os chefes das repartições (presenciais):
  - quem convoca: o Comandante (ou a Secretaria por ele) marca a reunião — título, dia e hora, duração, local e
    ordem de trabalhos — e escolhe os convocados (as contas do sistema; há o atalho «chefes das repartições»);
  - cada convocado vê a convocatória (e o aviso no cabeçalho), confirma a presença, a ausência ou quem o
    representa, e pode juntar documentos para apreciação na reunião (PDF, Word, Excel, imagens), que todos os
    convocados podem ler antes;
  - depois da reunião, quem convocou regista a acta e o que se decidiu sobre cada documento, ou cancela-a (todos
    são avisados). Só os convocados e quem convocou vêem a reunião.
*/
export const ESTADOS_REUNIAO = { marcada: 'Marcada', realizada: 'Realizada', cancelada: 'Cancelada' }
export const RESPOSTAS = { pendente: 'Por responder', presente: 'Estarei presente', ausente: 'Não posso estar', representado: 'Far-me-ei representar' }
const CHEFE = /^(Chefe|Director|2\.º Comandante)\b/i

const podeConvocar = (u) => u.papel === 'comandante' || pode(u, 'despachar') || pode(u, 'administrar')

export class ServicoReunioes {
  constructor({ bd, auditoria, ficheiros, tempoReal = null, agora = () => new Date() }) {
    Object.assign(this, { bd, auditoria, ficheiros, tempoReal, agora })
  }

  podeConvocar(u) { return podeConvocar(u) }

  #avisar() { this.tempoReal?.avisar('pessoal', { tipo: 'reuniao' }) }

  async #reuniao(u, id, { gerir = false } = {}) {
    const r = await this.bd.reuniao.findUnique({
      where: { id: Number(id) },
      include: {
        convocadaPor: { select: { id: true, nome: true } },
        convocados: { include: { utilizador: { select: { id: true, nome: true, email: true, pessoa: { select: { cargo: { select: { nome: true } } } } } } }, orderBy: { utilizadorId: 'asc' } },
        documentos: { include: { enviadoPor: { select: { id: true, nome: true } } }, orderBy: { id: 'asc' } },
      },
    })
    if (!r) throw naoEncontrado('Reunião não encontrada.')
    const minha = r.convocadaPorId === u.id
    const convocado = r.convocados.some((c) => c.utilizadorId === u.id)
    if (gerir ? !(minha || podeConvocar(u)) : !(minha || convocado || podeConvocar(u))) throw semPermissao()
    return { r, minha, convocado }
  }

  #paraFora(r, u) {
    return {
      id: r.id, titulo: r.titulo, data: r.data, duracaoMin: r.duracaoMin, local: r.local, ordemTrabalhos: r.ordemTrabalhos, estado: r.estado, estadoNome: ESTADOS_REUNIAO[r.estado],
      acta: r.acta, convocadaPor: r.convocadaPor, criadaEm: r.criadaEm, podeGerir: r.convocadaPorId === u.id || podeConvocar(u),
      convocados: r.convocados.map((c) => ({ id: c.utilizadorId, nome: c.utilizador.nome, cargo: c.utilizador.pessoa?.cargo?.nome ?? '', resposta: c.resposta, respostaNome: RESPOSTAS[c.resposta], observacao: c.observacao, respondidoEm: c.respondidoEm })),
      minhaResposta: r.convocados.find((c) => c.utilizadorId === u.id)?.resposta ?? null,
      documentos: (r.documentos ?? []).map((d) => ({ id: d.id, nome: d.nomeOriginal, mime: d.mime, tamanho: d.tamanho, assunto: d.assunto, apreciacao: d.apreciacao, enviadoPor: d.enviadoPor, criadoEm: d.criadoEm })),
    }
  }

  // as minhas reuniões (convocado ou quem convocou); quem convoca vê todas
  async listar(u) {
    const onde = podeConvocar(u) ? {} : { OR: [{ convocadaPorId: u.id }, { convocados: { some: { utilizadorId: u.id } } }] }
    const rs = await this.bd.reuniao.findMany({
      where: onde, orderBy: { data: 'desc' }, take: 200,
      include: { convocadaPor: { select: { id: true, nome: true } }, convocados: { include: { utilizador: { select: { id: true, nome: true, pessoa: { select: { cargo: { select: { nome: true } } } } } } } }, documentos: true },
    })
    return { podeConvocar: podeConvocar(u), reunioes: rs.map((r) => this.#paraFora(r, u)) }
  }

  async obter(u, id) {
    return this.#paraFora((await this.#reuniao(u, id)).r, u)
  }

  // quem se pode convocar: as contas activas; os chefes (pelo cargo na orgânica) vêm marcados
  async candidatos(u) {
    if (!podeConvocar(u)) throw semPermissao()
    const us = await this.bd.utilizador.findMany({ where: { ativo: true }, select: { id: true, nome: true, papel: true, pessoa: { select: { cargo: { select: { nome: true } }, unidade: { select: { nome: true } } } } }, orderBy: { nome: 'asc' } })
    return us.filter((x) => x.id !== u.id && x.papel !== 'utente').map((x) => ({ id: x.id, nome: x.nome, cargo: x.pessoa?.cargo?.nome ?? '', unidade: x.pessoa?.unidade?.nome ?? '', chefe: CHEFE.test(x.pessoa?.cargo?.nome ?? '') }))
  }

  async marcar(u, d) {
    if (!podeConvocar(u)) throw semPermissao()
    const data = new Date(d.data)
    if (Number.isNaN(data.getTime())) throw invalido('Indique o dia e a hora.', 'data')
    if (data < new Date(this.agora().getTime() - 3_600_000)) throw invalido('A reunião não pode ser no passado.', 'data')
    const ids = [...new Set(d.convocados.map(Number))].filter((x) => x && x !== u.id)
    if (!ids.length) throw invalido('Escolha pelo menos um convocado.', 'convocados')
    const r = await this.bd.reuniao.create({
      data: {
        titulo: d.titulo.trim(), data, duracaoMin: d.duracaoMin, local: d.local.trim(), ordemTrabalhos: d.ordemTrabalhos.trim(), convocadaPorId: u.id,
        convocados: { create: ids.map((utilizadorId) => ({ utilizadorId })) },
      },
    })
    await this.auditoria.registar(u, 'marcar_reuniao', r.titulo, { reuniaoId: r.id, data: data.toISOString(), convocados: ids.length })
    this.#avisar()
    return this.obter(u, r.id)
  }

  async alterar(u, id, d) {
    const { r } = await this.#reuniao(u, id, { gerir: true })
    if (r.estado !== 'marcada') throw invalido('Esta reunião já não está marcada.')
    const data = d.data ? new Date(d.data) : r.data
    if (Number.isNaN(data.getTime())) throw invalido('Indique o dia e a hora.', 'data')
    await this.bd.$transaction(async (tx) => {
      await tx.reuniao.update({ where: { id: r.id }, data: { titulo: d.titulo?.trim() ?? r.titulo, data, duracaoMin: d.duracaoMin ?? r.duracaoMin, local: d.local?.trim() ?? r.local, ordemTrabalhos: d.ordemTrabalhos?.trim() ?? r.ordemTrabalhos } })
      if (d.convocados) {
        const novos = new Set(d.convocados.map(Number).filter((x) => x && x !== r.convocadaPorId))
        await tx.reuniaoConvocado.deleteMany({ where: { reuniaoId: r.id, utilizadorId: { notIn: [...novos] } } })
        for (const id2 of novos) if (!r.convocados.some((c) => c.utilizadorId === id2)) await tx.reuniaoConvocado.create({ data: { reuniaoId: r.id, utilizadorId: id2 } })
      }
      // mudou o dia: as respostas voltam a ficar por responder
      if (data.getTime() !== r.data.getTime()) await tx.reuniaoConvocado.updateMany({ where: { reuniaoId: r.id }, data: { resposta: 'pendente', respondidoEm: null } })
    })
    await this.auditoria.registar(u, 'alterar_reuniao', r.titulo, { reuniaoId: r.id })
    this.#avisar()
    return this.obter(u, r.id)
  }

  async responder(u, id, { resposta, observacao = '' }) {
    const { r, convocado } = await this.#reuniao(u, id)
    if (!convocado) throw semPermissao()
    if (r.estado !== 'marcada') throw invalido('Esta reunião já não está marcada.')
    if (!['presente', 'ausente', 'representado'].includes(resposta)) throw invalido('Resposta inválida.', 'resposta')
    if (resposta !== 'presente' && !observacao.trim()) throw invalido(resposta === 'representado' ? 'Diga quem o representa.' : 'Diga o motivo.', 'observacao')
    await this.bd.reuniaoConvocado.update({ where: { reuniaoId_utilizadorId: { reuniaoId: r.id, utilizadorId: u.id } }, data: { resposta, observacao: observacao.trim().slice(0, 300), respondidoEm: this.agora() } })
    this.#avisar()
    return this.obter(u, r.id)
  }

  // documentos para apreciação: quem convocou e os convocados juntam-nos (até ao dia da reunião)
  async juntarDocumentos(u, id, ficheiros, assunto = '') {
    const { r } = await this.#reuniao(u, id)
    if (r.estado !== 'marcada') throw invalido('Esta reunião já não está marcada.')
    if (!ficheiros.length) throw invalido('Escolha os documentos.', 'documentos')
    for (const f of ficheiros) {
      const g = await this.ficheiros.guardar(f)
      await this.bd.reuniaoDocumento.create({ data: { reuniaoId: r.id, ficheiro: g.ficheiro, nomeOriginal: g.nomeOriginal, mime: g.mime, tamanho: g.tamanho, assunto: String(assunto).trim().slice(0, 200), enviadoPorId: u.id } })
    }
    await this.auditoria.registar(u, 'documentos_reuniao', r.titulo, { reuniaoId: r.id, documentos: ficheiros.length })
    this.#avisar()
    return this.obter(u, r.id)
  }

  async documento(u, docId) {
    const d = await this.bd.reuniaoDocumento.findUnique({ where: { id: Number(docId) } })
    if (!d) throw naoEncontrado('Documento não encontrado.')
    await this.#reuniao(u, d.reuniaoId)
    return { caminho: this.ficheiros.caminho(d.ficheiro), nome: d.nomeOriginal, mime: d.mime }
  }

  async retirarDocumento(u, docId) {
    const d = await this.bd.reuniaoDocumento.findUnique({ where: { id: Number(docId) } })
    if (!d) throw naoEncontrado('Documento não encontrado.')
    const { r, minha } = await this.#reuniao(u, d.reuniaoId)
    if (d.enviadoPorId !== u.id && !minha && !podeConvocar(u)) throw semPermissao()
    if (r.estado !== 'marcada') throw invalido('Esta reunião já não está marcada.')
    await this.bd.reuniaoDocumento.delete({ where: { id: d.id } })
    this.ficheiros.apagar(d.ficheiro)
    this.#avisar()
    return this.obter(u, r.id)
  }

  // depois da reunião: a acta e o que se decidiu sobre cada documento
  async concluir(u, id, { acta, apreciacoes = {} }) {
    const { r } = await this.#reuniao(u, id, { gerir: true })
    if (r.estado === 'cancelada') throw invalido('Esta reunião foi cancelada.')
    if (!acta.trim()) throw invalido('Escreva a acta (o que se tratou e decidiu).', 'acta')
    await this.bd.$transaction(async (tx) => {
      await tx.reuniao.update({ where: { id: r.id }, data: { estado: 'realizada', acta: acta.trim() } })
      for (const doc of r.documentos) if (apreciacoes[doc.id] !== undefined) await tx.reuniaoDocumento.update({ where: { id: doc.id }, data: { apreciacao: String(apreciacoes[doc.id]).trim().slice(0, 1000) } })
    })
    await this.auditoria.registar(u, 'acta_reuniao', r.titulo, { reuniaoId: r.id })
    this.#avisar()
    return this.obter(u, r.id)
  }

  async cancelar(u, id, { motivo }) {
    const { r } = await this.#reuniao(u, id, { gerir: true })
    if (r.estado !== 'marcada') throw invalido('Esta reunião já não está marcada.')
    if (!motivo.trim()) throw invalido('Diga o motivo do cancelamento.', 'motivo')
    await this.bd.reuniao.update({ where: { id: r.id }, data: { estado: 'cancelada', acta: `Cancelada: ${motivo.trim()}` } })
    await this.auditoria.registar(u, 'cancelar_reuniao', r.titulo, { reuniaoId: r.id, motivo: motivo.trim() })
    this.#avisar()
    return this.obter(u, r.id)
  }

  // o lembrete: a reunião (marcada) que começa na próxima hora, para quem foi convocado e não disse que faltava
  async proxima(u) {
    const agora = this.agora()
    const r = await this.bd.reuniao.findFirst({
      where: { estado: 'marcada', data: { gte: agora, lte: new Date(agora.getTime() + 3_600_000) }, OR: [{ convocadaPorId: u.id }, { convocados: { some: { utilizadorId: u.id, resposta: { not: 'ausente' } } } }] },
      orderBy: { data: 'asc' }, select: { id: true, titulo: true, data: true, local: true },
    })
    return r ?? null
  }

  // o contador do cabeçalho: as convocatórias por responder (reuniões que ainda vêm)
  async porResponder(u) {
    return this.bd.reuniaoConvocado.count({ where: { utilizadorId: u.id, resposta: 'pendente', reuniao: { estado: 'marcada', data: { gte: this.agora() } } } })
  }
}
