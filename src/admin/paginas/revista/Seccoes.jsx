import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS } from './comum'

/*
  As secções da revista: o nome nas cinco línguas, a cor (etiqueta, filete e cabeçalho das páginas), a ordem no
  sumário, os tipos de peça que aceita e se está activa. Criam-se, mudam-se e reordenam-se aqui.
*/
export default function Seccoes() {
  const gere = useSessao().pode('revista.gerir')
  const [l, setL] = useState(null)
  const [tipos, setTipos] = useState({})
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [editar, setEditar] = useState(null)
  useEffect(() => {
    api('/revista/seccoes').then(setL).catch((e) => setErro(e.message))
    api('/revista/configuracao').then((c) => setTipos(c.tipos)).catch(() => {})
  }, [])
  if (erro) return <Erro texto={erro} />
  if (!l) return <Carregando />
  const falhou = (e) => setAviso({ tipo: 'erro', texto: e.message })
  const mover = (i, d) => {
    const n = [...l]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    api('/revista/seccoes/ordem', { metodo: 'PUT', corpo: { ids: n.map((s) => s.id) } }).then(setL).catch(falhou)
  }
  return (
    <>
      <CabecalhoPagina titulo={tx('Secções da revista')} subtitulo={tx('o nome em cada língua, a cor e a ordem no sumário')}>
        {gere && <button type="button" className="btn btn-theme" onClick={() => setEditar({ nome: {}, cor: '#a5121b', tipos: [], ativa: true })}><i className="fa fa-plus me-1" />{tx('Nova secção')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <Painel titulo={tx('Secções ({0})', { 0: l.length })} corpo={false}>
        <ul className="list-group list-group-flush">
          {l.map((s, i) => (
            <li key={s.id} className={`list-group-item d-flex align-items-center gap-3 ${s.ativa ? '' : 'opacity-50'}`}>
              <span style={{ width: 8, alignSelf: 'stretch', background: s.cor, borderRadius: 2 }} />
              <span className="flex-grow-1">
                <span className="badge me-2" style={{ background: s.cor }}>{s.nome.pt}</span>{!s.ativa && <span className="badge bg-secondary">{tx('desactivada')}</span>}
                <div className="small text-muted">{Object.entries(LINGUAS).filter(([k]) => k !== 'pt' && s.nome[k]).map(([k]) => `${k.toUpperCase()}: ${s.nome[k]}`).join(' · ')}</div>
                <div className="small text-muted">{s.tipos.length ? s.tipos.map((t) => tipos[t] ?? t).join(', ') : tx('aceita todos os tipos')} · {tx('{0} texto(s)', { 0: s.textos })}</div>
              </span>
              {gere && (
                <span className="d-flex gap-1">
                  <button type="button" className="btn btn-xs btn-white" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={tx('Subir')}><i className="fa fa-arrow-up" /></button>
                  <button type="button" className="btn btn-xs btn-white" disabled={i === l.length - 1} onClick={() => mover(i, 1)} aria-label={tx('Descer')}><i className="fa fa-arrow-down" /></button>
                  <button type="button" className="btn btn-xs btn-white" onClick={() => setEditar(s)}><i className="fa fa-pen me-1" />{tx('Editar')}</button>
                  {!s.textos && <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => api(`/revista/seccoes/${s.id}`, { metodo: 'DELETE' }).then(setL).catch(falhou)} aria-label={tx('Apagar')}><i className="fa fa-trash-alt" /></button>}
                </span>
              )}
            </li>
          ))}
        </ul>
      </Painel>
      <TiposDeTexto tipos={tipos} gere={gere} mudou={setTipos} avisar={setAviso} />
      {editar && <EditarSeccao s={editar} tipos={tipos} fechar={() => setEditar(null)} feito={(n) => { setL(n); setEditar(null); setAviso({ texto: tx('Secção guardada.') }) }} />}
    </>
  )
}

function EditarSeccao({ s, tipos, fechar, feito }) {
  const [f, setF] = useState({ nome: { ...s.nome }, cor: s.cor, tipos: [...(s.tipos ?? [])], ativa: s.ativa })
  const [erro, setErro] = useState('')
  const gravar = () => api(s.id ? `/revista/seccoes/${s.id}` : '/revista/seccoes', { metodo: s.id ? 'PUT' : 'POST', corpo: f }).then(feito).catch((e) => setErro(e.message))
  return (
    <Janela titulo={s.id ? tx('Editar a secção') : tx('Nova secção')} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" onClick={gravar}>{tx('Guardar')}</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      <div className="row g-2">
        {Object.entries(LINGUAS).map(([k, n]) => (
          <div key={k} className="col-md-6"><label className="form-label small fw-bold" htmlFor={`sc-${k}`}>{tx('Nome')} — {n}</label><input id={`sc-${k}`} className="form-control" value={f.nome[k] ?? ''} onChange={(e) => setF({ ...f, nome: { ...f.nome, [k]: e.target.value } })} /></div>
        ))}
        <div className="col-md-6"><label className="form-label small fw-bold" htmlFor="sc-cor">{tx('Cor')}</label><div className="d-flex gap-2 align-items-center"><input id="sc-cor" type="color" className="form-control form-control-color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} /><span className="badge" style={{ background: f.cor }}>{f.nome.pt || tx('Exemplo')}</span></div></div>
        <div className="col-md-6 d-flex align-items-end"><label className="form-check"><input type="checkbox" className="form-check-input" checked={f.ativa} onChange={(e) => setF({ ...f, ativa: e.target.checked })} /> <span className="form-check-label">{tx('Activa')}</span></label></div>
        <div className="col-12"><label className="form-label small fw-bold">{tx('Tipos de peça que aceita (nenhum = todos)')}</label>
          <div className="d-flex flex-wrap gap-2">{Object.entries(tipos).map(([k, n]) => (
            <label key={k} className="form-check form-check-inline"><input type="checkbox" className="form-check-input" checked={f.tipos.includes(k)} onChange={(e) => setF({ ...f, tipos: e.target.checked ? [...f.tipos, k] : f.tipos.filter((x) => x !== k) })} /> <span className="form-check-label small">{n}</span></label>
          ))}</div>
        </div>
      </div>
    </Janela>
  )
}

/*
  Os tipos de texto que a revista recebe (no formulário do site e nas secções): mudar o nome, acrescentar um tipo
  novo, tirar um que ainda não tem textos nem está numa secção.
*/
function TiposDeTexto({ tipos, gere, mudou, avisar }) {
  const [l, setL] = useState(null)
  const [novo, setNovo] = useState('')
  const [aGuardar, setAGuardar] = useState(false)
  const lista = l ?? Object.entries(tipos).map(([chave, nome]) => ({ chave, nome }))
  const guardar = (nova) => {
    setAGuardar(true)
    api('/revista/tipos', { metodo: 'PUT', corpo: { tipos: nova } })
      .then((t) => { mudou(t); setL(null); setNovo(''); avisar({ texto: tx('Tipos de texto guardados.') }) })
      .catch((e) => avisar({ tipo: 'erro', texto: e.message })).finally(() => setAGuardar(false))
  }
  return (
    <Painel titulo={tx('Tipos de texto ({0})', { 0: lista.length })}>
      <p className="small text-muted">{tx('Os tipos que as instituições escolhem ao enviar um texto e que cada secção aceita. Um tipo com textos não se apaga: muda-se o nome.')}</p>
      <div className="row g-2">
        {lista.map((x, i) => (
          <div key={x.chave} className="col-md-4 col-sm-6">
            <div className="input-group input-group-sm">
              <input className="form-control" value={x.nome} disabled={!gere} onChange={(e) => setL(lista.map((y, k) => (k === i ? { ...y, nome: e.target.value } : y)))} aria-label={tx('Nome do tipo')} />
              {gere && <button type="button" className="btn btn-white text-danger" onClick={() => setL(lista.filter((_, k) => k !== i))} aria-label={tx('Tirar {n}', { n: x.nome })}><i className="fa fa-times" /></button>}
            </div>
          </div>
        ))}
      </div>
      {gere && (
        <div className="d-flex flex-wrap gap-2 mt-3">
          <div className="input-group input-group-sm" style={{ maxWidth: 360 }}>
            <input className="form-control" value={novo} onChange={(e) => setNovo(e.target.value)} placeholder={tx('Novo tipo (ex.: Crónica)')} aria-label={tx('Novo tipo')} />
            <button type="button" className="btn btn-white" disabled={novo.trim().length < 2} onClick={() => { setL([...lista, { nome: novo.trim() }]); setNovo('') }}><i className="fa fa-plus me-1" />{tx('Acrescentar')}</button>
          </div>
          <button type="button" className="btn btn-sm btn-theme ms-auto" disabled={!l || aGuardar} onClick={() => guardar(lista)}><i className="fa fa-save me-1" />{aGuardar ? tx('A guardar…') : tx('Guardar os tipos')}</button>
        </div>
      )}
    </Painel>
  )
}
