import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, urlDoFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS, mesAno, nomeSeccao } from './comum'

/*
  Os números da revista: cria-se o número (o número, o mês e o tema), põe-se a capa (a fotografia e a chamada), o
  editorial em cada língua e escolhem-se os textos aceites, pela ordem em que aparecem. Depois monta-se em papel
  (uma língua de cada vez) e imprime-se o PDF; o sumário com as páginas fica guardado para o site.
*/

export function NumerosRevista() {
  const { pode } = useSessao()
  const pagina = pode('revista.paginar') || pode('revista.gerir')
  const ir = useNavigate()
  const [l, setL] = useState(null)
  const [erro, setErro] = useState('')
  const [novo, setNovo] = useState(null)
  const [aviso, setAviso] = useState(null)
  useEffect(() => { api('/revista/numeros').then(setL).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!l) return <Carregando />
  const proximo = (l[0]?.numero ?? 0) + 1
  const criar = () => api('/revista/numeros', { metodo: 'POST', corpo: novo }).then((n) => ir(`/revista/numeros/${n.id}`)).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))
  return (
    <>
      <CabecalhoPagina titulo={tx('Números da revista')} subtitulo={tx('montar cada número com os textos aceites e imprimi-lo em papel (PDF)')} migalhas={[{ rotulo: tx('Revista'), para: '/revista' }, { rotulo: tx('Números') }]}>
        {pagina && <button type="button" className="btn btn-theme" onClick={() => setNovo({ numero: proximo, data: new Date().toISOString().slice(0, 7), titulo: '' })}><i className="fa fa-plus me-1" />{tx('Novo número')}</button>}
      </CabecalhoPagina>
      <div className="row">
        {l.length === 0 && <p className="text-muted">{tx('Ainda não há números. Crie o primeiro.')}</p>}
        {l.map((n) => (
          <div key={n.id} className="col-xl-3 col-lg-4 col-sm-6 mb-3">
            <Link to={`/revista/numeros/${n.id}`} className="card h-100 text-body text-decoration-none">
              <div className="card-body">
                <div className="d-flex justify-content-between"><span className="fw-bold fs-4">N.º {n.numero}</span><span className={`badge ${n.estado === 'fechado' ? 'bg-success' : 'bg-secondary'} align-self-start`}>{n.estado === 'fechado' ? tx('Fechado') : tx('Em preparação')}</span></div>
                <div className="small text-muted">{mesAno(n.data)}</div>
                <div className="fw-bold mt-2">{n.titulo}</div>
                <div className="small text-muted mt-1">{tx('{0} texto(s)', { 0: n.textos })}{n.temCapa ? '' : ` · ${tx('sem capa')}`}</div>
              </div>
            </Link>
          </div>
        ))}
      </div>
      {novo && (
        <Janela titulo={tx('Novo número')} onFechar={() => setNovo(null)} rodape={<><button type="button" className="btn btn-white" onClick={() => setNovo(null)}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" onClick={criar} disabled={novo.titulo.trim().length < 3}>{tx('Criar')}</button></>}>
          <div className="row g-2">
            <div className="col-4"><label className="form-label" htmlFor="nn-n">{tx('Número')}</label><input id="nn-n" type="number" min={1} className="form-control" value={novo.numero} onChange={(e) => setNovo({ ...novo, numero: Number(e.target.value) })} /></div>
            <div className="col-8"><label className="form-label" htmlFor="nn-d">{tx('Mês da edição')}</label><input id="nn-d" type="month" className="form-control" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} /></div>
            <div className="col-12"><label className="form-label" htmlFor="nn-t">{tx('Tema do número (o dossiê)')}</label><input id="nn-t" className="form-control" value={novo.titulo} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} placeholder={tx('Ex.: Cooperação no ensino militar')} /></div>
          </div>
        </Janela>
      )}
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

