import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_URL } from '../../../conteudo/api'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS } from './comum'
import Emblema from '../../../assets/emblema-faa.png'

/*
  As páginas públicas da revista (sem entrar): as instituições militares e civis enviam o texto e recebem um código;
  com o código e o e-mail acompanham o estado e, se os directores pedirem correcções, vêem os comentários e enviam
  a versão corrigida. Os textos ficam só no Sistema da Revista.
*/
async function pedir(caminho, opcoes = {}) {
  const r = await fetch(`${API_URL}/api/revista${caminho}`, opcoes)
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.erro || tx('Erro {0}', { 0: r.status }))
  return j
}

function Moldura({ info, titulo, children }) {
  return (
    <div style={{ minHeight: '100vh', background: '#f5f1ea' }}>
      <header style={{ background: '#121212', color: '#fff' }}>
        <div className="container py-3 d-flex align-items-center gap-3" style={{ maxWidth: 920 }}>
          <img src={Emblema} alt="" style={{ height: 44 }} />
          <div className="flex-grow-1"><div style={{ font: '800 22px/1.1 Georgia, serif' }}>{info?.nome ?? tx('Revista')}</div><div className="small" style={{ color: '#d9a400', letterSpacing: '.12em', textTransform: 'uppercase' }}>{info?.subtitulo}</div></div>
          <nav className="d-flex gap-2"><Link to="/enviar" className="btn btn-sm btn-outline-light">{tx('Enviar um texto')}</Link><Link to="/estado" className="btn btn-sm btn-outline-light">{tx('Acompanhar um envio')}</Link></nav>
        </div>
        <div style={{ height: 4, display: 'flex' }}><i style={{ flex: 1, background: '#a5121b' }} /><i style={{ flex: 1, background: '#121212' }} /><i style={{ flex: 1, background: '#d9a400' }} /></div>
      </header>
      <main className="container py-4" style={{ maxWidth: 920 }}>
        <h1 className="h3 mb-3" style={{ fontFamily: 'Georgia, serif', fontWeight: 800 }}>{titulo}</h1>
        {children}
      </main>
    </div>
  )
}

function useInfo() {
  const [info, setInfo] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { pedir('/info').then(setInfo).catch((e) => setErro(e.message)) }, [])
  return [info, erro]
}

