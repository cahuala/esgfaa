import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSessao } from '../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Painel } from '../componentes/Ui'
import { t as tx } from '../../i18n/linguas'

/*
  O correio do sistema (SMTP): se está configurado e um e-mail de experiência. Sem ele nenhum e-mail sai (os avisos
  ao Comandante, as respostas aos visitantes da biblioteca, as notificações do portal por e-mail). Configura-se no
  servidor, com CONFIGURAR-CORREIO (escreve-o em todos os sistemas de uma vez).
*/
export default function Correio() {
  const { utilizador } = useSessao()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [para, setPara] = useState(utilizador?.email ?? '')
  const [aEnviar, setAEnviar] = useState(false)
  const [aviso, setAviso] = useState(null)
  useEffect(() => { api('/correio').then(setD).catch((e) => setErro(e.message)) }, [])
  const experimentar = async (e) => {
    e.preventDefault()
    setAEnviar(true)
    try {
      await api('/correio/experimentar', { metodo: 'POST', corpo: { para: para.trim() } })
      setAviso({ texto: tx('E-mail de experiência enviado para {0}: veja a caixa de correio (e o lixo electrónico).', { 0: para.trim() }) })
    } catch (x) {
      setAviso({ tipo: 'erro', texto: x.message })
    } finally {
      setAEnviar(false)
    }
  }
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  return (
    <>
      <CabecalhoPagina titulo={tx('Correio')} subtitulo={tx('os e-mails que o sistema envia')} migalhas={[{ rotulo: tx('Segurança') }, { rotulo: tx('Correio') }]} />
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <div className="row">
        <div className="col-xl-6">
          <Painel titulo={tx('Estado')}>
            {d.configurado
              ? <p className="mb-2 text-success"><i className="fa fa-check-circle me-1" />{tx('Configurado: os e-mails saem pelo servidor {0}.', { 0: d.servidor })}</p>
              : <p className="mb-2 text-danger"><i className="fa fa-times-circle me-1" />{tx('Não configurado: nenhum e-mail sai deste sistema.')}</p>}
            <p className="small mb-0"><b>{tx('Remetente:')}</b> {d.remetente || '—'}</p>
          </Painel>
          <Painel titulo={tx('Enviar um e-mail de experiência')}>
            <form onSubmit={experimentar}>
              <label className="form-label" htmlFor="correio-para">{tx('Para')}</label>
              <input id="correio-para" type="email" required className="form-control" value={para} onChange={(e) => setPara(e.target.value)} />
              <button type="submit" className="btn btn-theme mt-2" disabled={!d.configurado || aEnviar}><i className={`fa ${aEnviar ? 'fa-spinner fa-spin' : 'fa-paper-plane'} me-1`} />{tx('Enviar')}</button>
            </form>
          </Painel>
        </div>
        <div className="col-xl-6">
          <Painel titulo={tx('Como se configura')}>
            <ol className="mb-2">
              <li>{tx('Peça ao responsável pelo correio da Escola: o servidor (ex.: mail.esg.emfaa.gov.ao), a porta (465 ou 587) e uma conta com palavra-passe para o sistema enviar.')}</li>
              <li>{tx('No servidor, no pendrive da instalação, dê duplo clique em CONFIGURAR-CORREIO-WINDOWS e responda às perguntas: fica configurado em todos os sistemas de uma vez (Gestão Escolar, Gestão do Site, Biblioteca, Comandante, Cibersegurança).')}</li>
              <li>{tx('Volte a esta página e envie um e-mail de experiência.')}</li>
            </ol>
            <p className="small text-muted mb-0">{tx('Sem correio: os avisos ao Comandante, as respostas aos visitantes da biblioteca, as contas novas dos docentes e as notificações do portal por e-mail não saem (os avisos no telemóvel e no portal continuam).')}</p>
          </Painel>
        </div>
      </div>
    </>
  )
}
