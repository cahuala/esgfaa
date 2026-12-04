import { useEffect, useState } from 'react'
import { api } from '../../api'
import { Janela } from '../../componentes/Ui'
import { estadoAvisos } from '../../avisosAparelho'
import { ParteAparelho } from '../../componentes/AvisosAparelho'
import { t as tx } from '../../../i18n/linguas'

/*
  Avisos dos pedidos de visita, mesmo com o sistema fechado: cada pessoa liga os avisos neste aparelho (telemóvel ou
  computador) e a biblioteca escolhe os e-mails que recebem cada pedido novo.
*/
// o botão do cabeçalho mostra o estado deste aparelho
export function BotaoAvisos({ onAbrir }) {
  const [estado, setEstado] = useState(null)
  useEffect(() => { estadoAvisos().then(setEstado).catch(() => setEstado('indisponivel')) }, [])
  const ligado = estado === 'ligado'
  return (
    <button type="button" className={`btn ${ligado ? 'btn-white' : 'btn-warning'}`} onClick={onAbrir} title={tx('Avisos dos pedidos novos, mesmo com o sistema fechado')}>
      <i className={`fa ${ligado ? 'fa-bell text-success' : 'fa-bell'} me-1`} />{ligado ? tx('Avisos ligados') : tx('Ligar avisos')}
    </button>
  )
}

export default function AvisosVisitas({ gere, onFechar }) {
  const [servidor, setServidor] = useState(null)
  const [emails, setEmails] = useState('')
  const [msg, setMsg] = useState(null)
  const [aFazer, setAFazer] = useState(false)

  useEffect(() => {
    api('/avisos').then(setServidor).catch(() => setServidor({ disponivel: false }))
    api('/biblioteca/agendamentos/avisos').then((r) => setEmails(r.emails.join(', '))).catch(() => {})
  }, [])

  const guardarEmails = async () => {
    setAFazer(true)
    setMsg(null)
    try {
      const r = await api('/biblioteca/agendamentos/avisos', { metodo: 'PUT', corpo: { emails: emails.split(/[,;\s]+/).filter(Boolean) } })
      setEmails(r.emails.join(', '))
      setMsg({ tipo: 'success', texto: r.emails.length ? tx('Guardado: os pedidos novos vão para {0}.', { 0: r.emails.join(', ') }) : tx('Guardado: os pedidos novos vão para as contas da biblioteca.') })
    } catch (e) {
      setMsg({ tipo: 'danger', texto: e.message })
    } finally {
      setAFazer(false)
    }
  }

  return (
    <Janela titulo={<><i className="fa fa-bell me-2" />{tx('Avisos dos pedidos de visita')}</>} onFechar={onFechar} rodape={<button type="button" className="btn btn-white" onClick={onFechar}>{tx('Fechar')}</button>}>
      <p className="text-muted">{tx('Quando um visitante pede uma visita no site, a biblioteca é avisada logo, mesmo que ninguém tenha o sistema aberto.')}</p>
      <ParteAparelho api={api} />
      <hr />
      <h6 className="fw-bold"><i className="fa fa-envelope me-2" />{tx('Por e-mail')}</h6>
      {msg && <div className={`alert alert-${msg.tipo} py-2`}>{msg.texto}</div>}
      {servidor && !servidor.email && <div className="alert alert-light border small">{tx('O servidor ainda não tem o correio configurado (SMTP): os e-mails só saem depois de o configurar.')}</div>}
      <label className="form-label" htmlFor="av-emails">{tx('Endereços que recebem cada pedido novo')}</label>
      <input id="av-emails" className="form-control" value={emails} disabled={!gere} onChange={(x) => setEmails(x.target.value)} placeholder="biblioteca@esg.ao" />
      <div className="form-text">{tx('Até 5, separados por vírgulas. Vazio: vão para as contas da biblioteca.')}</div>
      {gere && <button type="button" className="btn btn-theme mt-2" disabled={aFazer} onClick={guardarEmails}><i className="fa fa-save me-1" />{tx('Guardar e-mails')}</button>}
    </Janela>
  )
}
