import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { abrirFicheiro, api } from '../api'
import { useDados } from '../useDados'
import { useSessao } from '../sessao'
import { Cabecalho, Carregando, Campo, Erro, Modal, Painel } from '../componentes/Ui'

/*
  Reuniões do Comandante com os chefes das repartições (presenciais). Quem convoca marca a reunião (dia, hora,
  local, ordem de trabalhos) e escolhe os convocados; cada convocado confirma a presença (ou a ausência, ou quem o
  representa) e junta documentos para apreciação; depois da reunião fica a acta e o que se decidiu de cada
  documento. A convocatória imprime-se. Só os convocados e quem convocou vêem a reunião.
*/
const COR = { marcada: 'primary', realizada: 'success', cancelada: 'secondary' }
const COR_RESP = { pendente: 'warning', presente: 'success', ausente: 'danger', representado: 'info' }
const RESPOSTAS = { presente: 'Estarei presente', ausente: 'Não posso estar', representado: 'Far-me-ei representar' }
const quando = (d) => new Date(d).toLocaleString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function Reunioes() {
  const { id } = useParams()
  return id ? <Reuniao id={id} /> : <Lista />
}

function Lista() {
  const { dados, erro, recarregar } = useDados('/reunioes', null, { tempoReal: true })
  const [nova, setNova] = useState(false)
  const [avisosPorAutorizar, setAvisosPorAutorizar] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'default')
  const navegar = useNavigate()
  // a hora de abrir a página (separa as próximas das anteriores)
  const [agora] = useState(() => Date.now())
  if (erro) return <Erro texto={erro} aoRepetir={recarregar} />
  if (!dados) return <Carregando />
  const proximas = dados.reunioes.filter((r) => r.estado === 'marcada' && new Date(r.data) >= agora - 3_600_000).reverse()
  const outras = dados.reunioes.filter((r) => !proximas.includes(r))
  const linha = (r) => (
    <tr key={r.id} role="button" onClick={() => navegar(`/reunioes/${r.id}`)}>
      <td className="text-nowrap">{quando(r.data)}</td>
      <td className="fw-bold">{r.titulo}<div className="small text-muted fw-normal">{r.local}</div></td>
      <td>{r.convocados.length} convocado(s) · {r.convocados.filter((c) => c.resposta === 'presente').length} confirmado(s)</td>
      <td>{r.minhaResposta && <span className={`badge bg-${COR_RESP[r.minhaResposta]}`}>{r.minhaResposta === 'pendente' ? 'Por responder' : 'Respondida'}</span>} <span className={`badge bg-${COR[r.estado]}`}>{r.estadoNome}</span></td>
    </tr>
  )
  return (
    <>
      <Cabecalho titulo="Reuniões" subtitulo="convocatórias do Comandante, presenças, documentos para apreciação e actas" migalhas={[['Comunicação'], ['Reuniões']]}>
        {/* uma convocatória nova toca e mostra um aviso do sistema, mesmo com outro programa à frente */}
        {avisosPorAutorizar && <button type="button" className="btn btn-white me-2" onClick={() => Notification.requestPermission().then(() => setAvisosPorAutorizar(false))}><i className="fa fa-bell me-1" />Avisar-me no computador</button>}
        {dados.podeConvocar && <button type="button" className="btn btn-theme" onClick={() => setNova(true)}><i className="fa fa-calendar-plus me-1" />Marcar reunião</button>}
      </Cabecalho>
      <Painel titulo={`Próximas (${proximas.length})`} icone="fa-calendar-check" corpo={false}>
        <div className="table-responsive"><table className="table table-hover align-middle mb-0"><tbody>
          {!proximas.length && <tr><td className="text-muted text-center py-4">Sem reuniões marcadas.</td></tr>}
          {proximas.map(linha)}
        </tbody></table></div>
      </Painel>
      {outras.length > 0 && (
        <Painel titulo="Anteriores e canceladas" icone="fa-history" corpo={false}>
          <div className="table-responsive"><table className="table table-hover align-middle mb-0"><tbody>{outras.map(linha)}</tbody></table></div>
        </Painel>
      )}
      {nova && <FormReuniao fechar={() => setNova(false)} feito={(r) => { setNova(false); navegar(`/reunioes/${r.id}`) }} />}
    </>
  )
}

