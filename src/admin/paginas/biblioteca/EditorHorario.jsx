import { t as tx } from '../../../i18n/linguas'

const DIAS = [[1, tx('Segunda')], [2, tx('Terça')], [3, tx('Quarta')], [4, tx('Quinta')], [5, tx('Sexta')], [6, tx('Sábado')], [0, tx('Domingo')]]

/*
  Editor do horário (da biblioteca ou de uma sala): cada dia com um ou mais períodos (abre–fecha); sem períodos o dia
  fica fechado. Os encerramentos (feriados, inventário) e uma nota. valor: { semana, encerramentos, nota }.
*/
export default function EditorHorario({ valor, mudar }) {
  const semana = valor.semana ?? {}
  const dia = (d) => semana[d] ?? []
  const pDia = (d, l) => mudar({ ...valor, semana: { ...semana, [d]: l } })
  const encerramentos = valor.encerramentos ?? []
  const pEnc = (l) => mudar({ ...valor, encerramentos: l })
  const copiarSegunda = () => mudar({ ...valor, semana: { ...semana, 2: dia(1), 3: dia(1), 4: dia(1), 5: dia(1) } })
  return (
    <div>
      <div className="table-responsive">
        <table className="table table-sm align-middle mb-2">
          <tbody>
            {DIAS.map(([d, nome]) => (
              <tr key={d}>
                <th style={{ width: 110 }}>{nome}</th>
                <td>
                  {dia(d).length === 0 && <span className="badge bg-light text-dark border me-2">{tx('Fechado')}</span>}
                  {dia(d).map((p, i) => (
                    <span key={i} className="d-inline-flex align-items-center gap-1 me-3 mb-1">
                      <input type="time" className="form-control form-control-sm" style={{ width: 110 }} value={p.abre} onChange={(e) => pDia(d, dia(d).map((x, k) => (k === i ? { ...x, abre: e.target.value } : x)))} aria-label={tx('{0}: abre', { 0: nome })} />
                      <span>–</span>
                      <input type="time" className="form-control form-control-sm" style={{ width: 110 }} value={p.fecha} onChange={(e) => pDia(d, dia(d).map((x, k) => (k === i ? { ...x, fecha: e.target.value } : x)))} aria-label={tx('{0}: fecha', { 0: nome })} />
                      <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => pDia(d, dia(d).filter((_, k) => k !== i))} aria-label={tx('Tirar o período')}><i className="fa fa-times" /></button>
                    </span>
                  ))}
                  {dia(d).length < 4 && <button type="button" className="btn btn-xs btn-white" onClick={() => pDia(d, [...dia(d), dia(d).length ? { abre: '14:00', fecha: '18:00' } : { abre: '08:00', fecha: '17:00' }])}><i className="fa fa-plus me-1" />{dia(d).length ? tx('período') : tx('Abrir neste dia')}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-xs btn-white mb-3" onClick={copiarSegunda}><i className="fa fa-copy me-1" />{tx('Copiar a segunda para os outros dias úteis')}</button>

      <h6 className="mt-2">{tx('Encerramentos (feriados, inventário, obras)')}</h6>
      {encerramentos.map((e, i) => (
        <div key={i} className="d-flex flex-wrap gap-2 mb-2 align-items-center">
          <input type="date" className="form-control form-control-sm" style={{ width: 150 }} value={e.de} onChange={(x) => pEnc(encerramentos.map((y, k) => (k === i ? { ...y, de: x.target.value } : y)))} aria-label={tx('De')} />
          <span>{tx('até')}</span>
          <input type="date" className="form-control form-control-sm" style={{ width: 150 }} value={e.ate ?? ''} onChange={(x) => pEnc(encerramentos.map((y, k) => (k === i ? { ...y, ate: x.target.value } : y)))} aria-label={tx('Até')} />
          <input className="form-control form-control-sm flex-grow-1" style={{ minWidth: 180 }} value={e.motivo ?? ''} onChange={(x) => pEnc(encerramentos.map((y, k) => (k === i ? { ...y, motivo: x.target.value } : y)))} placeholder={tx('Motivo (ex.: Dia da Independência)')} aria-label={tx('Motivo')} />
          <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => pEnc(encerramentos.filter((_, k) => k !== i))} aria-label={tx('Tirar')}><i className="fa fa-times" /></button>
        </div>
      ))}
      <button type="button" className="btn btn-xs btn-white mb-3" onClick={() => pEnc([...encerramentos, { de: '', ate: '', motivo: '' }])}><i className="fa fa-plus me-1" />{tx('Encerramento')}</button>

      <label className="form-label d-block" htmlFor="h-nota">{tx('Nota (aparece no portal)')}</label>
      <input id="h-nota" className="form-control" value={valor.nota ?? ''} onChange={(e) => mudar({ ...valor, nota: e.target.value })} maxLength={500} placeholder={tx('Ex.: Em época de exames abre ao sábado à tarde.')} />
    </div>
  )
}
