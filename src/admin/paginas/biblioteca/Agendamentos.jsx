import { useCallback, useEffect, useState } from 'react'
import { api, obterFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { descarregarCsv } from '../academico/documentos/csv'
import { t as tx, localAtual } from '../../../i18n/linguas'
import AvisosVisitas, { BotaoAvisos } from './AvisosVisitas'

const COR = { pendente: 'bg-warning text-dark', encaminhado: 'bg-purple', confirmado: 'bg-success', recusado: 'bg-secondary', realizado: 'bg-info', faltou: 'bg-danger', cancelado: 'bg-light text-dark border' }
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/*
  Visitas marcadas no site: em cada pedido, o bibliotecário vê os livros que o visitante quer consultar e o que a
  biblioteca tem (o sistema procura-os no catálogo) e, se for estudante, a credencial que enviou; confirma, escreve o
  parecer e encaminha ao Comandante (com a credencial), que
  defere ou indefere em «Por aprovar»; a resposta vai ao visitante. No dia, «chegou» (entra na sala) ou «faltou».
*/
export default function Agendamentos() {
  const gere = useSessao().pode('biblioteca.gerir')
  const hoje = new Date()
  const [de, setDe] = useState(iso(hoje))
  const [ate, setAte] = useState(iso(new Date(hoje.getTime() + 30 * 86_400_000)))
  const [estado, setEstado] = useState('')
  const [d, setD] = useState(null)
  const [salas, setSalas] = useState([])
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [encaminhar, setEncaminhar] = useState(null) // { a, livros: [{ titulo, temos, nota }], parecer }
  const [chegou, setChegou] = useState(null) // { a, salaId }
  const [avisos, setAvisos] = useState(false)
  const [vezAvisos, setVezAvisos] = useState(0)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  const verCredencial = (a) => obterFicheiro(`/biblioteca/agendamentos/${a.id}/credencial?ver=1`, `credencial-${a.codigo}`, { abrir: true }).catch(falhou)
  const carregar = useCallback(() => api(`/biblioteca/agendamentos?de=${de}&ate=${ate}&estado=${estado}`).then((r) => { setErro(''); setD(r) }).catch((e) => setErro(e.message)), [de, ate, estado])
  useEffect(() => { carregar() }, [carregar])
  // um pedido novo (no site ou pela troca com o servidor online) aparece logo, sem recarregar a página
  useEffect(() => { window.addEventListener('esg-tempo-real', carregar); return () => window.removeEventListener('esg-tempo-real', carregar) }, [carregar])
  useEffect(() => { api('/biblioteca/salas').then((r) => setSalas(r.salas.filter((s) => s.ativa))).catch(() => {}) }, [])

  const abrirEncaminhar = (a) => setEncaminhar({ a, parecer: '', livros: (a.verificacao ?? []).map((v) => ({ titulo: v.titulo, temos: v.disponiveis > 0, nota: v.encontrado ? tx('{0} de {1} disponível(eis){2}', { 0: v.disponiveis, 1: v.exemplares, 2: v.digital ? tx(' · tem versão digital') : '' }) : tx('não está no catálogo') })) })
  const guardar = () => api(`/biblioteca/agendamentos/${encaminhar.a.id}/encaminhar`, { metodo: 'POST', corpo: { parecer: encaminhar.parecer, livros: encaminhar.livros } })
    .then(() => { setAviso({ texto: tx('Encaminhado ao Comandante: decide em «Por aprovar».') }); setEncaminhar(null); window.dispatchEvent(new Event('esg-tempo-real')) }).catch(falhou)
  const registarChegada = () => api(`/biblioteca/agendamentos/${chegou.a.id}/chegou`, { metodo: 'POST', corpo: { salaId: Number(chegou.salaId) } })
    .then((v) => { setAviso({ texto: tx('{0} entrou na sala {1}.', { 0: v.nome, 1: v.sala }) }); setChegou(null); carregar() }).catch(falhou)

  if (erro) return <Erro texto={erro} onRepetir={carregar} />
  if (!d) return <Carregando />
  const porDia = d.agendamentos.reduce((m, a) => ((m[a.data] ||= []).push(a), m), {})
  return (
    <>
      <CabecalhoPagina titulo={tx('Visitas marcadas')} subtitulo={tx('pedidos de visita feitos no site')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Visitas marcadas') }]}>
        <BotaoAvisos key={vezAvisos} onAbrir={() => setAvisos(true)} />
        {d.agendamentos.length > 0 && <button type="button" className="btn btn-white" onClick={() => descarregarCsv(`visitas-${de}-${ate}`, [['Dia', 'Hora', 'Nome', 'Documento', 'Instituição', 'Telefone', 'E-mail', 'Pessoas', 'Motivo', 'Estado', 'Resposta'], ...d.agendamentos.map((a) => [a.data, a.hora, a.nome, a.documento, a.instituicao, a.contacto, a.email, a.pessoas, a.motivo, a.estadoTexto, a.resposta])])}><i className="fa fa-file-excel me-1 text-success" />{tx('Excel')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {avisos && <AvisosVisitas gere={gere} onFechar={() => { setAvisos(false); setVezAvisos((n) => n + 1) }} />}
      {d.porVerificar > 0 && <div className="alert alert-warning"><i className="fa fa-hourglass-half me-2" />{tx('{0} pedido(s) por verificar e encaminhar ao Comandante.', { 0: d.porVerificar })}</div>}
      <Painel titulo={tx('Pedidos ({0})', { 0: d.agendamentos.length })} corpo={false}>
        <div className="p-3 d-flex flex-wrap gap-2 align-items-end border-bottom">
          <div><label className="form-label small mb-0" htmlFor="ag-de">{tx('De')}</label><input id="ag-de" type="date" className="form-control form-control-sm" value={de} onChange={(e) => setDe(e.target.value)} /></div>
          <div><label className="form-label small mb-0" htmlFor="ag-ate">{tx('Até')}</label><input id="ag-ate" type="date" className="form-control form-control-sm" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
          <div><label className="form-label small mb-0" htmlFor="ag-est">{tx('Estado')}</label>
            <select id="ag-est" className="form-select form-select-sm" value={estado} onChange={(e) => setEstado(e.target.value)}><option value="">{tx('Todos')}</option>{Object.entries(d.estados).map(([k, v]) => <option key={k} value={k}>{tx(v)}</option>)}</select>
          </div>
        </div>
        {d.agendamentos.length === 0 && <p className="text-muted p-3 mb-0">{tx('Nenhum pedido neste período.')}</p>}
        {Object.entries(porDia).map(([dia, l]) => (
          <div key={dia}>
            <div className="px-3 py-2 bg-light fw-bold border-bottom">{new Date(`${dia}T12:00:00`).toLocaleDateString(localAtual(), { weekday: 'long', day: 'numeric', month: 'long' })}{dia === d.hoje && <span className="badge bg-theme ms-2">{tx('hoje')}</span>} <span className="small text-muted fw-normal">· {tx('{0} pessoa(s)', { 0: l.filter((a) => !['recusado', 'cancelado'].includes(a.estado)).reduce((n, a) => n + a.pessoas, 0) })}</span></div>
            <div className="list-group list-group-flush">
              {l.map((a) => (
                <div key={a.id} className="list-group-item d-flex flex-wrap align-items-center gap-2">
                  <b className="font-monospace" style={{ width: 52 }}>{a.hora}</b>
                  <div className="flex-grow-1 min-w-0">
                    <b>{a.nome}</b>{a.tipoTexto && <span className="badge bg-light text-dark border ms-1">{tx(a.tipoTexto)}</span>} <span className="small text-muted">· {a.documento}{a.instituicao && ` · ${a.instituicao}`} · {a.contacto}{a.email && ` · ${a.email}`}</span>
                    <div className="small">{tx('{0} pessoa(s)', { 0: a.pessoas })} · {a.motivo}</div>
                    {(a.verificacao ?? []).length > 0 && (
                      <ul className="small mb-0 mt-1 ps-3">
                        {a.verificacao.map((v, i) => <li key={i}><b translate="no">{v.titulo}</b>{a.estado === 'pendente' ? <span className={v.disponiveis ? 'text-success' : 'text-danger'}> — {v.encontrado ? tx('{0} de {1} disponível(eis)', { 0: v.disponiveis, 1: v.exemplares }) : tx('não está no catálogo')}</span> : <span className={v.temos ? 'text-success' : 'text-danger'}> — {v.temos ? tx('temos') : tx('não temos')}{v.nota && ` (${v.nota})`}</span>}</li>)}
                      </ul>
                    )}
                    {a.temCredencial && <button type="button" className="btn btn-xs btn-white mt-1" onClick={() => verCredencial(a)}><i className="fa fa-id-card me-1 text-danger" />{tx('Ver a credencial')}</button>}
                    {a.tipo === 'estudante' && !a.temCredencial && <div className="small text-danger mt-1"><i className="fa fa-exclamation-triangle me-1" />{tx('Estudante sem credencial')}</div>}
                    {a.parecer && <div className="small text-muted">{tx('Parecer')}: {a.parecer}</div>}
                    {a.resposta && <div className="small text-muted">{tx('Resposta do Comandante')}: {a.resposta}</div>}
                  </div>
                  <span className={`badge ${COR[a.estado]}`}>{tx(a.estadoTexto)}</span>
                  {gere && a.estado === 'pendente' && <button type="button" className="btn btn-xs btn-theme" onClick={() => abrirEncaminhar(a)}><i className="fa fa-share me-1" />{tx('Verificar e encaminhar')}</button>}
                  {gere && a.estado === 'confirmado' && a.data <= d.hoje && <>
                    <button type="button" className="btn btn-xs btn-theme" disabled={!salas.length} onClick={() => setChegou({ a, salaId: salas[0]?.id ?? '' })}><i className="fa fa-sign-in-alt me-1" />{tx('Chegou')}</button>
                    <button type="button" className="btn btn-xs btn-white" onClick={() => api(`/biblioteca/agendamentos/${a.id}/faltou`, { metodo: 'POST' }).then(carregar).catch(falhou)}>{tx('Faltou')}</button>
                  </>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </Painel>
      {encaminhar && (
        <Janela larga titulo={<><i className="fa fa-share me-2" />{tx('Verificar os livros e encaminhar ao Comandante')}</>} onFechar={() => setEncaminhar(null)}
          rodape={<><button type="button" className="btn btn-white" onClick={() => setEncaminhar(null)}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" onClick={guardar}><i className="fa fa-share me-1" />{tx('Encaminhar ao Comandante')}</button></>}>
          <p className="mb-2"><b>{encaminhar.a.nome}</b> · {encaminhar.a.documento}{encaminhar.a.instituicao && ` · ${encaminhar.a.instituicao}`} · {encaminhar.a.data} {tx('às')} {encaminhar.a.hora} · {tx('{0} pessoa(s)', { 0: encaminhar.a.pessoas })}</p>
          <p className="small text-muted">{tx('Motivo')}: {encaminhar.a.motivo}</p>
          {encaminhar.a.temCredencial && <div className="alert alert-light border d-flex align-items-center gap-2"><i className="fa fa-id-card fa-lg text-danger" /><span className="flex-grow-1">{tx('O estudante enviou a credencial da instituição. Vai com o pedido ao Comandante.')}</span><button type="button" className="btn btn-sm btn-white" onClick={() => verCredencial(encaminhar.a)}>{tx('Ver a credencial')}</button></div>}
          {encaminhar.livros.length === 0 ? <p className="text-muted">{tx('O visitante não indicou livros.')}</p> : (
            <table className="table table-sm align-middle">
              <thead><tr><th>{tx('Livro pedido')}</th><th className="text-center">{tx('Temos')}</th><th>{tx('Nota')}</th></tr></thead>
              <tbody>
                {encaminhar.livros.map((l, i) => (
                  <tr key={i}>
                    <td translate="no">{l.titulo}</td>
                    <td className="text-center"><input type="checkbox" className="form-check-input" checked={l.temos} onChange={(e) => setEncaminhar({ ...encaminhar, livros: encaminhar.livros.map((x, k) => (k === i ? { ...x, temos: e.target.checked } : x)) })} aria-label={tx('Temos «{0}»', { 0: l.titulo })} /></td>
                    <td><input className="form-control form-control-sm" value={l.nota} maxLength={200} onChange={(e) => setEncaminhar({ ...encaminhar, livros: encaminhar.livros.map((x, k) => (k === i ? { ...x, nota: e.target.value } : x)) })} aria-label={tx('Nota sobre «{0}»', { 0: l.titulo })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <label className="form-label" htmlFor="ag-parecer">{tx('Parecer da biblioteca (para o Comandante)')}</label>
          <textarea id="ag-parecer" className="form-control" rows={3} maxLength={800} value={encaminhar.parecer} onChange={(e) => setEncaminhar({ ...encaminhar, parecer: e.target.value })} placeholder={tx('Ex.: Temos 2 dos 3 livros; a sala tem lugares nesse dia. Nada a opor.')} />
          <div className="small text-muted mt-2">{tx('O Comandante defere ou indefere em «Por aprovar»; a resposta vai ao visitante.')}</div>
        </Janela>
      )}
      {chegou && (
        <Janela titulo={tx('Chegou: entrada na sala')} onFechar={() => setChegou(null)}
          rodape={<><button type="button" className="btn btn-white" onClick={() => setChegou(null)}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" onClick={registarChegada}>{tx('Registar entrada')}</button></>}>
          <p className="mb-2"><b>{chegou.a.nome}</b> · {chegou.a.documento}{chegou.a.pessoas > 1 && ` · ${tx('grupo de {0}', { 0: chegou.a.pessoas })}`}</p>
          <label className="form-label" htmlFor="ag-sala">{tx('Sala')}</label>
          <select id="ag-sala" className="form-select" value={chegou.salaId} onChange={(e) => setChegou({ ...chegou, salaId: e.target.value })}>{salas.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select>
        </Janela>
      )}
    </>
  )
}
