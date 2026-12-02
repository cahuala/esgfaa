import { useEffect } from 'react'
import { t as tx } from '../../../i18n/linguas'

/*
  O envio dos textos e o acompanhamento fazem-se no site da Escola (/Revista/enviar e /Revista/acompanhar), não no
  Sistema da Revista: quem abrir os endereços antigos do sistema (/#/enviar, /#/estado) vai para lá.
*/
const SITE = (caminho) => `${window.location.origin}${caminho}`

function IrParaSite({ caminho }) {
  useEffect(() => { window.location.replace(SITE(caminho)) }, [caminho])
  return <p style={{ padding: 32, font: '16px system-ui, sans-serif' }}>{tx('A abrir a página da revista no site da Escola…')} <a href={SITE(caminho)}>{SITE(caminho)}</a></p>
}

export const EnviarTexto = () => <IrParaSite caminho="/Revista/enviar" />
export const EstadoTexto = () => <IrParaSite caminho="/Revista/acompanhar" />
