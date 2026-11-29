import { useEffect, useState } from 'react'
import { api } from '../../api'
import { nomeTipo } from './comum'
import { t as tx } from '../../../i18n/linguas'

// procurar um leitor ao balcão: { id, externo, nome, numero, tipo, … }
export default function ProcurarLeitor({ id, leitor, escolher, falhou, semVisitantes = false }) {
  const [q, setQ] = useState('')
  const [lista, setLista] = useState([])
  useEffect(() => {
    if (leitor || q.trim().length < 2) return undefined
    const t = setTimeout(() => api(`/biblioteca/leitores?q=${encodeURIComponent(q)}`).then(setLista).catch(falhou), 250)
    return () => clearTimeout(t)
  }, [q, leitor, falhou])
  if (leitor) {
    return (
      <div className="form-control d-flex align-items-center gap-2">
        <span className="flex-grow-1 text-truncate"><b>{leitor.nome}</b> <span className="text-muted small">{leitor.numero} · {nomeTipo(leitor.tipo)}</span></span>
        <button type="button" className="btn-close btn-sm" onClick={() => { escolher(null); setQ('') }} aria-label={tx('Escolher outro leitor')} />
      </div>
    )
  }
  return (
    <div className="position-relative">
      <input id={id} className="form-control" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Nome, n.º, cartão (L-…), BI ou NIP')} autoComplete="off" />
      {q.trim().length >= 2 && lista.length > 0 && (
        <div className="list-group position-absolute w-100 shadow" style={{ zIndex: 20, maxHeight: 320, overflow: 'auto' }}>
          {lista.map((l) => {
            const bloqueado = !l.ativo || (semVisitantes && l.tipo === 'visitante')
            return (
              <button key={`${l.externo ? 'b' : 'p'}-${l.id}`} type="button" className="list-group-item list-group-item-action d-flex align-items-center gap-2" disabled={bloqueado} onClick={() => { escolher(l); setLista([]) }}>
                <span className="flex-grow-1">{l.nome}<span className="d-block small text-muted">{l.numero} · {nomeTipo(l.tipo)}{l.instituicao ? ` · ${l.instituicao}` : ''}</span></span>
                {semVisitantes && l.tipo === 'visitante'
                  ? <span className="badge bg-light text-dark border">{tx('só na sala')}</span>
                  : <span className={`badge ${l.atrasados ? 'bg-danger' : l.emprestados >= l.maximo ? 'bg-warning text-dark' : 'bg-light text-dark border'}`}>{l.atrasados ? tx('{0} em atraso', { 0: l.atrasados }) : `${l.emprestados}/${l.maximo ?? 0}`}</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

