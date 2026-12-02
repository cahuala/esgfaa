import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Carregando, Erro } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { ESTADOS, LINGUAS, daEquipa, mesAno } from './comum'
import './revista.css'

/*
  O painel editorial da Revista da Escola Superior de Guerra (edição Angola — Rússia): o que espera por quem entra
  (as decisões dos directores, os pareceres dos avaliadores), os números do ano (textos, aceitação, tempo até à
  decisão, avaliações em atraso), o circuito dos textos por fase, os últimos textos, as línguas, as instituições
  e os números da revista. Tudo leva à lista correspondente.
*/
const FASES = ['recebida', 'em_avaliacao', 'em_decisao', 'correcoes', 'aceite', 'recusada']
const data = (v) => (v ? new Date(v).toLocaleDateString('pt-PT') : '')

export default function PainelRevista() {
  const { pode, utilizador } = useSessao()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api('/revista/resumo').then(setD).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  const equipa = daEquipa(pode)
  const maxLingua = Math.max(1, ...(d.porLingua ?? []).map(([, n]) => n))
  const maxInst = Math.max(1, ...(d.porInstituicao ?? []).map(([, n]) => n))
  return (
    <div className="rv-painel">
      <header className="rv-mancha">
        <div>
          <span className="rv-mancha-sobre">{tx('Redacção')} · <span lang="ru">Редакция</span></span>
          <h1>{tx('Revista da Escola Superior de Guerra')}</h1>
          <p>{tx('Edição Angola — Rússia')} · <span lang="ru">Издание Ангола — Россия</span> · {tx('Estratégia · Segurança · Defesa')}</p>
        </div>
        <div className="rv-mancha-ola">{tx('Bem-vindo, {0}', { 0: utilizador?.nome ?? '' })}</div>
      </header>

      {(d.porDecidir > 0 || d.minhasAvaliacoes > 0) && (
        <div className="rv-espera">
          {d.porDecidir > 0 && <Link to="/revista/textos?estado=em_decisao" className="rv-espera-item rv-decidir"><i className="fa fa-gavel" /><div><b>{tx('{0} texto(s) à espera da sua decisão', { 0: d.porDecidir })}</b><span>{tx('Aprovar, pedir correcções ou recusar.')}</span></div></Link>}
          {d.minhasAvaliacoes > 0 && <Link to="/revista/avaliacoes" className="rv-espera-item rv-avaliar"><i className="fa fa-clipboard-check" /><div><b>{tx('{0} avaliação(ões) por entregar', { 0: d.minhasAvaliacoes })}</b><span>{tx('Os textos que lhe pediram para avaliar (às cegas).')}</span></div></Link>}
        </div>
      )}

      {equipa && (
        <>
          <div className="rv-numeros">
            <Link to="/revista/textos" className="rv-numero"><span>{tx('Textos recebidos')}</span><b>{d.total ?? 0}</b><small>{tx('{0} este ano', { 0: d.desteAno ?? 0 })}</small></Link>
            <Link to="/revista/textos?estado=aceite" className="rv-numero"><span>{tx('Taxa de aceitação')}</span><b>{d.aceitacao === null || d.aceitacao === undefined ? '—' : `${d.aceitacao}%`}</b><small>{tx('dos textos já decididos')}</small></Link>
            <Link to="/revista/textos?estado=em_decisao" className="rv-numero"><span>{tx('Tempo até à decisão')}</span><b>{d.diasAteDecisao === null || d.diasAteDecisao === undefined ? '—' : tx('{0} dias', { 0: d.diasAteDecisao })}</b><small>{tx('em média, da entrada à decisão')}</small></Link>
            <Link to="/revista/textos?estado=em_avaliacao" className={`rv-numero ${d.avaliacoesAtrasadas ? 'rv-alerta' : ''}`}><span>{tx('Avaliações em atraso')}</span><b>{d.avaliacoesAtrasadas ?? 0}</b><small>{tx('passaram do prazo')}</small></Link>
          </div>

          <section className="rv-bloco">
            <h2>{tx('O circuito dos textos')}</h2>
            <div className="rv-circuito">
              {FASES.map((k, i) => (
                <Link key={k} to={`/revista/textos?estado=${k}`} className={`rv-fase rv-fase-${k}`}>
                  <span className="rv-fase-n">{i + 1}</span>
                  <span className="rv-fase-nome">{ESTADOS[k][0]}</span>
                  <b>{d.contagem[k] ?? 0}</b>
                </Link>
              ))}
            </div>
            <p className="rv-nota">{tx('As instituições enviam os textos no site da Escola (Revista › Enviar um texto) ou por e-mail: a secretaria regista-os em «Textos recebidos». Os avaliadores dão o parecer às cegas; o texto só é aceite com o «sim» de todos os directores.')}</p>
          </section>

          <div className="rv-duas">
            <section className="rv-bloco">
              <h2>{tx('Últimos textos')}<Link to="/revista/textos">{tx('Ver todos')} →</Link></h2>
              {!(d.ultimos ?? []).length && <p className="rv-nota">{tx('Ainda não chegou nenhum texto.')}</p>}
              <ul className="rv-lista">
                {(d.ultimos ?? []).map((x) => (
                  <li key={x.id}>
                    <Link to={`/revista/textos/${x.id}`}>
                      <span className="rv-filete" style={{ background: x.seccao?.cor ?? '#a5121b' }} />
                      <span className="rv-lista-texto"><b>{x.titulo}</b><small>{[x.codigo, x.instituicao, LINGUAS[x.lingua], data(x.criadoEm)].filter(Boolean).join(' · ')}</small></span>
                      <span className={`badge ${ESTADOS[x.estado]?.[1] ?? 'bg-secondary'}`}>{ESTADOS[x.estado]?.[0] ?? x.estado}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rv-bloco">
              <h2>{tx('Números da revista')}<Link to="/revista/numeros">{tx('Montagem')} →</Link></h2>
              {!(d.numeros ?? []).length && <p className="rv-nota">{tx('Ainda não há números. Crie o primeiro em «Números».')}</p>}
              <div className="rv-capas">
                {(d.numeros ?? []).map((n) => (
                  <Link key={n.id} to={`/revista/numeros/${n.id}`} className="rv-capa">
                    <span className="rv-capa-n">N.º {n.numero}</span>
                    <span className="rv-capa-t">{n.titulo}</span>
                    <span className="rv-capa-d">{mesAno(n.data)} · {tx('{0} texto(s)', { 0: n.textos })}</span>
                    <span className={`rv-capa-e ${n.estado === 'fechado' ? 'rv-publicado' : ''}`}>{n.estado === 'fechado' ? tx('Publicado') : tx('Em preparação')}</span>
                  </Link>
                ))}
              </div>
            </section>
          </div>

          <div className="rv-duas">
            <section className="rv-bloco">
              <h2>{tx('Línguas dos textos')}</h2>
              {(d.porLingua ?? []).map(([k, n]) => (
                <div key={k} className="rv-barra"><span>{LINGUAS[k] ?? k}</span><i><em style={{ width: `${(n / maxLingua) * 100}%` }} /></i><b>{n}</b></div>
              ))}
              {!(d.porLingua ?? []).length && <p className="rv-nota">—</p>}
            </section>
            <section className="rv-bloco">
              <h2>{tx('Instituições que enviam')}</h2>
              {(d.porInstituicao ?? []).map(([k, n]) => (
                <div key={k} className="rv-barra"><span title={k}>{k}</span><i><em style={{ width: `${(n / maxInst) * 100}%` }} /></i><b>{n}</b></div>
              ))}
              {!(d.porInstituicao ?? []).length && <p className="rv-nota">—</p>}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
