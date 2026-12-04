import { useEffect, useState } from 'react'
import { api as apiPainel } from '../api'
import { Janela } from './Ui'
import { desligarAvisos, eIphone, estadoAvisos, ligarAvisos } from '../avisosAparelho'
import { t as tx } from '../../i18n/linguas'

/*
  Avisos neste aparelho (telemóvel ou computador), mesmo com o sistema fechado: ligar, experimentar e desligar.
  Serve em todos os sistemas (o Pessoal passa a sua função de pedidos em «api»).
*/
const TEXTOS = {
  ligado: { cor: 'success', icone: 'fa-bell', texto: 'Ligados neste aparelho' },
  desligado: { cor: 'secondary', icone: 'fa-bell-slash', texto: 'Desligados neste aparelho' },
  bloqueado: { cor: 'danger', icone: 'fa-ban', texto: 'Bloqueados pelo navegador' },
  indisponivel: { cor: 'secondary', icone: 'fa-bell-slash', texto: 'Este aparelho não recebe avisos' },
}

export function ParteAparelho({ api = apiPainel }) {
  const [estado, setEstado] = useState(null)
  const [servidor, setServidor] = useState(null)
  const [msg, setMsg] = useState(null)
  const [aFazer, setAFazer] = useState(false)
  const recarregar = () => api('/avisos').then(setServidor).catch(() => setServidor({ disponivel: false }))
  useEffect(() => {
    estadoAvisos().then(setEstado).catch(() => setEstado('indisponivel'))
    api('/avisos').then(setServidor).catch(() => setServidor({ disponivel: false }))
  }, [api])
  const fazer = async (f, ok) => {
    setAFazer(true)
    setMsg(null)
    try {
      const r = await f()
      if (ok) setMsg({ tipo: 'success', texto: ok(r) })
      recarregar()
    } catch (e) {
      setMsg({ tipo: 'danger', texto: e.message })
    } finally {
      setAFazer(false)
    }
  }
  const ligar = () => fazer(async () => { const e = await ligarAvisos(api); setEstado(e); return e }, (e) => (e === 'ligado' ? tx('Avisos ligados: este aparelho recebe-os mesmo com o sistema fechado.') : tx('O navegador não deu autorização.')))
  const desligar = () => fazer(async () => setEstado(await desligarAvisos(api)), () => tx('Avisos desligados neste aparelho.'))
  const experimentar = () => fazer(() => api('/avisos/experimentar', { metodo: 'POST' }), (r) => (r.enviados ? tx('Aviso de experiência enviado: deve aparecer dentro de segundos.') : tx('Nenhum aparelho recebeu. Desligue e volte a ligar os avisos.')))
  const e = TEXTOS[estado] ?? null
  return (
    <>
      <h6 className="fw-bold"><i className="fa fa-mobile-alt me-2" />{tx('Neste aparelho (telemóvel ou computador)')}</h6>
      {msg && <div className={`alert alert-${msg.tipo} py-2`}>{msg.texto}</div>}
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
      {servidor?.aparelhos > 0 && <p className="small text-muted mb-0">{tx('A sua conta tem os avisos ligados em {0} aparelho(s).', { 0: servidor.aparelhos })}</p>}
    </>
  )
}

// a janela aberta pelo menu da conta: o que este sistema avisa e o aparelho
export default function JanelaAvisosAparelho({ api = apiPainel, explicacao, onFechar }) {
  return (
    <Janela titulo={<><i className="fa fa-bell me-2" />{tx('Avisos neste aparelho')}</>} onFechar={onFechar} rodape={<button type="button" className="btn btn-white" onClick={onFechar}>{tx('Fechar')}</button>}>
      <p className="text-muted">{explicacao ?? tx('Receba no telemóvel ou no computador o que precisa da sua atenção (pedidos novos, decisões por tomar, prazos), mesmo com o sistema fechado.')}</p>
      <ParteAparelho api={api} />
    </Janela>
  )
}
