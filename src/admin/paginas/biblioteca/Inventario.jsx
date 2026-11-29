import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Janela, Painel } from '../../componentes/Ui'
import { descarregarCsv } from '../academico/documentos/csv'
import { t as tx, localAtual } from '../../../i18n/linguas'

/*
  Inventário da biblioteca: começa-se; lê-se (ou escreve-se) o código de cada exemplar que está na estante; os
  emprestados e os que estão nas salas contam como sabidos. No fim, a lista dos que faltam (por encontrar) — que
  se podem marcar como perdidos.
*/
export default function Inventario() {
  const gere = useSessao().pode('biblioteca.gerir')
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [codigo, setCodigo] = useState('')
  const [lidos, setLidos] = useState([])
  const [terminar, setTerminar] = useState(false)
  const campo = useRef(null)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  const carregar = useCallback(() => api('/biblioteca/inventario').then(setD).catch(falhou), [falhou])
  useEffect(() => { carregar() }, [carregar])

  async function verificar(e) {
    e.preventDefault()
    const c = codigo.trim()
    if (!c) return
    setCodigo('')
    try {
      const x = await api('/biblioteca/inventario/verificar', { metodo: 'POST', corpo: { codigo: c } })
      setLidos((l) => [{ ...x, ok: true }, ...l].slice(0, 30))
      carregar()
    } catch (falha) {
      setLidos((l) => [{ codigo: c.toUpperCase(), titulo: falha.message, ok: false }, ...l].slice(0, 30))
    }
    campo.current?.focus()
  }

  if (!d) return <Carregando />
  const a = d.aberto
  return (
    <>
      <CabecalhoPagina titulo={tx('Inventário')} subtitulo={tx('conferir os exemplares na estante')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Inventário') }]}>
        {gere && !a && <button type="button" className="btn btn-theme" onClick={() => api('/biblioteca/inventario', { metodo: 'POST', corpo: {} }).then(setD).catch(falhou)}><i className="fa fa-clipboard-check me-1" />{tx('Começar o inventário')}</button>}
        {gere && a && <button type="button" className="btn btn-white" onClick={() => setTerminar(true)}><i className="fa fa-flag-checkered me-1" />{tx('Terminar o inventário')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {!a ? (
        <Painel titulo={tx('Sem inventário a decorrer')}>
          <p>{tx('O acervo tem {0} exemplar(es). Ao começar, leia o código de cada exemplar que está na estante; no fim aparecem os que faltam.', { 0: d.total })}</p>
          {d.anteriores.length > 0 && <><h6>{tx('Inventários anteriores')}</h6><ul className="small mb-0">{d.anteriores.map((x) => <li key={x.id}>{new Date(x.inicio).toLocaleDateString(localAtual())}{x.fim && ` → ${new Date(x.fim).toLocaleDateString(localAtual())}`} · {x.por} {x.notas && `· ${x.notas}`}</li>)}</ul></>}
        </Painel>
      ) : (
        <div className="row">
          <div className="col-xl-5">
            <Painel titulo={<><i className="fa fa-barcode me-2" />{tx('Ler os códigos')}</>}>
              <form onSubmit={verificar} className="input-group mb-2">
                <input ref={campo} className="form-control font-monospace" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="BIB-000001" autoFocus aria-label={tx('Código do exemplar')} />
                <button type="submit" className="btn btn-theme">{tx('Visto')}</button>
              </form>
              <div className="small text-muted mb-2">{tx('Com o leitor de códigos: aponte à etiqueta; o código entra e fica visto.')}</div>
              <ul className="list-unstyled small mb-0">
                {lidos.map((x, i) => <li key={`${x.codigo}-${i}`} className={x.ok ? 'text-success' : 'text-danger'}><i className={`fa ${x.ok ? 'fa-check' : 'fa-times'} me-1`} /><span className="font-monospace">{x.codigo}</span> — {x.titulo}</li>)}
              </ul>
            </Painel>
          </div>
          <div className="col-xl-7">
            <div className="row g-2 mb-3">
              {[[tx('Vistos'), d.vistos, 'success'], [tx('Emprestados'), d.emprestados, 'info'], [tx('Nas salas'), d.emConsulta, 'secondary'], [tx('Por encontrar'), d.porVer.length, 'danger']].map(([t, v, c]) => (
                <div key={t} className="col-6 col-md-3"><div className={`border border-${c} rounded p-2 text-center`}><div className={`fs-4 fw-bold text-${c}`}>{v}</div><div className="small">{t}</div></div></div>
              ))}
            </div>
            <div className="progress mb-3" style={{ height: 10 }}><div className="progress-bar bg-success" style={{ width: `${d.total ? ((d.vistos + d.emprestados + d.emConsulta) / d.total) * 100 : 0}%` }} /></div>
            <Painel titulo={tx('Por encontrar ({0})', { 0: d.porVer.length })} corpo={false}
              acoes={d.porVer.length > 0 && <button type="button" className="btn btn-xs btn-white" onClick={() => descarregarCsv('inventario-por-encontrar', [['Código', 'Obra', 'Cota', 'Localização'], ...d.porVer.map((x) => [x.codigo, x.obra.titulo, x.obra.cota, x.localizacao])])}><i className="fa fa-file-excel me-1 text-success" />{tx('Excel')}</button>}>
              <div className="table-responsive" style={{ maxHeight: 420 }}>
                <table className="table table-sm mb-0">
                  <tbody>
                    {d.porVer.slice(0, 500).map((x) => <tr key={x.id}><td className="font-monospace small">{x.codigo}</td><td className="small" translate="no">{x.obra.titulo}</td><td className="small text-muted">{x.obra.cota}{x.localizacao && ` · ${x.localizacao}`}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </Painel>
          </div>
        </div>
      )}
      {terminar && (
        <Janela titulo={tx('Terminar o inventário')} onFechar={() => setTerminar(false)}
          rodape={<>
            <button type="button" className="btn btn-white" onClick={() => setTerminar(false)}>{tx('Cancelar')}</button>
            <button type="button" className="btn btn-white" onClick={() => api('/biblioteca/inventario/terminar', { metodo: 'POST', corpo: { marcarPerdidos: false } }).then((r) => { setTerminar(false); setD(r); setLidos([]) }).catch(falhou)}>{tx('Terminar sem mudar nada')}</button>
            <button type="button" className="btn btn-danger" onClick={() => api('/biblioteca/inventario/terminar', { metodo: 'POST', corpo: { marcarPerdidos: true } }).then((r) => { setTerminar(false); setD(r); setLidos([]) }).catch(falhou)}>{tx('Terminar e marcar {0} como perdidos', { 0: d.porVer?.length ?? 0 })}</button>
          </>}>
          <p className="mb-0">{tx('Faltam {0} exemplar(es) que não se viram na estante nem estão emprestados ou nas salas. Pode marcá-los como perdidos (deixam de se emprestar) ou terminar sem mudar nada.', { 0: d.porVer?.length ?? 0 })}</p>
        </Janela>
      )}
    </>
  )
}
