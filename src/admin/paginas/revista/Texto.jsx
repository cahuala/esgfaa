import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, obterFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { DECISOES, ESTADOS, LINGUAS, PARECERES, nomeSeccao, resumoHtml } from './comum'
import TextoParaRevista from './TextoParaRevista'

const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '')
const data = (v) => (v ? new Date(v).toLocaleDateString('pt-PT') : '')
const tamanho = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

/*
  A ficha de um texto: os dados e os autores, as versões do ficheiro, os pareceres dos avaliadores (com o nome — a
  equipa vê-os; o autor não), as decisões dos directores em cada ronda e as acções de cada papel: a secretaria
  encaminha (avaliação, decisão ou recusa), os directores decidem.
*/
export default function Texto() {
  const { id } = useParams()
  const { pode } = useSessao()
  const [t, setT] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [janela, setJanela] = useState(null) // avaliar | decidir | recusar
  const [seccoes, setSeccoes] = useState([])
  const carregar = useCallback(() => api(`/revista/textos/${id}`).then(setT).catch((e) => setErro(e.message)), [id])
  useEffect(() => { carregar(); api('/revista/seccoes').then(setSeccoes).catch(() => {}) }, [carregar])
  if (erro) return <Erro texto={erro} />
  if (!t) return <Carregando />
  const editar = pode('revista.editar')
  const aberto = !['aceite', 'recusada', 'retirada'].includes(t.estado)
  const daRonda = (l) => l.filter((x) => x.ronda === t.ronda)
  const feito = (texto) => (r) => { setT(r); setJanela(null); setAviso({ texto }) }
  const falhou = (e) => setAviso({ tipo: 'erro', texto: e.message })
  const mudar = (corpo) => api(`/revista/textos/${t.id}`, { metodo: 'PUT', corpo }).then(setT).catch(falhou)
  return (
    <>
      <CabecalhoPagina titulo={t.titulo} subtitulo={`${t.codigo} · ${t.tipoNome}${t.ronda > 1 ? ` · ${tx('versão {0}', { 0: t.ronda })}` : ''}`} migalhas={[{ rotulo: tx('Revista'), para: '/revista' }, { rotulo: tx('Textos'), para: '/revista/textos' }, { rotulo: t.codigo }]}>
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <Link to={`/revista/textos/${t.id}/folha-rosto`} className="btn btn-white"><i className="fa fa-file-alt me-1" />{tx('Folha de rosto')}</Link>
          {['aceite', 'correcoes', 'recusada'].includes(t.estado) && <Link to={`/revista/textos/${t.id}/carta`} className="btn btn-white"><i className="fa fa-envelope-open-text me-1" />{tx('Carta ao autor')}</Link>}
          <span className={`badge fs-6 ${ESTADOS[t.estado]?.[1]}`}>{ESTADOS[t.estado]?.[0]}</span>
        </div>
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />

      {(editar && aberto) || t.podeDecidir ? (
        <div className="alert alert-light border d-flex flex-wrap align-items-center gap-2">
          <i className="fa fa-route me-1" /><b className="me-2">{tx('O que fazer agora')}:</b>
          {editar && ['recebida', 'em_avaliacao', 'correcoes'].includes(t.estado) && <button type="button" className="btn btn-sm btn-theme" onClick={() => setJanela('avaliar')}><i className="fa fa-user-check me-1" />{tx('Pedir avaliação')}</button>}
          {editar && ['recebida', 'em_avaliacao'].includes(t.estado) && <button type="button" className="btn btn-sm btn-warning" onClick={() => api(`/revista/textos/${t.id}/encaminhar`, { metodo: 'POST', corpo: { acao: 'decisao' } }).then(feito(tx('Enviado aos directores.'))).catch(falhou)}><i className="fa fa-gavel me-1" />{tx('Enviar à decisão dos directores')}</button>}
          {editar && ['recebida', 'em_avaliacao'].includes(t.estado) && <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setJanela('recusar')}><i className="fa fa-ban me-1" />{tx('Recusar (fora das normas)')}</button>}
          {t.podeDecidir && <button type="button" className="btn btn-sm btn-success" onClick={() => setJanela('decidir')}><i className="fa fa-gavel me-1" />{tx('Decidir')}</button>}
        </div>
      ) : null}

      <div className="row">
        <div className="col-xl-7">
          <Painel titulo={tx('O texto')}>
            <dl className="row mb-0 small">
              <dt className="col-sm-3">{tx('Resumo')}</dt><dd className="col-sm-9 rv-resumo">{resumoHtml(t.resumo) ? <div dangerouslySetInnerHTML={resumoHtml(t.resumo)} /> : t.resumo || '—'}</dd>
              <dt className="col-sm-3">{tx('Palavras-chave')}</dt><dd className="col-sm-9">{t.palavras || '—'}</dd>
              <dt className="col-sm-3">{tx('Língua')}</dt><dd className="col-sm-9">{LINGUAS[t.lingua] ?? t.lingua}</dd>
              <dt className="col-sm-3">{tx('Secção')}</dt>
              <dd className="col-sm-9">{editar && aberto
                ? <select className="form-select form-select-sm w-auto" value={t.seccaoId ?? ''} onChange={(e) => mudar({ seccaoId: e.target.value ? Number(e.target.value) : null })}><option value="">—</option>{seccoes.map((s) => <option key={s.id} value={s.id}>{nomeSeccao(s)}</option>)}</select>
                : t.seccao ? <span className="badge" style={{ background: t.seccao.cor }}>{nomeSeccao(t.seccao)}</span> : '—'}</dd>
              <dt className="col-sm-3">{tx('Recebido')}</dt><dd className="col-sm-9">{dataHora(t.criadoEm)} · {t.origem === 'sistema' ? tx('pelo site da Escola') : t.origem === 'email' ? tx('por e-mail (registado pela secretaria)') : tx('entregue em mão')}</dd>
              <dt className="col-sm-3">{tx('Contacto')}</dt><dd className="col-sm-9">{t.contactoNome} · <a href={`mailto:${t.contactoEmail}`}>{t.contactoEmail}</a></dd>
            </dl>
          </Painel>
          <Painel titulo={tx('Autores')} corpo={false}>
            <ul className="list-group list-group-flush">
              {(t.autores ?? []).map((a, i) => <li key={i} className="list-group-item"><b>{a.nome}</b><div className="small text-muted">{[a.instituicao, a.email, a.orcid && `ORCID ${a.orcid}`].filter(Boolean).join(' · ')}</div></li>)}
            </ul>
          </Painel>
          <Painel titulo={tx('Versões do texto')} corpo={false}>
            <ul className="list-group list-group-flush">
              {t.ficheiros.map((f) => (
                <li key={f.id} className="list-group-item d-flex align-items-center gap-2">
                  <i className={`fa ${f.tipo === 'application/pdf' ? 'fa-file-pdf text-danger' : 'fa-file-word text-primary'} fa-lg`} />
                  <span className="flex-grow-1"><b>{tx('Versão {0}', { 0: f.versao })}</b> — {f.nome}<div className="small text-muted">{dataHora(f.criadoEm)} · {tamanho(f.tamanho)} · {f.enviadoPor === 'autor' ? tx('pelo autor') : tx('pela secretaria')}</div></span>
                  <button type="button" className="btn btn-sm btn-white" onClick={() => obterFicheiro(`/revista/textos/${t.id}/ficheiros/${f.id}`, f.nome).catch(falhou)}><i className="fa fa-download me-1" />{tx('Descarregar')}</button>
                </li>
              ))}
            </ul>
          </Painel>
          {editar && <Notas t={t} gravar={(notas) => mudar({ notas })} />}
          {t.estado === 'aceite' && <TextoParaRevista id={t.id} linguaOriginal={t.lingua} falhou={falhou} avisar={(texto) => setAviso({ texto })} />}
        </div>
        <div className="col-xl-5">
          <Painel titulo={tx('Avaliação científica')} corpo={false}>
            {t.avaliacoes.length === 0 ? <p className="text-muted small p-3 mb-0">{tx('Ainda sem avaliadores.')}</p> : (
              <ul className="list-group list-group-flush">
                {t.avaliacoes.map((a) => (
                  <li key={a.id} className="list-group-item">
                    <div className="d-flex justify-content-between align-items-center">
                      <b>{a.avaliador}</b>
                      <span className="small">{a.estado === 'entregue' ? <span className="badge bg-success">{PARECERES[a.parecer]}</span> : a.estado === 'recusou' ? <span className="badge bg-secondary">{tx('Recusou avaliar')}</span> : <span className="badge bg-info text-dark">{tx('Até {0}', { 0: data(a.prazo) })}</span>}</span>
                    </div>
                    <div className="small text-muted">{tx('Ronda {0}', { 0: a.ronda })}{a.entregueEm && ` · ${dataHora(a.entregueEm)}`}</div>
                    {a.paraAutor && <div className="small mt-1"><b>{tx('Para o autor')}:</b> {a.paraAutor}</div>}
                    {a.paraEditor && <div className="small mt-1 text-muted"><b>{tx('Para o editor')}:</b> {a.paraEditor}</div>}
                    {editar && a.estado === 'pedida' && <button type="button" className="btn btn-xs btn-white text-danger mt-1" onClick={() => api(`/revista/textos/${t.id}/avaliacoes/${a.id}`, { metodo: 'DELETE' }).then(setT).catch(falhou)}>{tx('Tirar este avaliador')}</button>}
                  </li>
                ))}
              </ul>
            )}
          </Painel>
          <Painel titulo={tx('Decisão dos directores')} corpo={false}>
            {t.aprovadoresNecessarios.length > 0 && <div className="small text-muted px-3 pt-2">{tx('Precisa do «sim» de')}: {t.aprovadoresNecessarios.map((a) => a.nome).join(' e ')}</div>}
            {t.decisoes.length === 0 ? <p className="text-muted small p-3 mb-0">{tx('Ainda sem decisões.')}</p> : (
              <ul className="list-group list-group-flush">
                {t.decisoes.map((x) => (
                  <li key={x.id} className="list-group-item">
                    <span className={DECISOES[x.decisao]?.[1]}><i className={`fa ${DECISOES[x.decisao]?.[2]} me-1`} /><b>{x.nome}</b> — {DECISOES[x.decisao]?.[0]}</span>
                    <div className="small text-muted">{tx('Ronda {0}', { 0: x.ronda })} · {dataHora(x.em)}</div>
                    {x.motivo && <div className="small mt-1">{x.motivo}</div>}
                  </li>
                ))}
              </ul>
            )}
            {t.estado === 'em_decisao' && <div className="small px-3 pb-2 pt-1">{tx('Nesta ronda: {0} aprovação(ões).', { 0: daRonda(t.decisoes).filter((x) => x.decisao === 'aprovar').length })}</div>}
          </Painel>
          <p className="small"><Link to="/revista/textos">{tx('← Voltar aos textos')}</Link></p>
        </div>
      </div>
      {janela === 'avaliar' && <PedirAvaliacao t={t} fechar={() => setJanela(null)} feito={feito(tx('Pedido de avaliação enviado.'))} />}
      {janela === 'decidir' && <Decidir t={t} fechar={() => setJanela(null)} feito={feito(tx('Decisão registada.'))} />}
      {janela === 'recusar' && <Recusar t={t} fechar={() => setJanela(null)} feito={feito(tx('Texto recusado; o autor foi avisado.'))} />}
    </>
  )
}