export function EnviarTexto() {
  const [info, erroInfo] = useInfo()
  const [f, setF] = useState({ titulo: '', tipo: 'artigo', seccaoId: '', lingua: 'pt', resumo: '', palavras: '', contactoEmail: '', site: '' })
  const [autores, setAutores] = useState([{ nome: '', instituicao: '', email: '', orcid: '' }])
  const [ficheiro, setFicheiro] = useState(null)
  const [aceito, setAceito] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState(null)
  const [aEnviar, setAEnviar] = useState(false)
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  const autor = (i, k) => ({ value: autores[i][k], onChange: (e) => setAutores(autores.map((a, j) => (j === i ? { ...a, [k]: e.target.value } : a))) })
  async function enviar(ev) {
    ev.preventDefault()
    setErro(''); setAEnviar(true)
    const fd = new FormData()
    for (const [k, v] of Object.entries(f)) if (v !== '' || k === 'site') fd.append(k, v)
    fd.append('autores', JSON.stringify(autores))
    if (ficheiro) fd.append('ficheiro', ficheiro)
    try { setFeito(await pedir('/enviar', { method: 'POST', body: fd })) } catch (e) { setErro(e.message) } finally { setAEnviar(false) }
  }
  if (feito) {
    return (
      <Moldura info={info} titulo={tx('Texto recebido')}>
        <div className="card p-4 text-center">
          <i className="fa fa-check-circle fa-3x text-success mb-2" />
          <p className="mb-1">{tx('O código do seu envio é')}</p>
          <div style={{ font: '800 30px monospace', letterSpacing: 4, color: '#a5121b' }}>{feito.codigo}</div>
          <p className="mt-3 mb-0">{tx('Guarde-o: com ele e o seu e-mail acompanha o estado do texto. Enviámos-lhe também um e-mail de confirmação.')}</p>
          <div className="mt-3"><Link to="/estado" className="btn btn-theme">{tx('Acompanhar o envio')}</Link></div>
        </div>
      </Moldura>
    )
  }
  const seccoes = (info?.seccoes ?? []).filter((s) => !s.tipos.length || s.tipos.includes(f.tipo))
  return (
    <Moldura info={info} titulo={tx('Enviar um texto à revista')}>
      {erroInfo && <div className="alert alert-danger">{erroInfo}</div>}
      {info?.normas && <div className="alert alert-light border small" style={{ whiteSpace: 'pre-line' }}><b>{tx('Normas')}:</b> {info.normas}</div>}
      <form className="card p-4" onSubmit={enviar}>
        {erro && <div className="alert alert-danger py-2">{erro}</div>}
        <div className="row g-3">
          <div className="col-12"><label className="form-label fw-bold" htmlFor="pe-tit">{tx('Título')}</label><input id="pe-tit" className="form-control" required minLength={5} maxLength={300} {...campo('titulo')} /></div>
          <div className="col-md-4"><label className="form-label fw-bold" htmlFor="pe-tipo">{tx('Tipo de texto')}</label><select id="pe-tipo" className="form-select" {...campo('tipo')}>{Object.entries(info?.tipos ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-md-5"><label className="form-label fw-bold" htmlFor="pe-sec">{tx('Secção')}</label><select id="pe-sec" className="form-select" {...campo('seccaoId')}><option value="">{tx('— a revista escolhe —')}</option>{seccoes.map((s) => <option key={s.id} value={s.id}>{s.nome.pt}</option>)}</select></div>
          <div className="col-md-3"><label className="form-label fw-bold" htmlFor="pe-lin">{tx('Língua')}</label><select id="pe-lin" className="form-select" {...campo('lingua')}>{(info?.linguas ?? ['pt']).map((l) => <option key={l} value={l}>{LINGUAS[l]}</option>)}</select></div>
          <div className="col-12"><label className="form-label fw-bold" htmlFor="pe-res">{tx('Resumo')}</label><textarea id="pe-res" rows={5} className="form-control" maxLength={4000} required={f.tipo === 'artigo'} {...campo('resumo')} /><div className="form-text">{tx('Nos artigos científicos, pelo menos 50 caracteres.')}</div></div>
          <div className="col-12"><label className="form-label fw-bold" htmlFor="pe-pal">{tx('Palavras-chave')}</label><input id="pe-pal" className="form-control" maxLength={300} placeholder={tx('separadas por ponto e vírgula')} {...campo('palavras')} /></div>
          <div className="col-12">
            <label className="form-label fw-bold">{tx('Autores')}</label>
            {autores.map((a, i) => (
              <div key={i} className="row g-2 mb-2 border rounded p-2 mx-0">
                <div className="col-md-6"><input className="form-control" placeholder={tx('Nome completo (com o posto, se for militar)')} required minLength={3} {...autor(i, 'nome')} /></div>
                <div className="col-md-6"><input className="form-control" placeholder={tx('Instituição')} {...autor(i, 'instituicao')} /></div>
                <div className="col-md-6"><input className="form-control" type="email" placeholder={tx('E-mail')} {...autor(i, 'email')} /></div>
                <div className="col-md-4"><input className="form-control" placeholder={tx('ORCID (opcional)')} {...autor(i, 'orcid')} /></div>
                <div className="col-md-2 d-grid">{autores.length > 1 && <button type="button" className="btn btn-white text-danger" onClick={() => setAutores(autores.filter((_, j) => j !== i))}>{tx('Tirar')}</button>}</div>
              </div>
            ))}
            <button type="button" className="btn btn-sm btn-white" onClick={() => setAutores([...autores, { nome: '', instituicao: '', email: '', orcid: '' }])}><i className="fa fa-plus me-1" />{tx('Outro autor')}</button>
          </div>
          <div className="col-md-6"><label className="form-label fw-bold" htmlFor="pe-email">{tx('O seu e-mail (para os avisos)')}</label><input id="pe-email" type="email" required className="form-control" {...campo('contactoEmail')} /></div>
          <div className="col-md-6"><label className="form-label fw-bold" htmlFor="pe-fich">{tx('O texto (Word ou PDF)')}</label><input id="pe-fich" type="file" required accept=".doc,.docx,.pdf" className="form-control" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} /></div>
          {/* armadilha para robôs: as pessoas não vêem este campo */}
          <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} {...campo('site')} />
          <div className="col-12"><label className="form-check"><input type="checkbox" className="form-check-input" checked={aceito} onChange={(e) => setAceito(e.target.checked)} /> <span className="form-check-label">{tx('Declaro que o texto é original, não está classificado e que os autores concordam com o envio.')}</span></label></div>
          <div className="col-12"><button type="submit" className="btn btn-theme btn-lg" disabled={!aceito || aEnviar}><i className={`fa ${aEnviar ? 'fa-spinner fa-spin' : 'fa-paper-plane'} me-1`} />{tx('Enviar')}</button></div>
        </div>
      </form>
    </Moldura>
  )
}

