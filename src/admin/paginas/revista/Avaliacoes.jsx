import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, obterFicheiro } from '../../api'
import { Aviso, CabecalhoPagina, Carregando, Erro, Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS, PARECERES, resumoHtml } from './comum'

const data = (v) => (v ? new Date(v).toLocaleDateString('pt-PT') : '')

// as avaliações pedidas a quem entrou (às cegas: o título, o resumo e o ficheiro, sem os autores)
export function MinhasAvaliacoes() {
  const [l, setL] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api('/revista/avaliacoes').then(setL).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!l) return <Carregando />
  return (
    <>
      <CabecalhoPagina titulo={tx('As minhas avaliações')} subtitulo={tx('os textos que lhe pediram para avaliar (sem os nomes dos autores)')} />
      <Painel titulo={tx('Pedidos')} corpo={false}>
        {l.length === 0 ? <p className="text-muted p-3 mb-0">{tx('Ainda não lhe pediram nenhuma avaliação.')}</p> : (
          <div className="list-group list-group-flush">
            {l.map((a) => (
              <Link key={a.id} to={`/revista/avaliacoes/${a.id}`} className="list-group-item list-group-item-action d-flex align-items-center gap-3">
                <span className="flex-grow-1"><b>{a.titulo}</b><div className="small text-muted">{a.codigo} · {a.tipo}{a.seccao && ` · ${a.seccao}`}{a.ronda > 1 && ` · ${tx('versão corrigida')}`}</div></span>
                {a.estado === 'pedida' ? <span className="badge bg-warning text-dark">{tx('Até {0}', { 0: data(a.prazo) })}</span>
                  : a.estado === 'entregue' ? <span className="badge bg-success">{PARECERES[a.parecer]}</span> : <span className="badge bg-secondary">{tx('Recusou')}</span>}
              </Link>
            ))}
          </div>
        )}
      </Painel>
    </>
  )
}

export function Avaliar() {
  const { id } = useParams()
  const [a, setA] = useState(null)
  const [f, setF] = useState({ parecer: '', paraAutor: '', paraEditor: '' })
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const carregar = useCallback(() => api(`/revista/avaliacoes/${id}`).then((r) => { setA(r); setF({ parecer: r.parecer ?? '', paraAutor: r.paraAutor ?? '', paraEditor: r.paraEditor ?? '' }) }).catch((e) => setErro(e.message)), [id])
  useEffect(() => { carregar() }, [carregar])
  if (erro) return <Erro texto={erro} />
  if (!a) return <Carregando />
  const aberta = a.estado === 'pedida'
  const entregar = (corpo, texto) => api(`/revista/avaliacoes/${a.id}`, { metodo: 'POST', corpo }).then((r) => { setA(r); setAviso({ texto }) }).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))
  return (
    <>
      <CabecalhoPagina titulo={a.texto.titulo} subtitulo={`${a.texto.codigo} · ${a.texto.tipo}${a.texto.seccao ? ` · ${a.texto.seccao}` : ''}`} migalhas={[{ rotulo: tx('As minhas avaliações'), para: '/revista/avaliacoes' }, { rotulo: a.texto.codigo }]}>
        <Link to={`/revista/avaliacoes/${a.id}/folha`} className="btn btn-white"><i className="fa fa-file-alt me-1" />{tx('Folha de avaliação')}</Link>
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <div className="row">
        <div className="col-xl-6">
          <Painel titulo={tx('O texto')}>
            <dl className="row small mb-2">
              <dt className="col-sm-3">{tx('Resumo')}</dt><dd className="col-sm-9 rv-resumo">{resumoHtml(a.texto.resumo) ? <div dangerouslySetInnerHTML={resumoHtml(a.texto.resumo)} /> : a.texto.resumo || '—'}</dd>
              <dt className="col-sm-3">{tx('Palavras-chave')}</dt><dd className="col-sm-9">{a.texto.palavras || '—'}</dd>
              <dt className="col-sm-3">{tx('Língua')}</dt><dd className="col-sm-9">{LINGUAS[a.texto.lingua] ?? a.texto.lingua}</dd>
              <dt className="col-sm-3">{tx('Prazo')}</dt><dd className="col-sm-9">{data(a.prazo)}</dd>
            </dl>
            {a.texto.ficheiroId && <button type="button" className="btn btn-theme" onClick={() => obterFicheiro(`/revista/textos/${a.texto.id}/ficheiros/${a.texto.ficheiroId}`, `${a.texto.codigo}-v${a.texto.versao}`).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))}><i className="fa fa-download me-1" />{tx('Descarregar o texto (versão {0})', { 0: a.texto.versao })}</button>}
            <p className="small text-muted mt-3 mb-0"><i className="fa fa-user-secret me-1" />{tx('Avaliação às cegas: não lhe mostramos quem escreveu o texto, e o autor não saberá quem o avaliou.')}</p>
          </Painel>
        </div>
        <div className="col-xl-6">
          <Painel titulo={tx('O seu parecer')}>
            <fieldset disabled={!aberta}>
              {Object.entries(PARECERES).map(([k, n]) => (
                <label key={k} className="form-check mb-1"><input type="radio" className="form-check-input" name="rv-parecer" checked={f.parecer === k} onChange={() => setF({ ...f, parecer: k })} /><span className="form-check-label">{n}</span></label>
              ))}
              <label className="form-label small fw-bold mt-2" htmlFor="rv-pa">{tx('Comentários para o autor')}</label>
              <textarea id="rv-pa" rows={6} className="form-control" value={f.paraAutor} onChange={(e) => setF({ ...f, paraAutor: e.target.value })} />
              <label className="form-label small fw-bold mt-2" htmlFor="rv-pe">{tx('Comentários só para o editor (o autor não os vê)')}</label>
              <textarea id="rv-pe" rows={3} className="form-control" value={f.paraEditor} onChange={(e) => setF({ ...f, paraEditor: e.target.value })} />
              {aberta && (
                <div className="d-flex gap-2 mt-3">
                  <button type="button" className="btn btn-theme" disabled={!f.parecer} onClick={() => entregar(f, tx('Parecer entregue. Obrigado.'))}><i className="fa fa-paper-plane me-1" />{tx('Entregar o parecer')}</button>
                  <button type="button" className="btn btn-white ms-auto" onClick={() => entregar({ recusar: true, paraEditor: f.paraEditor }, tx('Avaliação recusada; o editor foi avisado.'))}>{tx('Não posso avaliar')}</button>
                </div>
              )}
            </fieldset>
            {!aberta && <p className="small text-muted mt-2 mb-0">{tx('Entregue. Já não se muda.')}</p>}
          </Painel>
        </div>
      </div>
    </>
  )
}
