import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { descarregarCsv } from '../academico/documentos/csv'
import { t as tx, localAtual } from '../../../i18n/linguas'

const COR = { pendente: 'bg-warning text-dark', confirmado: 'bg-success', recusado: 'bg-secondary', realizado: 'bg-info', faltou: 'bg-danger', cancelado: 'bg-light text-dark border' }
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/*
  Visitas marcadas no site: os pedidos de cada dia (os por confirmar primeiro), confirmar ou recusar com uma resposta
  (o visitante recebe-a por e-mail, se o deixou, ou vê-a no site com o código), e no dia «chegou» (entra na sala de
  leitura) ou «faltou».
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
  const [decidir, setDecidir] = useState(null) // { a, estado, resposta }
  const [chegou, setChegou] = useState(null) // { a, salaId }
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  const carregar = useCallback(() => api(`/biblioteca/agendamentos?de=${de}&ate=${ate}&estado=${estado}`).then((r) => { setErro(''); setD(r) }).catch((e) => setErro(e.message)), [de, ate, estado])
  useEffect(() => { carregar() }, [carregar])
  useEffect(() => { api('/biblioteca/salas').then((r) => setSalas(r.salas.filter((s) => s.ativa))).catch(() => {}) }, [])

  const guardar = () => api(`/biblioteca/agendamentos/${decidir.a.id}`, { metodo: 'PUT', corpo: { estado: decidir.estado, resposta: decidir.resposta } })
    .then(() => { setAviso({ texto: decidir.estado === 'confirmado' ? tx('Visita confirmada.') : decidir.estado === 'recusado' ? tx('Pedido recusado; o visitante vê a resposta.') : tx('Registado.') }); setDecidir(null); carregar() }).catch(falhou)
  const registarChegada = () => api(`/biblioteca/agendamentos/${chegou.a.id}/chegou`, { metodo: 'POST', corpo: { salaId: Number(chegou.salaId) } })
    .then((v) => { setAviso({ texto: tx('{0} entrou na sala {1}.', { 0: v.nome, 1: v.sala }) }); setChegou(null); carregar() }).catch(falhou)

  if (erro) return <Erro texto={erro} onRepetir={carregar} />
  if (!d) return <Carregando />
  const porDia = d.agendamentos.reduce((m, a) => ((m[a.data] ||= []).push(a), m), {})
  return (
    <>
      <CabecalhoPagina titulo={tx('Visitas marcadas')} subtitulo={tx('pedidos de visita feitos no site')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Visitas marcadas') }]}>
        {d.agendamentos.length > 0 && <button type="button" className="btn btn-white" onClick={() => descarregarCsv(`visitas-${de}-${ate}`, [['Dia', 'Hora', 'Nome', 'Documento', 'Instituição', 'Telefone', 'E-mail', 'Pessoas', 'Motivo', 'Estado', 'Resposta'], ...d.agendamentos.map((a) => [a.data, a.hora, a.nome, a.documento, a.instituicao, a.contacto, a.email, a.pessoas, a.motivo, a.estadoTexto, a.resposta])])}><i className="fa fa-file-excel me-1 text-success" />{tx('Excel')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {d.porConfirmar > 0 && <div className="alert alert-warning"><i className="fa fa-hourglass-half me-2" />{tx('{0} pedido(s) por confirmar.', { 0: d.porConfirmar })}</div>}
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
                    <b>{a.nome}</b> <span className="small text-muted">· {a.documento}{a.instituicao && ` · ${a.instituicao}`} · {a.contacto}{a.email && ` · ${a.email}`}</span>
                    <div className="small">{tx('{0} pessoa(s)', { 0: a.pessoas })} · {a.motivo}</div>
                    {a.resposta && <div className="small text-muted">{tx('Resposta')}: {a.resposta}</div>}
                  </div>
                  <span className={`badge ${COR[a.estado]}`}>{tx(a.estadoTexto)}</span>
                  {gere && a.estado === 'pendente' && <>
                    <button type="button" className="btn btn-xs btn-success" onClick={() => setDecidir({ a, estado: 'confirmado', resposta: '' })}><i className="fa fa-check me-1" />{tx('Confirmar')}</button>
                    <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => setDecidir({ a, estado: 'recusado', resposta: '' })}>{tx('Recusar')}</button>
                  </>}
                  {gere && ['pendente', 'confirmado'].includes(a.estado) && a.data <= d.hoje && <>
                    <button type="button" className="btn btn-xs btn-theme" disabled={!salas.length} onClick={() => setChegou({ a, salaId: salas[0]?.id ?? '' })}><i className="fa fa-sign-in-alt me-1" />{tx('Chegou')}</button>
                    <button type="button" className="btn btn-xs btn-white" onClick={() => api(`/biblioteca/agendamentos/${a.id}`, { metodo: 'PUT', corpo: { estado: 'faltou' } }).then(carregar).catch(falhou)}>{tx('Faltou')}</button>
                  </>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </Painel>
      {decidir && (
        <Janela titulo={decidir.estado === 'confirmado' ? tx('Confirmar a visita') : tx('Recusar o pedido')} onFechar={() => setDecidir(null)}
          rodape={<><button type="button" className="btn btn-white" onClick={() => setDecidir(null)}>{tx('Cancelar')}</button><button type="button" className={`btn ${decidir.estado === 'confirmado' ? 'btn-success' : 'btn-danger'}`} disabled={decidir.estado === 'recusado' && decidir.resposta.trim().length < 3} onClick={guardar}>{decidir.estado === 'confirmado' ? tx('Confirmar') : tx('Recusar')}</button></>}>
          <p className="mb-2"><b>{decidir.a.nome}</b> · {decidir.a.data} {tx('às')} {decidir.a.hora} · {tx('{0} pessoa(s)', { 0: decidir.a.pessoas })}</p>
          <label className="form-label" htmlFor="ag-resp">{decidir.estado === 'confirmado' ? tx('Mensagem ao visitante (opcional)') : tx('Porque não pode ser (ou proponha outro dia)')}</label>
          <textarea id="ag-resp" className="form-control" rows={3} maxLength={600} value={decidir.resposta} onChange={(e) => setDecidir({ ...decidir, resposta: e.target.value })} placeholder={decidir.estado === 'confirmado' ? tx('Ex.: Apresente-se no balcão da biblioteca com o BI.') : tx('Ex.: Nesse dia há inventário; pode vir na quinta às 10:00?')} />
          <div className="small text-muted mt-2">{decidir.a.email ? tx('O visitante recebe a resposta por e-mail ({0}) e vê-a no site com o código.', { 0: decidir.a.email }) : tx('O visitante vê a resposta no site com o código do pedido.')}</div>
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