export function EstadoTexto() {
  const [info] = useInfo()
  const [f, setF] = useState({ codigo: '', email: '' })
  const [e, setE] = useState(null)
  const [erro, setErro] = useState('')
  const [ficheiro, setFicheiro] = useState(null)
  const [nota, setNota] = useState('')
  const ver = (ev) => { ev?.preventDefault(); setErro(''); pedir('/estado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }).then(setE).catch((x) => { setE(null); setErro(x.message) }) }
  async function corrigir() {
    const fd = new FormData()
    fd.append('codigo', f.codigo); fd.append('email', f.email); fd.append('nota', nota)
    if (ficheiro) fd.append('ficheiro', ficheiro)
    try { setE(await pedir('/corrigir', { method: 'POST', body: fd })); setFicheiro(null) } catch (x) { setErro(x.message) }
  }
  return (
    <Moldura info={info} titulo={tx('Acompanhar um envio')}>
      <form className="card p-4 mb-3" onSubmit={ver}>
        <div className="row g-2 align-items-end">
          <div className="col-md-4"><label className="form-label fw-bold" htmlFor="es-cod">{tx('Código do envio')}</label><input id="es-cod" className="form-control text-uppercase" placeholder="RV-2027-XXXXXX" required value={f.codigo} onChange={(x) => setF({ ...f, codigo: x.target.value })} /></div>
          <div className="col-md-5"><label className="form-label fw-bold" htmlFor="es-em">{tx('O e-mail usado no envio')}</label><input id="es-em" type="email" className="form-control" required value={f.email} onChange={(x) => setF({ ...f, email: x.target.value })} /></div>
          <div className="col-md-3 d-grid"><button type="submit" className="btn btn-theme">{tx('Ver o estado')}</button></div>
        </div>
      </form>
      {erro && <div className="alert alert-danger">{erro}</div>}
      {e && (
        <div className="card p-4">
          <div className="small text-muted">{e.codigo}</div>
          <h2 className="h5">{e.titulo}</h2>
          <p className="mb-2"><b>{tx('Estado')}:</b> <span className="badge bg-dark">{e.estadoNome}</span>{e.ronda > 1 && <span className="ms-2 small text-muted">{tx('versão {0}', { 0: e.ronda })}</span>}</p>
          {e.motivos.length > 0 && <div className="alert alert-warning small">{e.motivos.map((m, i) => <div key={i}><b>{tx('Direcção da revista')}:</b> {m}</div>)}</div>}
          {e.comentarios.length > 0 && <div className="border rounded p-3 small mb-3">{e.comentarios.map((c, i) => <p key={i} className="mb-2" style={{ whiteSpace: 'pre-line' }}><b>{c.de}:</b> {c.texto}</p>)}</div>}
          {e.podeCorrigir && (
            <div className="border-top pt-3">
              <h3 className="h6">{tx('Enviar a versão corrigida')}</h3>
              <input type="file" accept=".doc,.docx,.pdf" className="form-control mb-2" onChange={(x) => setFicheiro(x.target.files?.[0] ?? null)} />
              <textarea rows={3} className="form-control mb-2" placeholder={tx('O que mudou (opcional)')} value={nota} onChange={(x) => setNota(x.target.value)} />
              <button type="button" className="btn btn-theme" disabled={!ficheiro} onClick={corrigir}><i className="fa fa-upload me-1" />{tx('Enviar a versão corrigida')}</button>
            </div>
          )}
        </div>
      )}
    </Moldura>
  )
}