function FormReuniao({ inicial, fechar, feito }) {
  const { dados: cand } = useDados('/reunioes/candidatos')
  const [f, setF] = useState(() => inicial
    ? { titulo: inicial.titulo, data: new Date(new Date(inicial.data).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16), duracaoMin: inicial.duracaoMin, local: inicial.local, ordemTrabalhos: inicial.ordemTrabalhos, convocados: inicial.convocados.map((c) => c.id) }
    : { titulo: '', data: '', duracaoMin: 60, local: 'Sala de reuniões do Comando', ordemTrabalhos: '', convocados: [] })
  const [erro, setErro] = useState('')
  const [aGravar, setAGravar] = useState(false)
  const marcar = (id) => setF({ ...f, convocados: f.convocados.includes(id) ? f.convocados.filter((x) => x !== id) : [...f.convocados, id] })
  async function gravar() {
    setAGravar(true)
    setErro('')
    try {
      const corpo = { ...f, data: new Date(f.data).toISOString(), duracaoMin: Number(f.duracaoMin) }
      feito(await api(inicial ? `/reunioes/${inicial.id}` : '/reunioes', { metodo: inicial ? 'PUT' : 'POST', corpo }))
    } catch (e) { setErro(e.message) } finally { setAGravar(false) }
  }
  return (
    <Modal titulo={inicial ? 'Alterar a reunião' : 'Marcar reunião'} aoFechar={fechar} largo
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>Cancelar</button><button type="button" className="btn btn-theme" disabled={aGravar || !f.titulo || !f.data || !f.convocados.length} onClick={gravar}>{inicial ? 'Guardar' : 'Marcar e convocar'}</button></>}>
      {erro && <div className="alert alert-danger">{erro}</div>}
      <div className="row g-3">
        <Campo rotulo="Assunto" col="col-12" obrigatorio><input className="form-control" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: Reunião de coordenação do mês" /></Campo>
        <Campo rotulo="Dia e hora" col="col-md-5" obrigatorio><input type="datetime-local" className="form-control" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo>
        <Campo rotulo="Duração (minutos)" col="col-md-3"><input type="number" min={15} max={600} step={15} className="form-control" value={f.duracaoMin} onChange={(e) => setF({ ...f, duracaoMin: e.target.value })} /></Campo>
        <Campo rotulo="Local" col="col-md-4"><input className="form-control" value={f.local} onChange={(e) => setF({ ...f, local: e.target.value })} /></Campo>
        <Campo rotulo="Ordem de trabalhos" col="col-12"><textarea className="form-control" rows={4} value={f.ordemTrabalhos} onChange={(e) => setF({ ...f, ordemTrabalhos: e.target.value })} placeholder={'1. …\n2. …'} /></Campo>
        <div className="col-12">
          <div className="d-flex align-items-center mb-2">
            <b className="me-auto">Convocados ({f.convocados.length})</b>
            {cand && <button type="button" className="btn btn-xs btn-white" onClick={() => setF({ ...f, convocados: [...new Set([...f.convocados, ...cand.filter((c) => c.chefe).map((c) => c.id)])] })}><i className="fa fa-users me-1" />Todos os chefes</button>}
          </div>
          {!cand ? <Carregando compacta /> : (
            <div className="border rounded" style={{ maxHeight: 280, overflowY: 'auto' }}>
              {cand.map((c) => (
                <label key={c.id} className="d-flex align-items-center gap-2 px-3 py-2 border-bottom m-0">
                  <input type="checkbox" className="form-check-input m-0" checked={f.convocados.includes(c.id)} onChange={() => marcar(c.id)} />
                  <span><b>{c.nome}</b>{c.chefe && <span className="badge bg-light text-dark border ms-1">chefe</span>}<div className="small text-muted">{[c.cargo, c.unidade].filter(Boolean).join(' · ')}</div></span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function Reuniao({ id }) {
  const { avisar } = useSessao()
  const { dados: r, erro, recarregar } = useDados(`/reunioes/${id}`, null, { tempoReal: true })
  const [modo, setModo] = useState(null)
  const [resposta, setResposta] = useState({ resposta: 'presente', observacao: '' })
  const [fim, setFim] = useState({ acta: '', apreciacoes: {}, motivo: '' })
  const [aEnviar, setAEnviar] = useState(false)
  if (erro) return <Erro texto={erro} aoRepetir={recarregar} />
  if (!r) return <Carregando />
  const fazer = async (f, texto) => {
    try { await f(); avisar(texto); setModo(null); recarregar() } catch (e) { avisar(e.message, 'erro') }
  }
  async function juntar(e) {
    const fs = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!fs.length) return
    const fd = new FormData()
    for (const x of fs) fd.append('documentos', x)
    fd.append('assunto', window.prompt('Assunto dos documentos (opcional):') ?? '')
    setAEnviar(true)
    await fazer(() => api(`/reunioes/${r.id}/documentos`, { metodo: 'POST', formulario: fd }), 'Documentos juntos à reunião.')
    setAEnviar(false)
  }
  const marcada = r.estado === 'marcada'
  return (
    <>
      <Cabecalho titulo={r.titulo} subtitulo={`${quando(r.data)} · ${r.local || 'local por indicar'} · ${r.duracaoMin} min`} migalhas={[['Reuniões', '/reunioes'], [r.titulo]]}>
        <button type="button" className="btn btn-white me-2" onClick={() => window.print()}><i className="fa fa-print me-1" />Convocatória</button>
        {r.podeGerir && marcada && <>
          <button type="button" className="btn btn-white me-2" onClick={() => setModo('alterar')}><i className="fa fa-pen me-1" />Alterar</button>
          <button type="button" className="btn btn-white me-2" onClick={() => setModo('cancelar')}><i className="fa fa-ban me-1" />Cancelar</button>
          <button type="button" className="btn btn-theme" onClick={() => setModo('acta')}><i className="fa fa-file-signature me-1" />Registar a acta</button>
        </>}
      </Cabecalho>
      <div className="mb-3"><span className={`badge bg-${COR[r.estado]} me-2`}>{r.estadoNome}</span><span className="small text-muted">Convocada por {r.convocadaPor?.nome}</span></div>
      <div className="row">
        <div className="col-lg-7">
          <Painel titulo="Ordem de trabalhos" icone="fa-list-ol"><div style={{ whiteSpace: 'pre-wrap' }}>{r.ordemTrabalhos || '—'}</div></Painel>
          <Painel titulo={`Documentos para apreciação (${r.documentos.length})`} icone="fa-folder-open"
            acoes={marcada && <label className="btn btn-xs btn-white mb-0"><i className="fa fa-paperclip me-1" />{aEnviar ? 'A enviar…' : 'Juntar documentos'}<input type="file" multiple hidden accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp" onChange={juntar} disabled={aEnviar} /></label>}>
            {!r.documentos.length ? <p className="text-muted mb-0">Ainda não há documentos. Quem foi convocado pode juntar os seus para a reunião os apreciar.</p> : (
              <ul className="list-unstyled mb-0">{r.documentos.map((d) => (
                <li key={d.id} className="d-flex align-items-start gap-2 py-2 border-bottom">
                  <i className="fa fa-file-alt mt-1 text-muted" />
                  <div className="flex-fill">
                    <button type="button" className="btn btn-link p-0 text-start fw-bold" onClick={() => abrirFicheiro(`/reunioes/documentos/${d.id}`, d.nome).catch((e) => avisar(e.message, 'erro'))}>{d.nome}</button>
                    <div className="small text-muted">{[d.assunto, `de ${d.enviadoPor?.nome}`].filter(Boolean).join(' · ')}</div>
                    {d.apreciacao && <div className="small"><b>Decisão:</b> {d.apreciacao}</div>}
                  </div>
                  {marcada && <button type="button" className="btn btn-xs btn-white" onClick={() => fazer(() => api(`/reunioes/documentos/${d.id}`, { metodo: 'DELETE' }), 'Documento retirado.')} title="Retirar"><i className="fa fa-times" /></button>}
                </li>
              ))}</ul>
            )}
          </Painel>
          {r.estado !== 'marcada' && <Painel titulo={r.estado === 'cancelada' ? 'Cancelamento' : 'Acta'} icone="fa-file-signature"><div style={{ whiteSpace: 'pre-wrap' }}>{r.acta}</div></Painel>}
        </div>
        <div className="col-lg-5">
          {r.minhaResposta && marcada && (
            <Painel titulo="A minha resposta" icone="fa-reply">
              {r.minhaResposta !== 'pendente' && <p className="small mb-2">Respondeu: <b>{RESPOSTAS[r.minhaResposta]}</b>. Pode mudar.</p>}
              <div className="btn-group w-100 mb-2">{[['presente', 'Estarei presente'], ['ausente', 'Não posso'], ['representado', 'Representado']].map(([k, t]) => <button key={k} type="button" className={`btn btn-sm ${resposta.resposta === k ? 'btn-dark' : 'btn-white'}`} onClick={() => setResposta({ ...resposta, resposta: k })}>{t}</button>)}</div>
              {resposta.resposta !== 'presente' && <input className="form-control form-control-sm mb-2" placeholder={resposta.resposta === 'ausente' ? 'Motivo' : 'Quem o representa (posto e nome)'} value={resposta.observacao} onChange={(e) => setResposta({ ...resposta, observacao: e.target.value })} />}
              <button type="button" className="btn btn-sm btn-theme w-100" onClick={() => fazer(() => api(`/reunioes/${r.id}/responder`, { metodo: 'POST', corpo: resposta }), 'Resposta enviada.')}>Responder</button>
            </Painel>
          )}
          <Painel titulo={`Convocados (${r.convocados.length})`} icone="fa-users" corpo={false}>
            <ul className="list-group list-group-flush">{r.convocados.map((c) => (
              <li key={c.id} className="list-group-item d-flex align-items-start gap-2">
                <div className="flex-fill"><b>{c.nome}</b><div className="small text-muted">{c.cargo}</div>{c.observacao && <div className="small">{c.observacao}</div>}</div>
                <span className={`badge bg-${COR_RESP[c.resposta]}`}>{c.respostaNome}</span>
              </li>
            ))}</ul>
          </Painel>
          <Link to="/reunioes" className="btn btn-white"><i className="fa fa-arrow-left me-1" />Todas as reuniões</Link>
        </div>
      </div>
      {modo === 'alterar' && <FormReuniao inicial={r} fechar={() => setModo(null)} feito={() => { setModo(null); avisar('Reunião alterada: os convocados vêem a mudança.'); recarregar() }} />}
      {modo === 'cancelar' && (
        <Modal titulo="Cancelar a reunião" aoFechar={() => setModo(null)} rodape={<button type="button" className="btn btn-danger" disabled={!fim.motivo.trim()} onClick={() => fazer(() => api(`/reunioes/${r.id}/cancelar`, { metodo: 'POST', corpo: { motivo: fim.motivo } }), 'Reunião cancelada.')}>Cancelar a reunião</button>}>
          <Campo rotulo="Motivo" col="col-12"><textarea className="form-control" rows={3} value={fim.motivo} onChange={(e) => setFim({ ...fim, motivo: e.target.value })} /></Campo>
        </Modal>
      )}
      {modo === 'acta' && (
        <Modal titulo="Acta da reunião" aoFechar={() => setModo(null)} largo rodape={<button type="button" className="btn btn-theme" disabled={!fim.acta.trim()} onClick={() => fazer(() => api(`/reunioes/${r.id}/concluir`, { metodo: 'POST', corpo: { acta: fim.acta, apreciacoes: fim.apreciacoes } }), 'Acta registada.')}>Registar a acta</button>}>
          <Campo rotulo="O que se tratou e decidiu" col="col-12"><textarea className="form-control" rows={8} value={fim.acta} onChange={(e) => setFim({ ...fim, acta: e.target.value })} /></Campo>
          {r.documentos.map((d) => (
            <Campo key={d.id} rotulo={`Decisão sobre «${d.nome}»`} col="col-12"><input className="form-control" value={fim.apreciacoes[d.id] ?? ''} onChange={(e) => setFim({ ...fim, apreciacoes: { ...fim.apreciacoes, [d.id]: e.target.value } })} placeholder="Ex.: Aprovado · Aprovado com alterações · Para rever" /></Campo>
          ))}
        </Modal>
      )}
    </>
  )
}