function Notas({ t, gravar }) {
  const [v, setV] = useState(t.notas ?? '')
  return (
    <Painel titulo={tx('Notas internas (o autor não as vê)')}>
      <textarea className="form-control mb-2" rows={3} value={v} onChange={(e) => setV(e.target.value)} />
      <button type="button" className="btn btn-sm btn-white" disabled={v === (t.notas ?? '')} onClick={() => gravar(v)}><i className="fa fa-save me-1" />{tx('Guardar as notas')}</button>
    </Painel>
  )
}

function PedirAvaliacao({ t, fechar, feito }) {
  const [equipa, setEquipa] = useState(null)
  const [escolhidos, setEscolhidos] = useState([])
  const [prazo, setPrazo] = useState('')
  const [erro, setErro] = useState('')
  useEffect(() => { api('/revista/equipa').then(setEquipa).catch((e) => setErro(e.message)) }, [])
  const ja = new Set(t.avaliacoes.filter((a) => a.ronda === t.ronda).map((a) => a.avaliadorId))
  const enviar = () => api(`/revista/textos/${t.id}/encaminhar`, { metodo: 'POST', corpo: { acao: 'avaliar', avaliadores: escolhidos, prazo: prazo || null } }).then(feito).catch((e) => setErro(e.message))
  return (
    <Janela titulo={tx('Pedir avaliação')} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={!escolhidos.length} onClick={enviar}>{tx('Pedir')}</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      <p className="small text-muted">{tx('Os avaliadores recebem um e-mail e vêem o texto sem os nomes dos autores (avaliação às cegas).')}</p>
      {!equipa ? <Carregando compacta /> : equipa.avaliadores.length === 0 ? <div className="alert alert-warning">{tx('Ainda não há avaliadores: crie as contas em Utilizadores, com o papel «Avaliador científico».')}</div> : (
        <div className="list-group mb-3" style={{ maxHeight: 300, overflowY: 'auto' }}>
          {equipa.avaliadores.map((a) => (
            <label key={a.id} className={`list-group-item d-flex gap-2 ${ja.has(a.id) ? 'opacity-50' : ''}`}>
              <input type="checkbox" className="form-check-input" disabled={ja.has(a.id)} checked={ja.has(a.id) || escolhidos.includes(a.id)} onChange={(e) => setEscolhidos(e.target.checked ? [...escolhidos, a.id] : escolhidos.filter((x) => x !== a.id))} />
              <span><b>{a.nome}</b><div className="small text-muted">{a.cargo || a.email}{ja.has(a.id) && ` · ${tx('já pedido')}`}</div></span>
            </label>
          ))}
        </div>
      )}
      <label className="form-label small fw-bold" htmlFor="rv-prazo">{tx('Prazo (vazio = o da configuração)')}</label>
      <input id="rv-prazo" type="date" className="form-control w-auto" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
    </Janela>
  )
}

