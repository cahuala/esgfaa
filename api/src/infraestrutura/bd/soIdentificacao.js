import { CAMPOS_DO_PESSOAL } from '../pessoal/fichasPessoal.js'

/*
  Só o Sistema de Pessoal guarda os dados pessoais (decisão da Escola). As contas do portal recebidas antes desta
  decisão traziam também o telefone, o nascimento, a naturalidade, a habilitação, a função…: no arranque de cada
  sistema (Gestão Escolar, Biblioteca, servidor online) cada um limpa as suas — saem só esses campos; a identificação
  e as ligações internas (posto, NIP, a referência do Pessoal…) ficam. Só mexe nas que ainda os têm.
*/
const PESSOAIS = new Set(CAMPOS_DO_PESSOAL)

export async function soIdentificacao(prisma) {
  let n = 0
  const contas = await prisma.contaPortal.findMany({ select: { id: true, dados: true } })
  for (const c of contas) {
    const d = c.dados && typeof c.dados === 'object' && !Array.isArray(c.dados) ? c.dados : {}
    if (!Object.keys(d).some((k) => PESSOAIS.has(k))) continue
    await prisma.contaPortal.update({ where: { id: c.id }, data: { dados: Object.fromEntries(Object.entries(d).filter(([k]) => !PESSOAIS.has(k))) } })
    n++
  }
  return n
}
