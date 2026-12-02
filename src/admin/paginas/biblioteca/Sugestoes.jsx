import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Janela, Painel } from '../../componentes/Ui'
import { nomeTipo } from './comum'
import { t as tx, localAtual } from '../../../i18n/linguas'

const COR = { pendente: 'bg-warning text-dark', aceite: 'bg-info', adquirida: 'bg-success', recusada: 'bg-secondary' }

// sugestões de aquisição feitas pelos leitores no portal: a biblioteca aceita, regista a aquisição ou recusa (o leitor é avisado)
export default function Sugestoes() {
  const gere = useSessao().pode('biblioteca.gerir')
  const [estado, setEstado] = useState('pendente')
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [responder, setResponder] = useState(null)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  const carregar = useCallback(() => api(`/biblioteca/sugestoes?estado=${estado}`).then(setD).catch(falhou), [estado, falhou])
  useEffect(() => { carregar() }, [carregar])
  return (
    <>
      <CabecalhoPagina titulo={tx('Sugestões de aquisição')} subtitulo={tx('o que os estudantes e docentes pedem à biblioteca')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Sugestões') }]} />
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <ul className="nav nav-tabs">
        {[['pendente', tx('Por analisar')], ['aceite', tx('A adquirir')], ['adquirida', tx('Adquiridas')], ['recusada', tx('Recusadas')], ['', tx('Todas')]].map(([k, v]) => (
          <li key={k} className="nav-item"><button type="button" className={`nav-link ${estado === k ? 'active' : ''}`} onClick={() => setEstado(k)}>{v}</button></li>
        ))}
      </ul>
      <Painel titulo={d ? tx('Sugestões ({0})', { 0: d.sugestoes.length }) : tx('Sugestões')} corpo={false}>
        {!d ? <Carregando /> : (
          <div className="table-responsive">
            <table className="table align-middle mb-0">
              <thead><tr><th>{tx('Obra sugerida')}</th><th>{tx('Quem')}</th><th>{tx('Quando')}</th><th>{tx('Estado')}</th><th /></tr></thead>
              <tbody>
                {d.sugestoes.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">{tx('Nenhuma sugestão.')}</td></tr>}
                {d.sugestoes.map((s) => (
                  <tr key={s.id}>
                    <td><b translate="no">{s.titulo}</b><div className="small text-muted">{s.autores}{s.isbn && ` · ISBN ${s.isbn}`}</div>{s.motivo && <div className="small fst-italic">«{s.motivo}»</div>}</td>
                    <td>{s.nome}{s.tipoLeitor && <div className="small text-muted">{nomeTipo(s.tipoLeitor)}</div>}</td>
                    <td className="small">{new Date(s.criadaEm).toLocaleDateString(localAtual())}</td>
                    <td><span className={`badge ${COR[s.estado]}`}>{d.estados[s.estado]}</span>{s.resposta && <div className="small text-muted">{s.resposta}</div>}</td>
                    <td className="text-end">{gere && <button type="button" className="btn btn-xs btn-theme" onClick={() => setResponder({ ...s, novo: s.estado === 'pendente' ? 'aceite' : s.estado === 'aceite' ? 'adquirida' : s.estado })}>{tx('Responder')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Painel>
      {responder && (
        <Janela titulo={tx('Responder à sugestão')} onFechar={() => setResponder(null)}
          rodape={<><button type="button" className="btn btn-white" onClick={() => setResponder(null)}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" onClick={() => api(`/biblioteca/sugestoes/${responder.id}`, { metodo: 'PUT', corpo: { estado: responder.novo, resposta: responder.resposta ?? '' } }).then(() => { setResponder(null); setAviso({ texto: tx('Resposta guardada; o leitor foi avisado.') }); carregar() }).catch(falhou)}>{tx('Guardar e avisar o leitor')}</button></>}>
          <p className="fw-bold mb-2" translate="no">{responder.titulo}</p>
          <label className="form-label" htmlFor="sg-estado">{tx('Estado')}</label>
          <select id="sg-estado" className="form-select mb-2" value={responder.novo} onChange={(e) => setResponder({ ...responder, novo: e.target.value })}>{Object.entries(d.estados).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <label className="form-label" htmlFor="sg-resp">{tx('Resposta ao leitor (opcional)')}</label>
          <textarea id="sg-resp" className="form-control" rows={3} value={responder.resposta ?? ''} onChange={(e) => setResponder({ ...responder, resposta: e.target.value })} maxLength={1000} placeholder={tx('Ex.: Vamos comprar dois exemplares; avisamos quando chegarem.')} />
        </Janela>
      )}
    </>
  )
}
