import { ErroValidacao } from '../comum/erros.js'

/*
  O horário da biblioteca (e, se uma sala tiver o seu, o da sala), configurado pelo bibliotecário:
    semana: { 0..6 (domingo..sábado): [{ abre: 'HH:MM', fecha: 'HH:MM' }, …] } — um ou mais períodos por dia
            (ex.: 08:00–12:00 e 14:00–18:00); sem períodos, o dia está fechado;
    encerramentos: [{ de: 'AAAA-MM-DD', ate: 'AAAA-MM-DD', motivo }] — feriados, inventário, obras;
    nota: texto livre (ex.: «Em época de exames abre ao sábado à tarde»).
  O «aberta agora» conta na hora de Luanda.
*/
export const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']
export const HORARIO_PADRAO = {
  semana: { 0: [], 1: [{ abre: '08:00', fecha: '18:00' }], 2: [{ abre: '08:00', fecha: '18:00' }], 3: [{ abre: '08:00', fecha: '18:00' }], 4: [{ abre: '08:00', fecha: '18:00' }], 5: [{ abre: '08:00', fecha: '18:00' }], 6: [{ abre: '08:00', fecha: '13:00' }] },
  encerramentos: [],
  nota: '',
}
const FUSO = 'Africa/Luanda'
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const DATA = /^\d{4}-\d{2}-\d{2}$/
const erro = (mensagem) => new ErroValidacao(mensagem, { campo: 'horario' })
const minutos = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3))

export function validarHorario(d) {
  if (!d || typeof d !== 'object') throw erro('Horário inválido.')
  const semana = {}
  for (let dia = 0; dia < 7; dia++) {
    const periodos = Array.isArray(d.semana?.[dia]) ? d.semana[dia] : []
    if (periodos.length > 4) throw erro(`${DIAS[dia]}: no máximo 4 períodos.`)
    const limpos = periodos.map((p) => ({ abre: String(p?.abre ?? '').trim(), fecha: String(p?.fecha ?? '').trim() }))
    for (const p of limpos) {
      if (!HORA.test(p.abre) || !HORA.test(p.fecha)) throw erro(`${DIAS[dia]}: as horas escrevem-se HH:MM (ex.: 08:00).`)
      if (minutos(p.fecha) <= minutos(p.abre)) throw erro(`${DIAS[dia]}: a hora de fecho tem de ser depois da de abertura (${p.abre}–${p.fecha}).`)
    }
    limpos.sort((a, b) => a.abre.localeCompare(b.abre))
    for (let i = 1; i < limpos.length; i++) if (minutos(limpos[i].abre) < minutos(limpos[i - 1].fecha)) throw erro(`${DIAS[dia]}: os períodos sobrepõem-se.`)
    semana[dia] = limpos
  }
  const encerramentos = (Array.isArray(d.encerramentos) ? d.encerramentos : []).slice(0, 60).map((e) => {
    const de = String(e?.de ?? '').trim()
    const ate = String(e?.ate || de).trim()
    if (!DATA.test(de) || !DATA.test(ate) || ate < de) throw erro('Encerramentos: as datas de início e de fim (a de fim igual ou depois).')
    return { de, ate, motivo: String(e?.motivo ?? '').trim().slice(0, 120) }
  }).sort((a, b) => a.de.localeCompare(b.de))
  return { semana, encerramentos, nota: String(d.nota ?? '').trim().slice(0, 500) }
}

// a data, o dia da semana e os minutos de agora, em Luanda
function emLuanda(agora) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(agora)).map((x) => [x.type, x.value]))
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday)
  return { data: `${p.year}-${p.month}-${p.day}`, dia, min: Number(p.hour) * 60 + Number(p.minute) }
}
const maisDias = (data, n) => { const d = new Date(`${data}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const encerradoEm = (h, data) => h.encerramentos.find((e) => e.de <= data && data <= e.ate) ?? null

/*
  O estado agora: { aberto, fechaAs, proxima: { data, dia, abre }, encerramento: { motivo, ate } } — a próxima abertura
  procura-se nos 14 dias seguintes (salta os encerramentos).
*/
export function estadoHorario(horario, agora = new Date()) {
  const h = horario ?? HORARIO_PADRAO
  const { data, dia, min } = emLuanda(agora)
  const enc = encerradoEm(h, data)
  const hoje = enc ? [] : (h.semana?.[dia] ?? [])
  const agoraP = hoje.find((p) => minutos(p.abre) <= min && min < minutos(p.fecha))
  if (agoraP) return { aberto: true, fechaAs: agoraP.fecha, proxima: null, encerramento: null }
  let proxima = null
  for (let k = 0; k < 15 && !proxima; k++) {
    const d = maisDias(data, k)
    const ds = (dia + k) % 7
    if (encerradoEm(h, d)) continue
    const p = (h.semana?.[ds] ?? []).find((x) => k > 0 || minutos(x.abre) > min)
    if (p) proxima = { data: d, dia: DIAS[ds], abre: p.abre, hoje: k === 0, amanha: k === 1 }
  }
  return { aberto: false, fechaAs: null, proxima, encerramento: enc ? { motivo: enc.motivo, ate: enc.ate } : null }
}
