import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { CabecalhoPagina, Carregando, Erro, Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { ESTADOS, daEquipa } from './comum'

/*
  A página inicial do Sistema da Revista: quantos textos há em cada fase do circuito e o que espera por quem entra
  (os directores: as decisões; os avaliadores: os pareceres).
*/
export default function PainelRevista() {
  const { pode, utilizador } = useSessao()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api('/revista/resumo').then(setD).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  const equipa = daEquipa(pode)
  const fases = ['recebida', 'em_avaliacao', 'em_decisao', 'correcoes', 'aceite', 'recusada']
  return (
    <>
      <CabecalhoPagina titulo={tx('Revista')} subtitulo={tx('Bem-vindo, {0}', { 0: utilizador?.nome ?? '' })} />
      {(d.porDecidir > 0 || d.minhasAvaliacoes > 0) && (
        <div className="row g-3 mb-3">
          {d.porDecidir > 0 && (
            <div className="col-md-6"><Link to="/revista/textos?estado=em_decisao" className="alert alert-warning d-flex align-items-center gap-3 mb-0 text-decoration-none">
              <i className="fa fa-gavel fa-2x" /><div><b className="d-block fs-5">{tx('{0} texto(s) à espera da sua decisão', { 0: d.porDecidir })}</b>{tx('Aprovar, pedir correcções ou recusar.')}</div>
            </Link></div>
          )}
          {d.minhasAvaliacoes > 0 && (
            <div className="col-md-6"><Link to="/revista/avaliacoes" className="alert alert-info d-flex align-items-center gap-3 mb-0 text-decoration-none">
              <i className="fa fa-clipboard-check fa-2x" /><div><b className="d-block fs-5">{tx('{0} avaliação(ões) por entregar', { 0: d.minhasAvaliacoes })}</b>{tx('Os textos que lhe pediram para avaliar.')}</div>
            </Link></div>
          )}
        </div>
      )}
      {equipa && (
        <Painel titulo={tx('O circuito dos textos')}>
          <div className="row g-3">
            {fases.map((k) => (
              <div key={k} className="col-xl-2 col-md-4 col-6">
                <Link to={`/revista/textos?estado=${k}`} className="d-block border rounded p-3 text-decoration-none text-body h-100">
                  <span className={`badge ${ESTADOS[k][1]} mb-2`}>{ESTADOS[k][0]}</span>
                  <div className="fs-2 fw-bold">{d.contagem[k] ?? 0}</div>
                </Link>
              </div>
            ))}
          </div>
          <p className="small text-muted mt-3 mb-0">{tx('As instituições enviam os textos no site da Escola (Revista › Enviar um texto) ou por e-mail: a secretaria regista-os em «Textos». Os avaliadores dão o parecer às cegas; o texto só é aceite com o «sim» de todos os directores.')}</p>
        </Painel>
      )}
    </>
  )
}
