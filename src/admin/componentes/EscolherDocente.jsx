import { useEffect, useRef, useState } from 'react'
import FotoConta from './FotoConta'
import { t as tx } from '../../i18n/linguas'
import { cargoDe, numeroDe, postoOuCivil, rotuloNumero } from './identificacao'

/*
  Os docentes vindos do Pessoal como nas listas do Pessoal: a fotografia, o posto (os civis: «Civil»), o nome, o NIP
  (os civis: o n.º de agente) e o cargo na Escola (ou a unidade / função de onde vem o colaborador).
*/
const textoDe = (d) => `${d.nome} ${numeroDe(d)} ${postoOuCivil(d)} ${cargoDe(d)}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const normal = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// uma linha: fotografia, posto e nome, NIP / n.º de agente e o cargo
export function LinhaDocente({ d, tamanho = 36, extra = null }) {
  const cargo = cargoDe(d)
  return (
    <span className="d-flex align-items-center gap-2 text-start" style={{ minWidth: 0 }}>
      <FotoConta id={d.id} nome={d.nome} temFoto={d.temFoto} tamanho={tamanho} />
      <span style={{ minWidth: 0 }}>
        <span className="d-block text-truncate"><span className="text-muted">{postoOuCivil(d)}</span> <b>{d.nome}</b>{extra}</span>
        <span className="d-block small text-muted text-truncate">
          {numeroDe(d) && <>{rotuloNumero(d)} {numeroDe(d)}</>}{cargo && <>{numeroDe(d) ? ' · ' : ''}{cargo}</>}
        </span>
      </span>
    </span>
  )
}

// a lista inteira (com a sua própria barra de deslocação) com a pesquisa: nome, NIP, n.º de agente, posto ou cargo
export function ListaDocentes({ docentes, excluir = new Set(), onEscolher, etiquetas, altura = '45vh', q, setQ, autoFocus = false }) {
  const termo = normal(q)
  const opcoes = docentes.filter((d) => !excluir.has(d.id) && (!termo || textoDe(d).includes(termo)))
  return (
    <>
      <div className="d-flex gap-2 align-items-center mb-2">
        <input className="form-control form-control-sm" placeholder={tx('Escreva o nome, o NIP, o n.º de agente, o posto ou o cargo')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} />
        <span className="small text-muted text-nowrap">{tx('{0} de {1}', { 0: opcoes.length, 1: docentes.length })}</span>
      </div>
      {opcoes.length === 0 ? <p className="text-muted small">{tx('Nenhum docente encontrado.')}</p> : (
        <div className="list-group border rounded" style={{ maxHeight: altura, overflowY: 'auto' }}>
          {opcoes.map((d) => (
            <button key={d.id} type="button" className="list-group-item list-group-item-action py-2" onClick={() => onEscolher(d)}>
              <LinhaDocente d={d} extra={etiquetas?.(d)} />
            </button>
          ))}
        </div>
      )}
    </>
  )
}

// o campo de escolher um docente (escreve-se para procurar; a lista abre por baixo, com as fotografias)
export default function EscolherDocente({ docentes, valor, onEscolher, excluir = new Set(), desactivado = false, etiquetas }) {
  const [aberto, setAberto] = useState(false)
  const [q, setQ] = useState('')
  const caixa = useRef(null)
  const escolhido = docentes.find((d) => String(d.id) === String(valor))
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => { if (caixa.current && !caixa.current.contains(e.target)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])
  if (!aberto) {
    return (
      <button type="button" className="form-control text-start d-flex align-items-center" style={{ minHeight: 48 }} disabled={desactivado} onClick={() => { setQ(''); setAberto(true) }}>
        {escolhido ? <LinhaDocente d={escolhido} tamanho={32} extra={etiquetas?.(escolhido)} /> : <span className="text-muted">{tx('Escolha o docente (escreva para procurar)…')}</span>}
      </button>
    )
  }
  return (
    <div ref={caixa} className="border rounded p-2 bg-body shadow-sm">
      <ListaDocentes docentes={docentes} excluir={excluir} q={q} setQ={setQ} autoFocus altura="300px" etiquetas={etiquetas}
        onEscolher={(d) => { onEscolher(d); setAberto(false) }} />
    </div>
  )
}
