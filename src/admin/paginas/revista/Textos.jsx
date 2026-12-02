import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { ESTADOS, LINGUAS, nomeSeccao } from './comum'

const data = (v) => (v ? new Date(v).toLocaleDateString('pt-PT') : '')

// os textos recebidos pela revista, por fase do circuito; a secretaria regista os que chegam por e-mail
export default function Textos() {
  const { pode } = useSessao()
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const estado = params.get('estado') ?? ''
  const [q, setQ] = useState('')
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [registar, setRegistar] = useState(false)
  const [aviso, setAviso] = useState(null)
  const carregar = useCallback(() => api(`/revista/textos?estado=${encodeURIComponent(estado)}&q=${encodeURIComponent(q)}`).then(setD).catch((e) => setErro(e.message)), [estado, q])
  useEffect(() => { const t = setTimeout(carregar, 200); return () => clearTimeout(t) }, [carregar])
  if (erro) return <Erro texto={erro} />
  const total = d ? Object.values(d.contagem).reduce((a, b) => a + b, 0) : 0
  return (
    <>
      <CabecalhoPagina titulo={tx('Textos')} subtitulo={tx('os textos enviados à revista e o seu percurso')}>
        {pode('revista.editar') && <button type="button" className="btn btn-theme" onClick={() => setRegistar(true)}><i className="fa fa-envelope-open-text me-1" />{tx('Registar texto recebido por e-mail')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <ul className="nav nav-pills mb-3 flex-wrap gap-1">
        <li className="nav-item"><button type="button" className={`nav-link ${!estado ? 'active' : ''}`} onClick={() => setParams({})}>{tx('Todos')} <span className="badge bg-light text-dark ms-1">{total}</span></button></li>
        {Object.entries(ESTADOS).map(([k, [n]]) => (
          <li key={k} className="nav-item"><button type="button" className={`nav-link ${estado === k ? 'active' : ''}`} onClick={() => setParams({ estado: k })}>{n} <span className="badge bg-light text-dark ms-1">{d?.contagem[k] ?? 0}</span></button></li>
        ))}
      </ul>
      <Painel titulo={tx('Lista')} corpo={false} acoes={<input className="form-control form-control-sm" style={{ width: 260 }} placeholder={tx('Procurar título, código ou instituição')} value={q} onChange={(e) => setQ(e.target.value)} />}>
        {!d ? <Carregando /> : d.textos.length === 0 ? <p className="text-muted p-3 mb-0">{tx('Nenhum texto.')}</p> : (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead><tr><th>{tx('Código')}</th><th>{tx('Título')}</th><th>{tx('Secção')}</th><th>{tx('Instituição')}</th><th>{tx('Recebido')}</th><th>{tx('Pareceres')}</th><th>{tx('Estado')}</th></tr></thead>
              <tbody>
                {d.textos.map((x) => (
                  <tr key={x.id} style={{ cursor: 'pointer' }} onClick={() => navegar(`/revista/textos/${x.id}`)}>
                    <td className="text-nowrap small fw-bold">{x.codigo}{x.origem === 'email' && <i className="fa fa-envelope text-muted ms-1" title={tx('Chegou por e-mail')} />}</td>
                    <td><Link to={`/revista/textos/${x.id}`} className="fw-bold">{x.titulo}</Link>{x.ronda > 1 && <span className="badge bg-light text-dark border ms-1">{tx('versão {0}', { 0: x.ronda })}</span>}</td>
                    <td>{x.seccao ? <span className="badge" style={{ background: x.seccao.cor }}>{nomeSeccao(x.seccao)}</span> : <span className="text-muted small">—</span>}</td>
                    <td className="small">{x.instituicao}</td>
                    <td className="small text-nowrap">{data(x.criadoEm)}</td>
                    <td className="small">{x.pareceres}</td>
                    <td><span className={`badge ${ESTADOS[x.estado]?.[1]}`}>{ESTADOS[x.estado]?.[0]}</span>{x.estado === 'em_decisao' && pode('revista.decidir') && !x.euDecidi && <div className="small text-warning fw-bold">{tx('falta a sua decisão')}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Painel>
      {registar && <RegistarTexto fechar={() => setRegistar(false)} feito={(r) => { setRegistar(false); setAviso({ texto: tx('Texto registado com o código {0}. O autor recebe o código por e-mail.', { 0: r.codigo }) }); navegar(`/revista/textos/${r.id}`) }} />}
    </>
  )
}

// a secretaria regista o texto que chegou por e-mail (ou entregue em mão), com o ficheiro e os autores
function RegistarTexto({ fechar, feito }) {
  const [info, setInfo] = useState(null)
  const [f, setF] = useState({ titulo: '', tipo: 'artigo', seccaoId: '', lingua: 'pt', resumo: '', palavras: '', contactoEmail: '', notas: '', origem: 'email' })
  const [autores, setAutores] = useState([{ nome: '', instituicao: '', email: '' }])
  const [ficheiro, setFicheiro] = useState(null)
  const [erro, setErro] = useState('')
  const [aGravar, setAGravar] = useState(false)
  useEffect(() => { Promise.all([api('/revista/seccoes'), api('/revista/configuracao')]).then(([s, c]) => setInfo({ seccoes: s, tipos: c.tipos, linguas: c.linguas })).catch((e) => setErro(e.message)) }, [])
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  async function gravar(ev) {
    ev.preventDefault()
    setAGravar(true); setErro('')
    const fd = new FormData()
    for (const [k, v] of Object.entries(f)) if (v !== '') fd.append(k, v)
    fd.append('autores', JSON.stringify(autores))
    if (ficheiro) fd.append('ficheiro', ficheiro)
    try { feito(await api('/revista/textos', { metodo: 'POST', formulario: fd })) } catch (e) { setErro(e.message); setAGravar(false) }
  }
  return (
    <Janela titulo={tx('Registar texto recebido por e-mail')} onFechar={fechar} larga
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="submit" form="rv-registar" className="btn btn-theme" disabled={aGravar}>{tx('Registar')}</button></>}>
      {!info ? <Carregando compacta /> : (
        <form id="rv-registar" onSubmit={gravar} className="row g-2">
          {erro && <div className="col-12"><div className="alert alert-danger py-2 mb-0">{erro}</div></div>}
          <div className="col-12"><label className="form-label fw-bold small" htmlFor="rv-titulo">{tx('Título')}</label><input id="rv-titulo" className="form-control" required minLength={5} {...campo('titulo')} /></div>
          <div className="col-md-4"><label className="form-label fw-bold small" htmlFor="rv-tipo">{tx('Tipo')}</label><select id="rv-tipo" className="form-select" {...campo('tipo')}>{Object.entries(info.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-md-5"><label className="form-label fw-bold small" htmlFor="rv-seccao">{tx('Secção')}</label><select id="rv-seccao" className="form-select" {...campo('seccaoId')}><option value="">—</option>{info.seccoes.filter((s) => s.ativa).map((s) => <option key={s.id} value={s.id}>{nomeSeccao(s)}</option>)}</select></div>
          <div className="col-md-3"><label className="form-label fw-bold small" htmlFor="rv-lingua">{tx('Língua do texto')}</label><select id="rv-lingua" className="form-select" {...campo('lingua')}>{info.linguas.map((l) => <option key={l} value={l}>{LINGUAS[l]}</option>)}</select></div>
          <div className="col-12"><label className="form-label fw-bold small" htmlFor="rv-resumo">{tx('Resumo')}</label><textarea id="rv-resumo" rows={3} className="form-control" {...campo('resumo')} /></div>
          <div className="col-md-6"><label className="form-label fw-bold small" htmlFor="rv-palavras">{tx('Palavras-chave')}</label><input id="rv-palavras" className="form-control" {...campo('palavras')} /></div>
          <div className="col-md-6"><label className="form-label fw-bold small" htmlFor="rv-contacto">{tx('E-mail de quem enviou')}</label><input id="rv-contacto" type="email" required className="form-control" {...campo('contactoEmail')} /></div>
          <div className="col-12"><label className="form-label fw-bold small">{tx('Autores')}</label>
            {autores.map((a, i) => (
              <div key={i} className="d-flex gap-2 mb-1">
                <input className="form-control form-control-sm" placeholder={tx('Nome completo')} value={a.nome} onChange={(e) => setAutores(autores.map((x, k) => (k === i ? { ...x, nome: e.target.value } : x)))} />
                <input className="form-control form-control-sm" placeholder={tx('Instituição')} value={a.instituicao} onChange={(e) => setAutores(autores.map((x, k) => (k === i ? { ...x, instituicao: e.target.value } : x)))} />
                <input className="form-control form-control-sm" placeholder={tx('E-mail')} value={a.email} onChange={(e) => setAutores(autores.map((x, k) => (k === i ? { ...x, email: e.target.value } : x)))} />
                {autores.length > 1 && <button type="button" className="btn btn-sm btn-white text-danger" onClick={() => setAutores(autores.filter((_, k) => k !== i))} aria-label={tx('Tirar')}><i className="fa fa-times" /></button>}
              </div>
            ))}
            <button type="button" className="btn btn-xs btn-white" onClick={() => setAutores([...autores, { nome: '', instituicao: '', email: '' }])}><i className="fa fa-plus me-1" />{tx('Outro autor')}</button>
          </div>
          <div className="col-md-6"><label className="form-label fw-bold small" htmlFor="rv-fich">{tx('O texto (Word ou PDF)')}</label><input id="rv-fich" type="file" required accept=".doc,.docx,.pdf" className="form-control" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} /></div>
          <div className="col-md-6"><label className="form-label fw-bold small" htmlFor="rv-origem">{tx('Como chegou')}</label><select id="rv-origem" className="form-select" {...campo('origem')}><option value="email">{tx('Por e-mail')}</option><option value="painel">{tx('Entregue em mão')}</option></select></div>
          <div className="col-12"><label className="form-label fw-bold small" htmlFor="rv-notas">{tx('Notas internas (o autor não as vê)')}</label><textarea id="rv-notas" rows={2} className="form-control" {...campo('notas')} /></div>
        </form>
      )}
    </Janela>
  )
}