function Decidir({ t, fechar, feito }) {
  const [decisao, setDecisao] = useState('aprovar')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const enviar = () => api(`/revista/textos/${t.id}/decisao`, { metodo: 'POST', corpo: { decisao, motivo } }).then(feito).catch((e) => setErro(e.message))
  return (
    <Janela titulo={tx('A sua decisão sobre «{0}»', { 0: t.titulo })} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className={`btn ${decisao === 'recusar' ? 'btn-danger' : decisao === 'correcoes' ? 'btn-warning' : 'btn-success'}`} onClick={enviar}>{tx('Registar a decisão')}</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      {Object.entries(DECISOES).map(([k, [n, cor, icone]]) => (
        <label key={k} className="form-check mb-2">
          <input type="radio" className="form-check-input" name="rv-dec" checked={decisao === k} onChange={() => setDecisao(k)} />
          <span className={`form-check-label ${cor}`}><i className={`fa ${icone} me-1`} />{k === 'aprovar' ? tx('Aprovar') : k === 'correcoes' ? tx('Pedir correcções ao autor') : tx('Recusar')}{k === 'aprovar' && <span className="text-muted small"> — {n}</span>}</span>
        </label>
      ))}
      <label className="form-label small fw-bold mt-2" htmlFor="rv-motivo">{decisao === 'aprovar' ? tx('Observações (opcional)') : tx('Motivo (o autor vê-o)')}</label>
      <textarea id="rv-motivo" rows={4} className="form-control" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <p className="small text-muted mt-2 mb-0">{tx('O texto só fica aceite com o «sim» de todos os directores. Um pedido de correcções devolve-o ao autor; uma recusa fecha-o.')}</p>
    </Janela>
  )
}

function Recusar({ t, fechar, feito }) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const enviar = () => api(`/revista/textos/${t.id}/encaminhar`, { metodo: 'POST', corpo: { acao: 'recusar', motivo } }).then(feito).catch((e) => setErro(e.message))
  return (
    <Janela titulo={tx('Recusar o texto')} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-danger" disabled={motivo.trim().length < 10} onClick={enviar}>{tx('Recusar')}</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      <p className="small">{tx('Para os textos fora das normas da revista (tema, extensão, texto classificado…). O autor recebe o motivo por e-mail.')}</p>
      <textarea rows={4} className="form-control" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={tx('Motivo')} />
    </Janela>
  )
}
