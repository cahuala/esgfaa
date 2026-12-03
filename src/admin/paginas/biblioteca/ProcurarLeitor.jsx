import { useEffect, useState } from 'react'
import { api, urlDoFicheiro } from '../../api'
import { nomeTipo } from './comum'
import { t as tx } from '../../../i18n/linguas'

// a fotografia do leitor (da conta do portal ou do Sistema de Pessoal); sem ela, as iniciais
export function FotoLeitor({ l, tamanho = 40 }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let vivo = true
    let feito = null
    urlDoFicheiro(`/biblioteca/leitores/${l.id}/foto?externo=${l.externo ? 1 : 0}`).then((u) => { feito = u; if (vivo) setUrl(u); else URL.revokeObjectURL(u) }).catch(() => {})
    return () => { vivo = false; if (feito) URL.revokeObjectURL(feito) }
  }, [l.id, l.externo])
  const ini = String(l.nome ?? '').split(/\s+/).filter((p) => p && !p.endsWith('.')).map((p) => p[0]).filter(Boolean)
  return url
    ? <img src={url} alt="" style={{ width: tamanho, height: tamanho, borderRadius: '50%', objectFit: 'cover', flex: `0 0 ${tamanho}px` }} />
    : <span className="d-inline-grid bg-light border text-muted fw-bold" style={{ width: tamanho, height: tamanho, borderRadius: '50%', placeItems: 'center', flex: `0 0 ${tamanho}px`, fontSize: tamanho / 2.8 }}>{((ini[0] ?? '') + (ini.length > 1 ? ini[ini.length - 1] : '')).toUpperCase()}</span>
}

// procurar um leitor ao balcão: { id, externo, nome, numero, tipo, … } — estudantes e docentes (portal), o efectivo
// da Escola (do Sistema de Pessoal) e os leitores externos; numa janela, a lista fica por baixo do campo (não por cima)
export default function ProcurarLeitor({ id, leitor, escolher, falhou, semVisitantes = false, naJanela = false }) {
  const [q, setQ] = useState('')
  const [lista, setLista] = useState([])
  useEffect(() => {
    if (leitor || q.trim().length < 2) return undefined
    const t = setTimeout(() => api(`/biblioteca/leitores?q=${encodeURIComponent(q)}`).then(setLista).catch(falhou), 250)
    return () => clearTimeout(t)
  }, [q, leitor, falhou])
  if (leitor) {
    return (
      <div className="form-control d-flex align-items-center gap-2" style={{ height: 'auto' }}>
        <FotoLeitor l={leitor} tamanho={44} />
        <span className="flex-grow-1 text-truncate"><b>{leitor.nome}</b> <span className="d-block text-muted small">{leitor.numero} · {nomeTipo(leitor.tipo)}{leitor.instituicao ? ` · ${leitor.instituicao}` : ''}</span></span>
        <button type="button" className="btn-close btn-sm" onClick={() => { escolher(null); setQ('') }} aria-label={tx('Escolher outro leitor')} />
      </div>
    )
  }
  return (
    <div className="position-relative">
      <input id={id} className="form-control" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Nome, n.º, cartão (L-…), BI ou NIP — estudantes, docentes e todo o efectivo')} autoComplete="off" autoFocus={naJanela} />
      {q.trim().length >= 2 && lista.length === 0 && <div className="small text-muted mt-1">{tx('Ninguém com «{0}».', { 0: q.trim() })}</div>}
      {q.trim().length >= 2 && lista.length > 0 && (
        <div className={`list-group w-100 ${naJanela ? 'mt-2' : 'position-absolute shadow'}`} style={{ zIndex: 1060, maxHeight: naJanela ? 360 : 320, overflow: 'auto' }}>
          {lista.map((l) => {
            const bloqueado = !l.ativo || (semVisitantes && l.tipo === 'visitante')
            return (
              <button key={`${l.externo ? 'b' : 'p'}-${l.id}`} type="button" className="list-group-item list-group-item-action d-flex align-items-center gap-2" disabled={bloqueado} onClick={() => { escolher(l); setLista([]) }}>
                <FotoLeitor l={l} tamanho={36} />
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

