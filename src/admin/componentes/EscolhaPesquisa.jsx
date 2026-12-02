import { useEffect, useId, useRef, useState } from 'react'
import { t as tx } from '../../i18n/linguas'

/*
  Uma escolha onde se escreve: ao escrever, a lista mostra só o que corresponde (sem contar os acentos nem as
  maiúsculas, por qualquer palavra); escolhe-se com o rato ou com as setas e Enter. Escape fecha.
  opcoes: [{ valor, rotulo, detalhe? }]; valor: o escolhido (ou ''); aoMudar(valor, opcao).
*/
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export default function EscolhaPesquisa({ opcoes, valor, aoMudar, placeholder = tx('Escreva para procurar…'), id, desactivado = false, limpar = true, maximo = 80, rotulo }) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState('')
  const [foco, setFoco] = useState(0)
  const caixa = useRef(null)
  const lista = useRef(null)
  const idLista = useId()
  const escolhida = opcoes.find((o) => String(o.valor) === String(valor))
  const termos = sem(texto).split(/\s+/).filter(Boolean)
  const filtradas = opcoes.filter((o) => termos.every((x) => sem(`${o.rotulo} ${o.detalhe ?? ''}`).includes(x))).slice(0, maximo)
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => { if (caixa.current && !caixa.current.contains(e.target)) { setAberto(false); setTexto('') } }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])
  useEffect(() => { lista.current?.children[foco]?.scrollIntoView?.({ block: 'nearest' }) }, [foco])
  const escolher = (o) => { aoMudar(o ? o.valor : '', o ?? null); setAberto(false); setTexto('') }
  const tecla = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAberto(true); setFoco((f) => Math.min(filtradas.length - 1, f + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setFoco((f) => Math.max(0, f - 1)) }
    else if (e.key === 'Enter') { if (aberto && filtradas[foco]) { e.preventDefault(); escolher(filtradas[foco]) } }
    else if (e.key === 'Escape') { setAberto(false); setTexto('') }
  }
  return (
    <div ref={caixa} className="position-relative">
      <div className="input-group">
        <input
          id={id} type="text" className="form-control" disabled={desactivado} autoComplete="off" role="combobox" aria-expanded={aberto} aria-controls={idLista} aria-label={rotulo}
          value={aberto ? texto : escolhida ? escolhida.rotulo : ''} placeholder={escolhida ? escolhida.rotulo : placeholder}
          onFocus={() => { setAberto(true); setFoco(0) }} onClick={() => setAberto(true)}
          onChange={(e) => { setTexto(e.target.value); setAberto(true); setFoco(0) }} onKeyDown={tecla}
        />
        {limpar && escolhida && !desactivado && <button type="button" className="btn btn-white" onClick={() => escolher(null)} aria-label={tx('Limpar')} title={tx('Limpar')}><i className="fa fa-times" /></button>}
        <button type="button" className="btn btn-white" tabIndex={-1} disabled={desactivado} onClick={() => setAberto(!aberto)} aria-label={tx('Abrir a lista')}><i className={`fa fa-chevron-${aberto ? 'up' : 'down'}`} /></button>
      </div>
      {aberto && !desactivado && (
        <ul ref={lista} id={idLista} role="listbox" className="list-group position-absolute w-100 shadow" style={{ zIndex: 1060, maxHeight: 300, overflowY: 'auto', top: '100%' }}>
          {filtradas.length === 0 && <li className="list-group-item small text-muted">{tx('Nada encontrado.')}</li>}
          {filtradas.map((o, i) => (
            <li key={String(o.valor)} role="option" aria-selected={String(o.valor) === String(valor)} className={`list-group-item list-group-item-action py-1 ${i === foco ? 'active' : ''}`} style={{ cursor: 'pointer' }}
              onMouseDown={(e) => { e.preventDefault(); escolher(o) }} onMouseEnter={() => setFoco(i)}>
              <div>{o.rotulo}</div>
              {o.detalhe && <div className={`small ${i === foco ? '' : 'text-muted'}`}>{o.detalhe}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
