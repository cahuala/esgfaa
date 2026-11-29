import { t as tx } from '../i18n/linguas'

// «aberta agora · fecha às 17:00» ou «fechada · abre segunda às 08:00»
export function textoEstado(e) {
  if (!e) return ''
  if (e.aberto) return tx('Aberta agora · fecha às {0}', { 0: e.fechaAs })
  const enc = e.encerramento ? ` (${e.encerramento.motivo || tx('encerrada')})` : ''
  if (!e.proxima) return tx('Fechada') + enc
  const quando = e.proxima.hoje ? tx('hoje') : e.proxima.amanha ? tx('amanhã') : e.proxima.dia.toLowerCase()
  return `${tx('Fechada')}${enc} · ${tx('abre {0} às {1}', { 0: quando, 1: e.proxima.abre })}`
}

export const DIAS_SEMANA = [[1, tx('Segunda')], [2, tx('Terça')], [3, tx('Quarta')], [4, tx('Quinta')], [5, tx('Sexta')], [6, tx('Sábado')], [0, tx('Domingo')]]
// «08:00–12:00, 14:00–18:00» ou «Fechado»
export const periodos = (l) => (l?.length ? l.map((p) => `${p.abre}–${p.fecha}`).join(', ') : tx('Fechado'))
