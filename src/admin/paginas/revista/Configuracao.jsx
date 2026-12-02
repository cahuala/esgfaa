import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS } from './comum'

/*
  A configuração da revista, para preencher quando houver os dados: o nome, o endereço, o ISSN, a periodicidade,
  as línguas, as normas para os autores, o e-mail da revista (envio — SMTP; leitura dos artigos que chegam — IMAP)
  e os directores que têm de aprovar cada texto. As palavras-passe guardam-se cifradas e nunca voltam ao ecrã.
*/
export default function Configuracao() {
  const gere = useSessao().pode('revista.gerir')
  const [c, setC] = useState(null)
  const [f, setF] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [ensaio, setEnsaio] = useState('')
  const aplicar = (r) => { setC(r); setF({ ...r, email: { ...r.email, smtpSenha: '', imapSenha: '' } }) }
  useEffect(() => { api('/revista/configuracao').then(aplicar).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!f) return <Carregando />
  const campo = (k) => ({ value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  const mail = (k) => ({ value: f.email[k] ?? '', onChange: (e) => setF({ ...f, email: { ...f.email, [k]: e.target.value } }) })
  async function guardar() {
    const { smtpSenha, imapSenha, ...email } = f.email
    const corpo = { ...f, email: { ...email, ...(smtpSenha ? { smtpSenha } : {}), ...(imapSenha ? { imapSenha } : {}) } }
    for (const k of ['directores', 'tipos', 'estados', 'todasLinguas', 'emailLigado']) delete corpo[k]
    try { aplicar(await api('/revista/configuracao', { metodo: 'PUT', corpo })); setAviso({ texto: tx('Configuração guardada.') }) } catch (e) { setAviso({ tipo: 'erro', texto: e.message }) }
  }
  const testar = () => api('/revista/configuracao/testar-email', { metodo: 'POST', corpo: { para: ensaio } })
    .then(() => setAviso({ texto: tx('E-mail de ensaio enviado para {0}. Veja a caixa de entrada.', { 0: ensaio }) })).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))
  const r = (id, rotulo, props, ajuda) => (
    <div className="mb-2"><label className="form-label small fw-bold" htmlFor={id}>{rotulo}</label><input id={id} className="form-control" {...props} />{ajuda && <div className="form-text">{ajuda}</div>}</div>
  )
  return (
    <>
      <CabecalhoPagina titulo={tx('Configuração da revista')} subtitulo={tx('o nome, o endereço, o e-mail e os directores')}>
        {gere && <button type="button" className="btn btn-theme" onClick={guardar}><i className="fa fa-save me-1" />{tx('Guardar')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <fieldset disabled={!gere}>
        <div className="row">
          <div className="col-xl-6">
            <Painel titulo={tx('A revista')}>
              {r('cf-nome', tx('Nome oficial'), campo('nome'))}
              {r('cf-sub', tx('Subtítulo (lema)'), campo('subtitulo'))}
              {r('cf-ed', tx('Edição'), campo('edicao'), tx('Ex.: Edição Angola — Rússia'))}
              {r('cf-end', tx('Endereço da revista na internet'), { ...campo('endereco'), placeholder: 'https://revista.…' }, tx('Ainda por definir: preencha quando houver o endereço.'))}
              <div className="row">
                <div className="col-6">{r('cf-issn', 'ISSN', { ...campo('issn'), placeholder: '0000-0000' })}</div>
                <div className="col-6 mb-2"><label className="form-label small fw-bold" htmlFor="cf-per">{tx('Periodicidade')}</label>
                  <select id="cf-per" className="form-select" {...campo('periodicidade')}>{['mensal', 'trimestral', 'quadrimestral', 'semestral', 'anual'].map((p) => <option key={p} value={p}>{tx(p.charAt(0).toUpperCase() + p.slice(1))}</option>)}</select></div>
              </div>
              <label className="form-label small fw-bold">{tx('Línguas de cada número')}</label>
              <div className="d-flex flex-wrap gap-3 mb-2">{Object.entries(LINGUAS).map(([k, n]) => (
                <label key={k} className="form-check"><input type="checkbox" className="form-check-input" disabled={k === 'pt'} checked={f.linguas.includes(k)} onChange={(e) => setF({ ...f, linguas: e.target.checked ? [...f.linguas, k] : f.linguas.filter((x) => x !== k) })} /> <span className="form-check-label">{n}</span></label>
              ))}</div>
              <label className="form-label small fw-bold" htmlFor="cf-normas">{tx('Normas para os autores (aparecem na página de envio)')}</label>
              <textarea id="cf-normas" rows={5} className="form-control" {...campo('normas')} />
            </Painel>
            <Painel titulo={tx('Avaliação e decisão')}>
              <label className="form-label small fw-bold">{tx('Directores que têm de aprovar cada texto')}</label>
              {c.directores.length === 0 ? <div className="alert alert-warning py-2 small">{tx('Ainda não há contas com o papel «Director da Revista». Crie-as em Utilizadores (o Comandante da Escola e o Assessor da Cooperação Russa).')}</div> : (
                <div className="mb-2">{c.directores.map((d) => (
                  <label key={d.id} className="form-check"><input type="checkbox" className="form-check-input" checked={f.aprovadores.includes(d.id)} onChange={(e) => setF({ ...f, aprovadores: e.target.checked ? [...f.aprovadores, d.id] : f.aprovadores.filter((x) => x !== d.id) })} /> <span className="form-check-label">{d.nome} <span className="text-muted small">{d.email}</span></span></label>
                ))}</div>
              )}
              <div className="form-text mb-2">{f.aprovadores.length ? tx('Um texto só é aceite quando todos os escolhidos aprovarem.') : tx('Sem nenhum escolhido, basta a aprovação de um director.')}</div>
              <div className="row">
                <div className="col-6">{r('cf-aval', tx('Avaliadores por texto'), { ...campo('avaliadoresPorTexto'), type: 'number', min: 1, max: 5 })}</div>
                <div className="col-6">{r('cf-prazo', tx('Prazo da avaliação (dias)'), { ...campo('prazoAvaliacaoDias'), type: 'number', min: 3, max: 120 })}</div>
              </div>
            </Painel>
          </div>
          <div className="col-xl-6">
            <Painel titulo={tx('E-mail da revista')}>
              <div className={`alert py-2 small ${c.emailLigado ? 'alert-success' : 'alert-secondary'}`}><i className={`fa ${c.emailLigado ? 'fa-check-circle' : 'fa-info-circle'} me-1`} />{c.emailLigado ? tx('O envio de e-mails está configurado: os autores, os avaliadores e os directores recebem os avisos.') : tx('Ainda sem e-mail: preencha quando a conta da revista existir. Até lá, os avisos não saem.')}</div>
              {r('cf-rem', tx('E-mail da revista (remetente)'), { ...mail('remetente'), type: 'email', placeholder: 'revista@…' })}
              <h6 className="mt-3">{tx('Envio (SMTP)')}</h6>
              <div className="row">
                <div className="col-8">{r('cf-smtp', tx('Servidor'), { ...mail('smtpServidor'), placeholder: 'smtp.…' })}</div>
                <div className="col-4">{r('cf-smtpp', tx('Porta'), { ...mail('smtpPorta'), type: 'number' })}</div>
              </div>
              <label className="form-check mb-2"><input type="checkbox" className="form-check-input" checked={Boolean(f.email.smtpSeguro)} onChange={(e) => setF({ ...f, email: { ...f.email, smtpSeguro: e.target.checked } })} /> <span className="form-check-label small">{tx('Ligação segura desde o início (SSL, normalmente a porta 465)')}</span></label>
              {r('cf-smtpu', tx('Utilizador'), mail('smtpUtilizador'))}
              {r('cf-smtps', tx('Palavra-passe'), { ...mail('smtpSenha'), type: 'password', autoComplete: 'new-password', placeholder: c.email.smtpSenhaDefinida ? tx('(guardada — escreva só para a mudar)') : '' })}
              <h6 className="mt-3">{tx('Leitura dos artigos que chegam por e-mail (IMAP)')}</h6>
              <div className="row">
                <div className="col-8">{r('cf-imap', tx('Servidor'), { ...mail('imapServidor'), placeholder: 'imap.…' })}</div>
                <div className="col-4">{r('cf-imapp', tx('Porta'), { ...mail('imapPorta'), type: 'number' })}</div>
              </div>
              {r('cf-imapu', tx('Utilizador'), mail('imapUtilizador'))}
              {r('cf-imaps', tx('Palavra-passe'), { ...mail('imapSenha'), type: 'password', autoComplete: 'new-password', placeholder: c.email.imapSenhaDefinida ? tx('(guardada — escreva só para a mudar)') : '' })}
              <div className="form-text mb-3">{tx('A leitura automática da caixa da revista liga-se numa fase seguinte; até lá, a secretaria regista em «Textos» os artigos que chegam por e-mail.')}</div>
              <div className="d-flex gap-2 align-items-end border-top pt-3">
                <div className="flex-grow-1"><label className="form-label small fw-bold" htmlFor="cf-ens">{tx('Enviar um e-mail de ensaio para')}</label><input id="cf-ens" type="email" className="form-control" value={ensaio} onChange={(e) => setEnsaio(e.target.value)} /></div>
                <button type="button" className="btn btn-white" disabled={!ensaio} onClick={testar}><i className="fa fa-paper-plane me-1" />{tx('Testar')}</button>
              </div>
              <div className="form-text">{tx('Guarde primeiro a configuração.')}</div>
            </Painel>
          </div>
        </div>
      </fieldset>
    </>
  )
}
