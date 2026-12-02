import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import EscolhaPesquisa from '../../componentes/EscolhaPesquisa'
import { t as tx } from '../../../i18n/linguas'

/*
  O Sistema do Comandante: tudo o que espera pela decisão dele, em todos os sistemas, num só lugar — a Gestão
  Escolar (a lista dos docentes, as notas, os certificados, os directores de curso, os anos lectivos, as contas),
  a Gestão do Site (o que se publica), a Biblioteca
  e a Revista. Aprova, recusa, manda mudar, despacha — a decisão fica feita no próprio sistema. «Abrir» leva ao
  assunto no sistema dele.
*/
const ICONES = { escolar: 'fa-graduation-cap', site: 'fa-globe', biblioteca: 'fa-book', revista: 'fa-newspaper', ciberseguranca: 'fa-shield-alt' }
const CORES = { escolar: '#861d0c', site: '#4a5b25', biblioteca: '#7a4a22', revista: '#7a1f4e', ciberseguranca: '#121212' }
const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '')
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function PainelComandante() {
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [filtro, setFiltro] = useState('')
  const [q, setQ] = useState('')
  const [decidir, setDecidir] = useState(null)
  const [aGravar, setAGravar] = useState(false)
  const carregar = useCallback(() => api('/comandante/pendentes').then((x) => { setErro(''); setD(x) }).catch((e) => setErro(e.message)), [])
  useEffect(() => { carregar(); const t = setInterval(carregar, 60_000); return () => clearInterval(t) }, [carregar])
  if (erro) return <Erro texto={erro} onRepetir={carregar} />
  if (!d) return <Carregando texto={tx('A perguntar a cada sistema…')} />

  const todos = d.sistemas.flatMap((s) => s.itens.map((x) => ({ ...x, sistema: s.sistema, nomeSistema: s.nome, painel: s.painel })))
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const vistos = todos.filter((x) => (!filtro || x.sistema === filtro) && termos.every((t) => sem(`${x.titulo} ${x.resumo ?? ''} ${x.pedidoPor ?? ''} ${x.nomeSistema}`).includes(t)))
    .sort((a, b) => String(a.pedidoEm ?? '').localeCompare(String(b.pedidoEm ?? '')))
  const executar = async (x, dec, motivo) => {
    setAGravar(true)
    try {
      await api('/comandante/decidir', { metodo: 'POST', corpo: { sistema: x.sistema, colecao: x.colecao, id: x.id, decisao: dec.valor, ...(motivo ? { motivo } : {}) } })
      setAviso({ texto: tx('{0}: {1} — feito.', { 0: x.nomeSistema, 1: dec.rotulo }) })
      setDecidir(null)
      carregar()
    } catch (e) { setAviso({ tipo: 'erro', texto: e.message }) } finally { setAGravar(false) }
  }
  const abrir = (x) => (x.painel && x.ligacao ? `${x.painel.replace(/\/$/, '')}/#${x.ligacao.startsWith('/') ? x.ligacao : `/${x.ligacao}`}` : x.painel || '')

  return (
    <>
      <CabecalhoPagina titulo={tx('O que espera pela sua decisão')} subtitulo={tx('todos os sistemas num só lugar · actualizado às {0}', { 0: dataHora(d.em) })} migalhas={[{ rotulo: tx('Comandante') }]}>
        <button type="button" className="btn btn-white" onClick={carregar}><i className="fa fa-sync me-1" />{tx('Actualizar')}</button>
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <div className="row">
        {d.sistemas.map((s) => (
          <div key={s.sistema} className="col-xl-2 col-md-4 col-6 mb-3">
            <button type="button" className="w-100 border-0 text-start p-0 bg-transparent" onClick={() => setFiltro(filtro === s.sistema ? '' : s.sistema)} title={s.ok ? tx('Ver só este sistema') : s.erro}>
              <div className="card h-100" style={{ borderTop: `4px solid ${CORES[s.sistema]}`, outline: filtro === s.sistema ? `2px solid ${CORES[s.sistema]}` : 'none' }}>
                <div className="card-body py-2">
                  <div className="d-flex align-items-center gap-2"><i className={`fa ${ICONES[s.sistema]} fa-lg`} style={{ color: CORES[s.sistema] }} /><b className="small">{s.nome}</b></div>
                  {s.ok ? <div className="fs-2 fw-bold">{s.itens.length}</div> : <div className="small text-danger mt-1"><i className="fa fa-plug me-1" />{tx('Sem ligação')}</div>}
                  <div className="small text-muted">{s.ok ? (s.itens.length ? tx('à espera') : tx('nada pendente')) : s.erro}</div>
                </div>
              </div>
            </button>
          </div>
        ))}
        {d.porLigar.length > 0 && <div className="col-12 mb-3"><div className="alert alert-light border small mb-0"><i className="fa fa-info-circle me-1" />{tx('Ainda por ligar')}: {d.porLigar.map((x) => x.nome).join(', ')}. <Link to="/ligacoes">{tx('Ligar os sistemas')}</Link></div></div>}
      </div>

      <Painel titulo={tx('Por decidir ({0})', { 0: vistos.length })} corpo={false} acoes={<div className="d-flex gap-2">
        <div style={{ width: 200 }}><EscolhaPesquisa opcoes={d.sistemas.map((s) => ({ valor: s.sistema, rotulo: s.nome }))} valor={filtro} aoMudar={setFiltro} placeholder={tx('Todos os sistemas')} rotulo={tx('Sistema')} /></div>
        <input type="search" className="form-control form-control-sm" style={{ width: 240 }} placeholder={tx('Procurar assunto, quem pediu…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Procurar')} />
      </div>}>
        <ul className="list-group list-group-flush">
          {vistos.length === 0 && <li className="list-group-item text-center text-muted py-5"><i className="fa fa-check-circle fa-2x text-success d-block mb-2" />{tx('Nada à espera da sua decisão.')}</li>}
          {vistos.map((x) => (
            <li key={`${x.sistema}-${x.colecao}-${x.id}`} className="list-group-item">
              <div className="d-flex flex-wrap gap-2 align-items-start">
                <span className="badge" style={{ background: CORES[x.sistema] }}><i className={`fa ${ICONES[x.sistema]} me-1`} />{x.nomeSistema}</span>
                <div className="flex-grow-1" style={{ minWidth: 260 }}>
                  <b>{x.titulo}</b>
                  {x.resumo && <div className="small text-muted" style={{ whiteSpace: 'pre-line', maxHeight: 120, overflow: 'auto' }}>{x.resumo}</div>}
                  <div className="small text-muted">{[x.pedidoPor && tx('pedido por {0}', { 0: x.pedidoPor }), x.pedidoEm && dataHora(x.pedidoEm)].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="d-flex flex-wrap gap-1">
                  {(x.decisoes ?? []).map((dec) => (
                    <button key={dec.valor} type="button" disabled={aGravar} className={`btn btn-sm ${dec.motivo ? 'btn-outline-warning' : 'btn-success'}`} onClick={() => (dec.motivo ? setDecidir({ x, dec }) : window.confirm(tx('{0}: {1}?', { 0: dec.rotulo, 1: x.titulo })) && executar(x, dec))}>{dec.rotulo}</button>
                  ))}
                  {abrir(x) && <a className="btn btn-sm btn-white" href={abrir(x)} target="_blank" rel="noopener noreferrer"><i className="fa fa-external-link-alt me-1" />{tx('Abrir')}</a>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Painel>
      {decidir && <Motivo d={decidir} fechar={() => setDecidir(null)} executar={executar} aGravar={aGravar} />}
    </>
  )
}

function Motivo({ d, fechar, executar, aGravar }) {
  const [m, setM] = useState('')
  return (
    <Janela titulo={`${d.dec.rotulo}: ${d.x.titulo}`} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={m.trim().length < 3 || aGravar} onClick={() => executar(d.x, d.dec, m.trim())}>{d.dec.rotulo}</button></>}>
      <label className="form-label" htmlFor="cm-m">{tx('O motivo ou as recomendações (quem pediu vê-os)')}</label>
      <textarea id="cm-m" className="form-control" rows={4} value={m} onChange={(e) => setM(e.target.value)} autoFocus />
    </Janela>
  )
}

// as ligações aos sistemas: o endereço da API (para perguntar e decidir) e o do painel (para «Abrir»)
export function LigacoesComandante() {
  const { utilizador } = useSessao()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  useEffect(() => { api('/comandante/ligacoes').then(setD).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  const mudar = (i, k, v) => setD({ ...d, sistemas: d.sistemas.map((s, j) => (j === i ? { ...s, [k]: v } : s)) })
  const guardar = () => api('/comandante/ligacoes', { metodo: 'PUT', corpo: { sistemas: d.sistemas.map(({ sistema, api: a, painel }) => ({ sistema, api: a, painel })) } }).then((x) => { setD(x); setAviso({ texto: tx('Ligações guardadas.') }) }).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))
  return (
    <>
      <CabecalhoPagina titulo={tx('Ligações aos sistemas')} subtitulo={tx('onde o Sistema do Comandante pergunta o que espera por {0}', { 0: utilizador?.nome ?? '' })} migalhas={[{ rotulo: tx('Comandante'), para: '/' }, { rotulo: tx('Ligações') }]} />
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {!d.chave && <div className="alert alert-warning">{tx('Falta a chave de integração (INTEGRACAO_CHAVE) neste servidor: é a mesma dos outros sistemas. O administrador do servidor define-a.')}</div>}
      <Painel titulo={tx('Endereços')}>
        <p className="small text-muted">{tx('Para cada sistema: o endereço da API (ex.: http://10.0.0.5:3001) e o do painel (para abrir os assuntos). Os pedidos vão assinados com a chave que os sistemas partilham{0}.', { 0: d.ciberseguranca ? tx(' e passam pela Cibersegurança') : '' })}</p>
        <div className="table-responsive">
          <table className="table align-middle">
            <thead><tr><th>{tx('Sistema')}</th><th>{tx('Endereço da API')}</th><th>{tx('Endereço do painel')}</th></tr></thead>
            <tbody>
              {d.sistemas.map((s, i) => (
                <tr key={s.sistema}>
                  <td className="fw-bold text-nowrap"><i className={`fa ${ICONES[s.sistema]} me-2`} style={{ color: CORES[s.sistema] }} />{s.nome}</td>
                  <td><input className="form-control form-control-sm" value={s.api} onChange={(e) => mudar(i, 'api', e.target.value)} placeholder="http://…" aria-label={tx('API de {0}', { 0: s.nome })} /></td>
                  <td><input className="form-control form-control-sm" value={s.painel} onChange={(e) => mudar(i, 'painel', e.target.value)} placeholder="http://…" aria-label={tx('Painel de {0}', { 0: s.nome })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-theme" onClick={guardar}><i className="fa fa-save me-1" />{tx('Guardar')}</button>
      </Painel>
    </>
  )
}
