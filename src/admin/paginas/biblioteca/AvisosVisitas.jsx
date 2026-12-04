import { useEffect, useState } from 'react'
import { api } from '../../api'
import { Janela } from '../../componentes/Ui'
import { desligarAvisos, eIphone, estadoAvisos, ligarAvisos } from '../../avisosAparelho'
import { t as tx } from '../../../i18n/linguas'

/*
  Avisos dos pedidos de visita, mesmo com o sistema fechado: cada pessoa liga os avisos neste aparelho (telemóvel ou
  computador) e a biblioteca escolhe os e-mails que recebem cada pedido novo.
*/
const TEXTOS = {
  ligado: { cor: 'success', icone: 'fa-bell', texto: 'Ligados neste aparelho' },
  desligado: { cor: 'secondary', icone: 'fa-bell-slash', texto: 'Desligados neste aparelho' },
  bloqueado: { cor: 'danger', icone: 'fa-ban', texto: 'Bloqueados pelo navegador' },
  indisponivel: { cor: 'secondary', icone: 'fa-bell-slash', texto: 'Este aparelho não recebe avisos' },
}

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
  const [estado, setEstado] = useState(null)
  const [servidor, setServidor] = useState(null)
  const [emails, setEmails] = useState('')
  const [msg, setMsg] = useState(null)
  const [aFazer, setAFazer] = useState(false)

  useEffect(() => {
    estadoAvisos().then(setEstado).catch(() => setEstado('indisponivel'))
    api('/avisos').then(setServidor).catch(() => setServidor({ disponivel: false }))
    api('/biblioteca/agendamentos/avisos').then((r) => setEmails(r.emails.join(', '))).catch(() => {})
  }, [])

  const fazer = async (f, ok) => {
    setAFazer(true)
    setMsg(null)
    try {
      const r = await f()
      if (ok) setMsg({ tipo: 'success', texto: ok(r) })
    } catch (e) {
      setMsg({ tipo: 'danger', texto: e.message })
    } finally {
      setAFazer(false)
    }
  }
  const ligar = () => fazer(async () => { const e = await ligarAvisos(); setEstado(e); return e }, (e) => (e === 'ligado' ? tx('Avisos ligados. Este aparelho recebe cada pedido novo, mesmo com o sistema fechado.') : tx('O navegador não deu autorização.')))
  const desligar = () => fazer(async () => setEstado(await desligarAvisos()), () => tx('Avisos desligados neste aparelho.'))
  const experimentar = () => fazer(() => api('/avisos/experimentar', { metodo: 'POST' }), (r) => (r.enviados ? tx('Aviso de experiência enviado: deve aparecer dentro de segundos.') : tx('Nenhum aparelho recebeu. Desligue e volte a ligar os avisos.')))
  const guardarEmails = () => fazer(async () => {
    const r = await api('/biblioteca/agendamentos/avisos', { metodo: 'PUT', corpo: { emails: emails.split(/[,;\s]+/).filter(Boolean) } })
    setEmails(r.emails.join(', '))
    return r
  }, (r) => (r.emails.length ? tx('Guardado: os pedidos novos vão para {0}.', { 0: r.emails.join(', ') }) : tx('Guardado: os pedidos novos vão para as contas da biblioteca.')))

  const e = TEXTOS[estado] ?? null
  return (
    <Janela titulo={<><i className="fa fa-bell me-2" />{tx('Avisos dos pedidos de visita')}</>} onFechar={onFechar} rodape={<button type="button" className="btn btn-white" onClick={onFechar}>{tx('Fechar')}</button>}>
      <p className="text-muted">{tx('Quando um visitante pede uma visita no site, a biblioteca é avisada logo, mesmo que ninguém tenha o sistema aberto.')}</p>
      {msg && <div className={`alert alert-${msg.tipo} py-2`}>{msg.texto}</div>}

      <h6 className="fw-bold"><i className="fa fa-mobile-alt me-2" />{tx('Neste aparelho (telemóvel ou computador)')}</h6>
      {e && <p className="mb-2"><span className={`badge bg-${e.cor}`}><i className={`fa ${e.icone} me-1`} />{tx(e.texto)}</span></p>}
      {servidor && !servidor.disponivel && <div className="alert alert-light border small">{tx('Este servidor não envia avisos para os aparelhos.')}</div>}
      {estado === 'indisponivel' && <div className="alert alert-light border small">{eIphone() ? tx('No iPhone, instale primeiro o sistema no ecrã principal (Partilhar › Adicionar ao ecrã principal) e abra-o por esse ícone.') : tx('Abra o sistema pelo endereço seguro (https) num navegador recente: Chrome, Edge, Firefox ou Safari.')}</div>}
      {estado === 'bloqueado' && <div className="alert alert-light border small">{tx('O navegador bloqueou os avisos deste sistema. Abra as definições do site no navegador (o cadeado ao lado do endereço) e permita as notificações.')}</div>}
      <div className="d-flex flex-wrap gap-2 mb-1">
        {estado === 'desligado' && <button type="button" className="btn btn-theme" disabled={aFazer || servidor?.disponivel === false} onClick={ligar}><i className="fa fa-bell me-1" />{tx('Ligar avisos neste aparelho')}</button>}
        {estado === 'ligado' && <>
          <button type="button" className="btn btn-white" disabled={aFazer} onClick={experimentar}><i className="fa fa-paper-plane me-1" />{tx('Experimentar')}</button>
          <button type="button" className="btn btn-white" disabled={aFazer} onClick={desligar}><i className="fa fa-bell-slash me-1" />{tx('Desligar')}</button>
        </>}
      </div>
      {servidor?.aparelhos > 0 && <p className="small text-muted">{tx('A sua conta tem os avisos ligados em {0} aparelho(s).', { 0: servidor.aparelhos })}</p>}

      <hr />
      <h6 className="fw-bold"><i className="fa fa-envelope me-2" />{tx('Por e-mail')}</h6>
      {servidor && !servidor.email && <div className="alert alert-light border small">{tx('O servidor ainda não tem o correio configurado (SMTP): os e-mails só saem depois de o configurar.')}</div>}
      <label className="form-label" htmlFor="av-emails">{tx('Endereços que recebem cada pedido novo')}</label>
      <input id="av-emails" className="form-control" value={emails} disabled={!gere} onChange={(x) => setEmails(x.target.value)} placeholder="biblioteca@esg.ao" />
      <div className="form-text">{tx('Até 5, separados por vírgulas. Vazio: vão para as contas da biblioteca.')}</div>
      {gere && <button type="button" className="btn btn-theme mt-2" disabled={aFazer} onClick={guardarEmails}><i className="fa fa-save me-1" />{tx('Guardar e-mails')}</button>}
    </Janela>
  )
}
