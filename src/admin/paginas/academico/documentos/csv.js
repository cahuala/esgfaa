/*
  A exportação para o Excel dos documentos do painel: o gerador está em src/utils/excelDocumento.js (serve também o
  portal); aqui junta-se quem assina na Escola (vem do Sistema de Pessoal, pela API do painel).
*/
import { api } from '../../../api'
import { descarregarExcel as gerarExcel } from '../../../../utils/excelDocumento'

export { cabecalho, completarAssinante, decimal, docenteDaCadeira, emblemaExcel, linhasAprovado } from '../../../../utils/excelDocumento'

// quem ocupa hoje os cargos que assinam (o Comandante, o Director de Ensino, o Chefe da RAE), uma vez por sessão
let pedidoQuem = null
export const assinantesDaEscola = () => (pedidoQuem ??= api('/academico/documentos-academicos').catch(() => { pedidoQuem = null; return {} }))
export const comandanteDaEscola = () => assinantesDaEscola().then((q) => q?.comandante ?? null)

/*
  opcoes.assinaturas: as mesmas do documento no ecrã (textos com o cargo ou { cargo, nome, posto }).
  opcoes.aprovado: true (o Comandante de hoje) ou { cargo, nome, posto } — os documentos que ele aprova.
*/
export const descarregarExcel = (nome, linhas, opcoes = {}) => gerarExcel(nome, linhas, { quem: assinantesDaEscola, ...opcoes })

// o nome antigo (as páginas chamam-no assim): agora sai um Excel verdadeiro, não um CSV
export function descarregarCsv(nome, linhas, opcoes) {
  descarregarExcel(nome, linhas, opcoes).catch((e) => window.alert(`Não foi possível criar o Excel: ${e.message}`))
}

export const dataPt = (v) => (v ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00` : v).toLocaleDateString('pt-PT') : '')
export const valor = (v) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('pt-PT', { maximumFractionDigits: 2 }))
