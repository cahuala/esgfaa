import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Carregando, Erro, Painel } from '../../componentes/Ui'
import { BarrasClicaveis, CartaoEstado, CartaoNumero } from '../../componentes/PainelCartoes'
import { outraLingua, t as tx } from '../../../i18n/linguas'
import { ESTADOS, LINGUAS, daEquipa, mesAno } from './comum'
import './revista.css'

/*
  O painel editorial da Revista da Escola Superior de Guerra (edição Angola — Rússia): o que espera por quem entra
  (as decisões dos directores, os pareceres dos avaliadores), os números do ano (textos, aceitação, tempo até à
  decisão, avaliações em atraso), o circuito dos textos por fase, os últimos textos, as línguas, as instituições
  e os números da revista. Tudo leva à lista correspondente.
*/
const FASES = [['recebida', 'fa-inbox'], ['em_avaliacao', 'fa-user-secret'], ['em_decisao', 'fa-gavel'], ['correcoes', 'fa-edit'], ['aceite', 'fa-check'], ['recusada', 'fa-times']]
const data = (v) => (v ? new Date(v).toLocaleDateString('pt-PT') : '')

export default function PainelRevista() {
  const { pode, utilizador } = useSessao()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api('/revista/resumo').then(setD).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  const equipa = daEquipa(pode)
  return (
    <div className="rv-painel">
      <header className="rv-mancha">
        <div>
          <span className="rv-mancha-sobre">{tx('Redacção')} · <span lang={outraLingua('', '').lang}>{outraLingua('Redacção', 'Редакция').texto}</span></span>
          <h1>{tx('Revista da Escola Superior de Guerra')}</h1>
          <p>{tx('Edição Angola — Rússia')} · <span lang={outraLingua('', '').lang}>{outraLingua('Edição Angola — Rússia', 'Издание Ангола — Россия').texto}</span> · {tx('Estratégia · Segurança · Defesa')}</p>
        </div>
        <div className="rv-mancha-ola">{tx('Bem-vindo, {0}', { 0: utilizador?.nome ?? '' })}</div>
      </header>

      {(d.porDecidir > 0 || d.minhasAvaliacoes > 0) && (
        <div className="row">
          {d.porDecidir > 0 && <CartaoNumero coluna="col-xl-6 col-md-6" cor="bg-red" icone="fa-gavel" titulo={tx('À espera da sua decisão')} valor={d.porDecidir} extra={tx('Aprovar, pedir correcções ou recusar')} para="/revista/textos?estado=em_decisao" />}
          {d.minhasAvaliacoes > 0 && <CartaoNumero coluna="col-xl-6 col-md-6" cor="bg-orange" icone="fa-clipboard-check" titulo={tx('Avaliações por entregar')} valor={d.minhasAvaliacoes} extra={tx('Os textos que lhe pediram para avaliar (às cegas)')} para="/revista/avaliacoes" />}
        </div>
      )}

      {equipa && (
        <>
          <div className="row">
            <CartaoNumero cor="bg-dark" icone="fa-file-alt" titulo={tx('Textos recebidos')} valor={d.total ?? 0} extra={tx('{0} este ano', { 0: d.desteAno ?? 0 })} para="/revista/textos" />
            <CartaoNumero cor="bg-red" icone="fa-check-circle" titulo={tx('Taxa de aceitação')} valor={d.aceitacao === null || d.aceitacao === undefined ? '—' : `${d.aceitacao}%`} extra={tx('dos textos já decididos')} para="/revista/textos?estado=aceite" />
            <CartaoNumero cor="bg-orange" icone="fa-hourglass-half" titulo={tx('Tempo até à decisão')} valor={d.diasAteDecisao === null || d.diasAteDecisao === undefined ? '—' : tx('{0} dias', { 0: d.diasAteDecisao })} extra={tx('em média, da entrada à decisão')} para="/revista/textos?estado=em_decisao" />
            <CartaoNumero cor="bg-teal" icone="fa-user-clock" titulo={tx('Avaliações em atraso')} valor={d.avaliacoesAtrasadas ?? 0} extra={tx('passaram do prazo')} para="/revista/textos?estado=em_avaliacao" />
          </div>

          <Painel titulo={tx('O circuito dos textos')}>
            <div className="row">
              {FASES.map(([k, icone]) => <CartaoEstado key={k} icone={icone} titulo={ESTADOS[k][0]} valor={d.contagem[k] ?? 0} alerta={k === 'em_decisao' && d.contagem[k] > 0} bom={k === 'aceite' && d.contagem[k] > 0} para={`/revista/textos?estado=${k}`} />)}
            </div>
            <p className="small text-muted mb-0">{tx('As instituições enviam os textos no site da Escola (Revista › Enviar um texto) ou por e-mail: a secretaria regista-os em «Textos recebidos». Os avaliadores dão o parecer às cegas; o texto só é aceite com o «sim» de todos os directores.')}</p>
          </Painel>

          <div className="rv-duas">
            <Painel titulo={tx('Últimos textos')} acoes={<Link to="/revista/textos" className="btn btn-xs btn-white">{tx('Ver todos')}</Link>}>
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
            </Painel>
            <Painel titulo={tx('Números da revista')} acoes={<Link to="/revista/numeros" className="btn btn-xs btn-white">{tx('Montagem')}</Link>}>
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
            </Painel>
          </div>

          <div className="rv-duas">
            <Painel titulo={tx('Línguas dos textos')}>
              <BarrasClicaveis linhas={(d.porLingua ?? []).map(([k, v]) => ({ chave: k, nome: LINGUAS[k] ?? k, valor: v, para: `/revista/textos?lingua=${k}` }))} />
            </Painel>
            <Painel titulo={tx('Instituições que enviam')}>
              <BarrasClicaveis linhas={(d.porInstituicao ?? []).map(([k, v]) => ({ chave: k, nome: k, valor: v, para: '/revista/textos' }))} />
            </Painel>
          </div>
        </>
      )}
    </div>
  )
}
