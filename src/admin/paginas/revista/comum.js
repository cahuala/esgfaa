import DOMPurify from 'dompurify'
import { t as tx } from '../../../i18n/linguas'

// os estados de um texto na revista (o mesmo do servidor) e a cor de cada um
export const ESTADOS = {
  recebida: [tx('Recebido'), 'bg-secondary'],
  em_avaliacao: [tx('Em avaliação'), 'bg-info text-dark'],
  em_decisao: [tx('À espera dos directores'), 'bg-warning text-dark'],
  correcoes: [tx('Correcções pedidas'), 'bg-orange'],
  aceite: [tx('Aceite'), 'bg-success'],
  recusada: [tx('Recusado'), 'bg-danger'],
  retirada: [tx('Retirado'), 'bg-dark'],
}
export const LINGUAS = { pt: 'Português', ru: 'Русский', en: 'English', es: 'Español', fr: 'Français' }
export const DECISOES = { aprovar: [tx('Aprovou'), 'text-success', 'fa-check-circle'], correcoes: [tx('Pediu correcções'), 'text-warning', 'fa-edit'], recusar: [tx('Recusou'), 'text-danger', 'fa-times-circle'] }
export const PARECERES = { aceitar: tx('Aceitar'), correcoes: tx('Aceitar com correcções'), recusar: tx('Recusar') }
// a equipa editorial (vê os textos com os autores); o avaliador só vê o que lhe pedem
export const daEquipa = (pode) => ['revista.gerir', 'revista.editar', 'revista.decidir', 'revista.traduzir', 'revista.paginar'].some((p) => pode(p))
export const nomeSeccao = (s) => s?.nome?.pt ?? ''
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
// «2027-06» → «Junho 2027»
export const mesAno = (d) => { const [a, m] = String(d ?? '').split('-'); return a && m ? `${tx(MESES[Number(m) - 1])} ${a}` : '' }
// o resumo pode vir formatado (do editor do formulário do site): já limpo no servidor; volta a filtrar-se aqui
export const resumoHtml = (r) => (/<[a-z][\s\S]*>/i.test(String(r ?? '')) ? { __html: DOMPurify.sanitize(String(r), { ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'li', 'blockquote'], ALLOWED_ATTR: ['style'] }) } : null)
