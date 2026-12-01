import { t as tx } from '../../i18n/linguas'

// o posto (os civis: «Civil»), o NIP (os civis: o n.º de agente) e o cargo de quem vem do Pessoal
export const ehCivil = (d) => (d?.dados?.origem === 'civil') || (!d?.dados?.posto && !d?.dados?.nip && Boolean(d?.dados?.numeroAgente))
export const postoOuCivil = (d) => d?.dados?.posto || (ehCivil(d) ? tx('Civil') : '')
export const numeroDe = (d) => d?.dados?.nip || d?.dados?.numeroAgente || d?.numero || ''
export const rotuloNumero = (d) => (ehCivil(d) ? tx('N.º agente') : tx('NIP'))
export const cargoDe = (d) => d?.dados?.cargo || d?.dados?.funcao || d?.dados?.departamento || ''