export function NumeroRevista() {
  const { id } = useParams()
  const { pode } = useSessao()
  const pagina = pode('revista.paginar') || pode('revista.gerir')
  const ir = useNavigate()
  const [n, setN] = useState(null)
  const [f, setF] = useState(null)
  const [disp, setDisp] = useState([])
  const [capa, setCapa] = useState(null)
  const [lingEd, setLingEd] = useState('pt')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [juntar, setJuntar] = useState(false)
  const falhou = (e) => setAviso({ tipo: 'erro', texto: e.message })
  const carregar = useCallback(() => {
    api(`/revista/numeros/${id}`).then((x) => { setN(x); setF({ numero: x.numero, data: x.data, titulo: x.titulo, capaTitulo: x.capaTitulo, capaTexto: x.capaTexto, editorial: x.editorial ?? {} }) }).catch((e) => setErro(e.message))
    api('/revista/numeros-disponiveis').then(setDisp).catch(() => {})
  }, [id])
  useEffect(() => { carregar() }, [carregar])
  const temCapa = n?.temCapa
  const versao = n?.atualizadoEm
  useEffect(() => {
    if (!temCapa) return undefined
    let url = null
    urlDoFicheiro(`/revista/numeros/${id}/capa`).then((u) => { url = u; setCapa(u) }).catch(() => {})
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [id, temCapa, versao])
  if (erro) return <Erro texto={erro} />
  if (!n || !f) return <Carregando />
  const fechado = n.estado === 'fechado'
  const ed = f.editorial?.[lingEd] ?? { titulo: '', texto: '', assina: '' }
  const guardar = () => api(`/revista/numeros/${id}`, { metodo: 'PUT', corpo: f }).then((x) => { setN(x); setAviso({ texto: tx('Número guardado.') }) }).catch(falhou)
  const textos = (ids) => api(`/revista/numeros/${id}/textos`, { metodo: 'PUT', corpo: { ids } }).then((x) => { setN(x); api('/revista/numeros-disponiveis').then(setDisp).catch(() => {}) }).catch(falhou)
  const mover = (i, d) => { const ids = n.itens.map((x) => x.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; textos(ids) }
  const enviarCapa = (ficheiro) => {
    if (!ficheiro) return
    const fd = new FormData()
    fd.append('ficheiro', ficheiro)
    api(`/revista/numeros/${id}/capa`, { metodo: 'PUT', formulario: fd }).then((x) => { setN(x); setAviso({ texto: tx('Capa guardada.') }) }).catch(falhou)
  }
  return (
    <>
      <CabecalhoPagina titulo={`N.º ${n.numero} — ${n.titulo}`} subtitulo={`${mesAno(n.data)} · ${fechado ? tx('fechado') : tx('em preparação')}`} migalhas={[{ rotulo: tx('Revista'), para: '/revista' }, { rotulo: tx('Números'), para: '/revista/numeros' }, { rotulo: `N.º ${n.numero}` }]}>
        <div className="d-flex flex-wrap gap-2">
          {Object.entries(LINGUAS).map(([k, v]) => <Link key={k} to={`/revista/numeros/${id}/papel?lingua=${k}`} className={`btn ${k === 'pt' ? 'btn-theme' : 'btn-white'}`} title={tx('Montar o número em papel e imprimir o PDF')}><i className="fa fa-book-open me-1" />{k === 'pt' ? tx('Montar em papel') : v}</Link>)}
          {fechado && pode('revista.gerir') && <button type="button" className="btn btn-white" onClick={() => api(`/revista/numeros/${id}/reabrir`, { metodo: 'POST' }).then(setN).catch(falhou)}>{tx('Reabrir')}</button>}
          {!fechado && pagina && <button type="button" className="btn btn-white text-danger" onClick={() => { if (window.confirm(tx('Apagar o número {0}? Os textos voltam a ficar disponíveis.', { 0: n.numero }))) api(`/revista/numeros/${id}`, { metodo: 'DELETE' }).then(() => ir('/revista/numeros')).catch(falhou) }}><i className="fa fa-trash-alt" /></button>}
        </div>
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <fieldset disabled={!pagina || fechado} className="row">
        <div className="col-xl-7">
          <Painel titulo={tx('Textos do número, pela ordem ({0})', { 0: n.itens.length })} corpo={false} acoes={<button type="button" className="btn btn-xs btn-theme" onClick={() => setJuntar(true)} disabled={!disp.length}><i className="fa fa-plus me-1" />{tx('Juntar textos aceites ({0})', { 0: disp.length })}</button>}>
            <ul className="list-group list-group-flush">
              {n.itens.length === 0 && <li className="list-group-item text-muted small">{tx('Ainda sem textos. Junte os textos aceites pelos directores.')}</li>}
              {n.itens.map((x, i) => (
                <li key={x.id} className="list-group-item d-flex align-items-center gap-2">
                  <span className="fw-bold text-muted" style={{ width: 22 }}>{i + 1}</span>
                  <div className="flex-grow-1">
                    <Link to={`/revista/textos/${x.id}`} className="fw-bold text-body">{x.titulo}</Link>
                    <div className="small text-muted">{[x.seccao && nomeSeccao(x.seccao), x.tipoNome, x.autores.join(', ')].filter(Boolean).join(' · ')}</div>
                    <div className="small">{Object.keys(LINGUAS).map((k) => <span key={k} className={`badge me-1 ${x.linguas.includes(k) ? 'bg-success' : 'bg-light text-muted border'}`} title={x.linguas.includes(k) ? tx('Texto pronto') : tx('Sem texto nesta língua (sai na língua original)')}>{k.toUpperCase()}</span>)}{!x.linguas.length && <span className="text-danger ms-1">{tx('falta o texto para a revista: abra o texto e tire-o do ficheiro')}</span>}</div>
                  </div>
                  <div className="btn-group btn-group-sm">
                    <button type="button" className="btn btn-white" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={tx('Subir')}><i className="fa fa-arrow-up" /></button>
                    <button type="button" className="btn btn-white" disabled={i === n.itens.length - 1} onClick={() => mover(i, 1)} aria-label={tx('Descer')}><i className="fa fa-arrow-down" /></button>
                    <button type="button" className="btn btn-white text-danger" onClick={() => textos(n.itens.filter((y) => y.id !== x.id).map((y) => y.id))} aria-label={tx('Tirar do número')}><i className="fa fa-times" /></button>
                  </div>
                </li>
              ))}
            </ul>
          </Painel>
          <Painel titulo={tx('Editorial')}>
            <ul className="nav nav-tabs mb-2">{Object.entries(LINGUAS).map(([k, v]) => <li key={k} className="nav-item"><button type="button" className={`nav-link py-1 px-2 ${lingEd === k ? 'active' : ''}`} onClick={() => setLingEd(k)}>{v}{f.editorial?.[k]?.texto && <i className="fa fa-check text-success ms-1" />}</button></li>)}</ul>
            <input className="form-control form-control-sm mb-2" placeholder={tx('Título do editorial')} value={ed.titulo} onChange={(e) => setF({ ...f, editorial: { ...f.editorial, [lingEd]: { ...ed, titulo: e.target.value } } })} aria-label={tx('Título do editorial')} />
            <textarea className="form-control form-control-sm mb-2" rows={7} placeholder={tx('Texto do editorial (uma linha em branco entre parágrafos)')} value={ed.texto} onChange={(e) => setF({ ...f, editorial: { ...f.editorial, [lingEd]: { ...ed, texto: e.target.value } } })} aria-label={tx('Texto do editorial')} />
            <input className="form-control form-control-sm mb-2" placeholder={tx('Quem assina (ex.: A Direcção da Revista)')} value={ed.assina} onChange={(e) => setF({ ...f, editorial: { ...f.editorial, [lingEd]: { ...ed, assina: e.target.value } } })} aria-label={tx('Quem assina')} />
            <button type="button" className="btn btn-sm btn-theme" onClick={guardar}><i className="fa fa-save me-1" />{tx('Guardar')}</button>
          </Painel>
        </div>
        <div className="col-xl-5">
          <Painel titulo={tx('Número e capa')}>
            <div className="row g-2">
              <div className="col-4"><label className="form-label small mb-0" htmlFor="nr-n">{tx('Número')}</label><input id="nr-n" type="number" min={1} className="form-control form-control-sm" value={f.numero} onChange={(e) => setF({ ...f, numero: Number(e.target.value) })} /></div>
              <div className="col-8"><label className="form-label small mb-0" htmlFor="nr-d">{tx('Mês da edição')}</label><input id="nr-d" type="month" className="form-control form-control-sm" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></div>
              <div className="col-12"><label className="form-label small mb-0" htmlFor="nr-t">{tx('Tema do número')}</label><input id="nr-t" className="form-control form-control-sm" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></div>
              <div className="col-12"><label className="form-label small mb-0" htmlFor="nr-ct">{tx('Chamada da capa (o título grande)')}</label><input id="nr-ct" className="form-control form-control-sm" value={f.capaTitulo} onChange={(e) => setF({ ...f, capaTitulo: e.target.value })} placeholder={tx('Sem ela, vai o título do 1.º texto')} /></div>
              <div className="col-12"><label className="form-label small mb-0" htmlFor="nr-cx">{tx('Frase da capa')}</label><textarea id="nr-cx" rows={2} className="form-control form-control-sm" value={f.capaTexto} onChange={(e) => setF({ ...f, capaTexto: e.target.value })} /></div>
            </div>
            <button type="button" className="btn btn-sm btn-theme mt-2" onClick={guardar}><i className="fa fa-save me-1" />{tx('Guardar')}</button>
            <hr />
            <div className="d-flex gap-3 align-items-start">
              <div style={{ width: 110, aspectRatio: '3 / 4', background: '#222', flex: '0 0 110px' }}>{capa && <img src={capa} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</div>
              <div>
                <label className="btn btn-sm btn-white mb-1"><i className="fa fa-image me-1" />{temCapa ? tx('Mudar a fotografia da capa') : tx('Fotografia da capa')}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { enviarCapa(e.target.files?.[0]); e.target.value = '' }} /></label>
                <div className="small text-muted">{tx('Ao alto, com boa resolução (pelo menos 2000 px de altura): ocupa a capa inteira.')}</div>
              </div>
            </div>
          </Painel>
          {fechado && Object.keys(n.sumario ?? {}).length > 0 && (
            <Painel titulo={tx('Sumário (para o site)')}>
              {Object.entries(n.sumario).map(([k, linhas]) => (
                <div key={k} className="mb-2"><b>{LINGUAS[k]}</b><ol className="small mb-0">{linhas.map((x, i) => <li key={i}>{x.titulo} — {x.autor} · p. {x.pagina}</li>)}</ol></div>
              ))}
            </Painel>
          )}
        </div>
      </fieldset>
      {/* a publicação fica fora do bloco fechado: depois de publicar uma língua, publicam-se as outras */}
      <div className="row"><div className="col-xl-7">
          <Painel titulo={<><i className="fa fa-globe me-2" />{tx('Publicação no site')}</>}>
          <p className="small text-muted">{tx('Monte o número em papel, imprima-o em PDF («Guardar como PDF») e carregue aqui o PDF de cada língua. Com o PDF, o número fica publicado: aparece no site com a capa, o sumário (com as páginas) e o PDF para ler e descarregar.')}</p>
          <ul className="list-group">
            {Object.entries(LINGUAS).map(([k, v]) => (
              <li key={k} className="list-group-item d-flex align-items-center gap-2">
                <span className="flex-grow-1">{v}{n.pdfs?.includes(k) ? <span className="badge bg-success ms-2">{tx('publicado')}</span> : <span className="badge bg-light text-muted border ms-2">{tx('por publicar')}</span>}{n.sumario?.[k] && <span className="small text-muted ms-2">{tx('sumário guardado')}</span>}</span>
                {pagina && <label className="btn btn-sm btn-white mb-0"><i className="fa fa-upload me-1" />{n.pdfs?.includes(k) ? tx('Substituir o PDF') : tx('Carregar o PDF')}<input type="file" accept="application/pdf" hidden onChange={(e) => { const fch = e.target.files?.[0]; e.target.value = ''; if (!fch) return; const fd = new FormData(); fd.append('ficheiro', fch); api(`/revista/numeros/${id}/pdf/${k}`, { metodo: 'PUT', formulario: fd }).then((x) => { setN(x); setAviso({ texto: n.sumario?.[k] ? tx('Publicado no site ({0}).', { 0: v }) : tx('Publicado no site ({0}). Guarde também o sumário em «Montar em papel», para o site mostrar as páginas.', { 0: v }) }) }).catch(falhou) }} /></label>}
                {pagina && n.pdfs?.includes(k) && <button type="button" className="btn btn-sm btn-white text-danger" onClick={() => window.confirm(tx('Tirar do site o PDF em {0}?', { 0: v })) && api(`/revista/numeros/${id}/pdf/${k}`, { metodo: 'DELETE' }).then(setN).catch(falhou)} aria-label={tx('Tirar do site')}><i className="fa fa-times" /></button>}
              </li>
            ))}
          </ul>
        </Painel>
      </div></div>
      {juntar && (
        <Janela titulo={tx('Juntar textos aceites')} onFechar={() => setJuntar(false)}>
          <ul className="list-group">
            {disp.map((x) => (
              <li key={x.id} className="list-group-item d-flex align-items-center gap-2">
                <div className="flex-grow-1"><b>{x.titulo}</b><div className="small text-muted">{[x.seccao && nomeSeccao(x.seccao), x.tipoNome, x.autores.join(', ')].filter(Boolean).join(' · ')}{!x.temTexto && <span className="text-warning"> · {tx('ainda sem texto para a revista')}</span>}</div></div>
                <button type="button" className="btn btn-sm btn-theme" onClick={() => textos([...n.itens.map((y) => y.id), x.id])}>{tx('Juntar')}</button>
              </li>
            ))}
            {disp.length === 0 && <li className="list-group-item text-muted small">{tx('Não há mais textos aceites.')}</li>}
          </ul>
        </Janela>
      )}
    </>
  )
}
