import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, obterFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import EscolhaPesquisa from '../../componentes/EscolhaPesquisa'
import { CartaoEstado, CartaoNumero } from '../../componentes/PainelCartoes'
import { t as tx } from '../../../i18n/linguas'
import { FormDelegacoes } from '../Delegacoes'

/*
  O Sistema do Comandante: a Escola inteira num só lugar, sem entrar em cada sistema. Pergunta a todos os sistemas
  ligados (Pessoal e Quadros, Gestão Escolar, Gestão do Site, Biblioteca, Revista, Cibersegurança) e junta tudo:
    Visão geral — o ano lectivo (turmas, discentes, aproveitamento, assiduidade, discentes em risco, pautas em
      atraso, cadeiras sem docente), o site, a biblioteca e a revista;
    Por decidir — o que espera por ele em todos os sistemas, numa só lista (aprova, recusa, manda mudar: a decisão
      fica feita no próprio sistema);
    Estudantes — os de um ano lectivo (ex.: 2024/2025): as turmas e, de cada turma, a pauta final (as notas de
      cada cadeira, a média, a menção, a ordem) e o último acesso ao portal;
    Utilizadores — todas as contas de todos os sistemas numa só tabela (bloquear, desbloquear, mudar o papel);
    Actividade — o que se fez em todos os sistemas, por ordem.
*/
const ICONES = { pessoal: 'fa-id-card', escolar: 'fa-graduation-cap', site: 'fa-globe', biblioteca: 'fa-book', revista: 'fa-newspaper', ciberseguranca: 'fa-shield-alt' }
const CORES = { pessoal: '#1f4e5f', escolar: '#861d0c', site: '#4a5b25', biblioteca: '#7a4a22', revista: '#7a1f4e', ciberseguranca: '#121212' }
const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '')
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const n = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-PT'))
const pc = (v) => (v === null || v === undefined ? '—' : `${v}%`)
const ESTADO_CONTA = (u) => (u.aprovacao ? ['bg-warning text-dark', tx('À espera de aprovação')] : u.ativo ? ['bg-success', tx('Activa')] : ['bg-danger', tx('Bloqueada')])
const Selo = ({ s }) => <span className="badge" style={{ background: CORES[s.sistema] ?? '#555' }}><i className={`fa ${ICONES[s.sistema] ?? 'fa-server'} me-1`} />{s.nome}</span>
// tudo de todos os sistemas (um pedido; actualiza-se sozinho de minuto a minuto)
function useGeral() {
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const carregar = useCallback(() => api('/comandante/geral').then((x) => { setErro(''); setD(x) }).catch((e) => setErro(e.message)), [])
  useEffect(() => { carregar(); const t = setInterval(carregar, 60_000); return () => clearInterval(t) }, [carregar])
  return [d, erro, carregar]
}

const VISTAS = [['/', 'fa-chart-pie', tx('Visão geral')], ['/decidir', 'fa-stamp', tx('Por decidir')], ['/estudantes', 'fa-user-graduate', tx('Estudantes')], ['/contas', 'fa-users-cog', tx('Utilizadores')], ['/actividade', 'fa-history', tx('Actividade')]]

export function PainelComandante({ vista = 'geral' }) {
  const [d, erro, carregar] = useGeral()
  const [aviso, setAviso] = useState(null)
  if (erro) return <Erro texto={erro} onRepetir={carregar} />
  if (!d) return <Carregando texto={tx('A reunir a informação de todos os sistemas…')} />
  const itens = d.sistemas.flatMap((s) => s.itens.map((x) => ({ ...x, sistema: s.sistema, nomeSistema: s.nome, painel: s.painel })))
  const utilizadores = d.sistemas.flatMap((s) => s.utilizadores.map((u) => ({ ...u, sis: s })))
  const titulo = { geral: tx('A Escola num só lugar'), estudantes: tx('Os estudantes por ano lectivo'), decidir: tx('O que espera pela sua decisão'), utilizadores: tx('Os utilizadores de todos os sistemas'), actividade: tx('O que se fez em todos os sistemas') }[vista]
  const contagem = { '/decidir': itens.length, '/contas': utilizadores.length }
  return (
    <>
      <CabecalhoPagina titulo={titulo} subtitulo={tx('{0} sistema(s) ligado(s) · actualizado às {1}', { 0: d.sistemas.length, 1: dataHora(d.em) })} migalhas={[{ rotulo: tx('Comandante') }]}>
        <button type="button" className="btn btn-white" onClick={carregar}><i className="fa fa-sync me-1" />{tx('Actualizar')}</button>
      </CabecalhoPagina>
      <ul className="nav nav-tabs mb-3">
        {VISTAS.map(([para, i, r]) => (
          <li key={para} className="nav-item"><Link to={para} className={`nav-link ${({ '/': 'geral', '/contas': 'utilizadores' }[para] ?? para.slice(1)) === vista ? 'active' : ''}`}><i className={`fa ${i} me-1`} />{r}{contagem[para] !== undefined && <span className="badge bg-secondary ms-1">{contagem[para]}</span>}</Link></li>
        ))}
      </ul>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {d.sistemas.filter((s) => !s.ok).map((s) => <div key={s.sistema} className="alert alert-warning py-2 small"><i className="fa fa-plug me-1" /><b>{s.nome}</b>: {tx('sem ligação')} — {s.erro}</div>)}
      {d.porLigar.length > 0 && vista === 'geral' && <div className="alert alert-light border small"><i className="fa fa-info-circle me-1" />{tx('Ainda por ligar')}: {d.porLigar.map((x) => x.nome).join(', ')}. <Link to="/ligacoes">{tx('Ligar os sistemas')}</Link></div>}
      {vista === 'geral' && <VisaoGeral d={d} itens={itens} />}
      {vista === 'decidir' && <Decidir itens={itens} sistemas={d.sistemas} carregar={carregar} setAviso={setAviso} />}
      {vista === 'estudantes' && <Estudantes sistemas={d.sistemas} />}
      {vista === 'utilizadores' && <Utilizadores lista={utilizadores} sistemas={d.sistemas} carregar={carregar} setAviso={setAviso} agora={new Date(d.em).getTime()} />}
      {vista === 'actividade' && <Actividade sistemas={d.sistemas} />}
    </>
  )
}

/*
  A saúde de cada sistema, numa linha: se responde, a cópia de segurança de hoje, o último ensaio de restauro (uma
  cópia reposta numa base à parte, para provar que serve) e a sincronização com o servidor online.
*/
const HORA = 3_600_000
const ha = (v, agora) => { if (!v) return ''; const h = (agora - new Date(v).getTime()) / HORA; return h < 1 ? tx('há {0} min', { 0: Math.max(1, Math.round(h * 60)) }) : h < 48 ? tx('há {0} h', { 0: Math.round(h) }) : tx('há {0} dias', { 0: Math.round(h / 24) }) }
const Sinal = ({ bom, aviso, children }) => <span className={bom ? 'text-success' : aviso ? 'text-warning' : 'text-danger'}><i className={`fa ${bom ? 'fa-check-circle' : aviso ? 'fa-exclamation-circle' : 'fa-times-circle'} me-1`} />{children}</span>
function SaudeSistemas({ d }) {
  const linhas = d.sistemas.filter((s) => s.sistema !== 'revista')
  if (!linhas.length) return null
  // o momento em que os sistemas responderam
  const agora = new Date(d.em).getTime()
  return (
    <Painel titulo={<><i className="fa fa-heartbeat me-2 text-danger" />{tx('Saúde dos sistemas')}</>} corpo={false}>
      <div className="table-responsive">
        <table className="table table-sm align-middle mb-0 small">
          <thead><tr><th>{tx('Sistema')}</th><th>{tx('Responde')}</th><th>{tx('Cópia de segurança')}</th><th>{tx('Ensaio de restauro')}</th><th>{tx('Sincronização com o online')}</th></tr></thead>
          <tbody>
            {linhas.map((s) => {
              const sa = s.resumo?.saude
              const c = sa?.copia
              const t = sa?.teste
              const sinc = sa?.sincronizacao
              const copiaRecente = c?.ok && agora - new Date(c.quando).getTime() < 30 * HORA
              const testeRecente = t?.ok && agora - new Date(t.quando).getTime() < 40 * 24 * HORA
              const par = sinc?.pares?.[0]
              const sincBoa = par && !par.ultimoErro && agora - new Date(par.ultimaTroca).getTime() < HORA
              return (
                <tr key={s.sistema}>
                  <td><Selo s={s} /></td>
                  <td>{s.ok ? <Sinal bom>{tx('sim')}</Sinal> : <Sinal>{tx('não')}</Sinal>}</td>
                  <td>{!s.ok || !sa ? '—' : !c ? <Sinal aviso>{tx('ainda sem cópia automática')}</Sinal> : c.ok ? <Sinal bom={copiaRecente} aviso={!copiaRecente}>{ha(c.quando, agora)}</Sinal> : <Sinal>{tx('falhou {0}', { 0: ha(c.quando, agora) })}{c.erro ? `: ${c.erro}` : ''}</Sinal>}</td>
                  <td>{!s.ok || !sa ? '—' : !t ? <Sinal aviso>{tx('nunca ensaiado')}</Sinal> : t.ok ? <Sinal bom={testeRecente} aviso={!testeRecente}>{tx('serviu, {0}', { 0: ha(t.quando, agora) })}</Sinal> : <Sinal>{tx('falhou {0}', { 0: ha(t.quando, agora) })}</Sinal>}</td>
                  <td>{!s.ok || !sa ? '—' : !sinc ? <span className="text-muted">{tx('não sincroniza')}</span> : !par ? <Sinal aviso>{tx('ainda não trocou')}</Sinal> : par.ultimoErro ? <Sinal>{tx('erro {0}', { 0: ha(par.ultimaTroca, agora) })}</Sinal> : <Sinal bom={sincBoa} aviso={!sincBoa}>{ha(par.ultimaTroca, agora)}{sinc.porEnviar ? ` · ${tx('{0} por enviar', { 0: sinc.porEnviar })}` : ''}</Sinal>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="small text-muted px-3 py-2 mb-0">{tx('A cópia automática é feita todas as noites; o ensaio de restauro repõe uma cópia numa base à parte (no dia 1 de cada mês, ou em «Cópias de segurança › Ensaiar o restauro»).')}</p>
    </Painel>
  )
}

// a primeira resposta de qualquer sistema com essa parte (a Gestão completa responde pela escola, o site e a biblioteca)
const parte = (d, k) => d.sistemas.map((s) => s.resumo?.[k]).find(Boolean) ?? null

function VisaoGeral({ d, itens }) {
  const escola = parte(d, 'escola')
  const site = parte(d, 'site')
  const bib = parte(d, 'biblioteca')
  const rev = parte(d, 'revista')
  const pes = parte(d, 'pessoal')
  const g = escola?.geral
  return (
    <>
      <Painel titulo={tx('À espera da sua decisão: {0}', { 0: itens.length })}>
        <div className="d-flex flex-wrap gap-2 align-items-center">
          {d.sistemas.map((s) => <Link key={s.sistema} to="/decidir" className="text-decoration-none"><span className="badge fs-6 fw-normal" style={{ background: CORES[s.sistema] }}><i className={`fa ${ICONES[s.sistema]} me-1`} />{s.nome}: <b>{s.itens.length}</b></span></Link>)}
          {itens.length > 0 && <Link to="/decidir" className="btn btn-sm btn-theme ms-auto"><i className="fa fa-stamp me-1" />{tx('Decidir agora')}</Link>}
        </div>
      </Painel>

      <SaudeSistemas d={d} />

      {pes && (
        <Painel titulo={<><i className="fa fa-id-card me-2" style={{ color: CORES.pessoal }} />{tx('Pessoal e Quadros — o efectivo da Escola')}</>}>
          <div className="row">
            <CartaoNumero cor="bg-dark" icone="fa-users" titulo={tx('Efectivo')} valor={n(pes.totais.total)} extra={tx('{0} militares · {1} civis', { 0: n(pes.totais.militares), 1: n(pes.totais.civis) })} para="/" />
            <CartaoNumero cor="bg-red" icone="fa-star" titulo={tx('Oficiais · Sargentos · Praças')} valor={`${n(pes.totais.oficiais)} · ${n(pes.totais.sargentos)} · ${n(pes.totais.pracas)}`} extra={tx('{0} mulheres', { 0: n(pes.totais.mulheres) })} para="/" />
            <CartaoNumero cor="bg-orange" icone="fa-sitemap" titulo={tx('Quadro orgânico')} valor={`${n(pes.totais.lugaresOcupados)} / ${n(pes.totais.lugares)}`} extra={tx('lugares ocupados · {0} sem cargo', { 0: n(pes.totais.semCargo) })} para="/" />
            <CartaoNumero cor="bg-teal" icone="fa-file-signature" titulo={tx('Licenças e propostas')} valor={n(pes.totais.emLicenca)} extra={tx('de licença · {0} proposta(s) a despacho', { 0: n(pes.totais.propostasDespacho) })} para="/decidir" />
            <CartaoEstado coluna="col-xl-3 col-md-6 col-6" icone="fa-user-graduate" titulo={tx('Estudantes')} valor={n(pes.academicos.estudantes)} dica={pes.academicos.anoLetivo ? tx('ano lectivo {0}', { 0: pes.academicos.anoLetivo }) : ''} para="/estudantes" />
            <CartaoEstado coluna="col-xl-3 col-md-6 col-6" icone="fa-chalkboard-teacher" titulo={tx('Docentes')} valor={n((pes.academicos.colaboradores ?? 0) + (pes.academicos.docentesEfectivos ?? 0))} dica={tx('{0} efectivos · {1} colaboradores', { 0: n(pes.academicos.docentesEfectivos), 1: n(pes.academicos.colaboradores) })} para="/" />
            <CartaoEstado coluna="col-xl-3 col-md-6 col-6" icone="fa-hourglass-half" titulo={tx('Reserva este ano')} valor={n(pes.totais.reservaEsteAno)} dica={tx('{0} elegíveis para promoção', { 0: n(pes.totais.elegiveis) })} para="/" />
            <CartaoEstado coluna="col-xl-3 col-md-6 col-6" icone="fa-user-clock" titulo={tx('Agregados')} valor={n(pes.totais.agregados)} dica={tx('à espera de nomeação')} para="/" />
          </div>
          <div className="row small">
            {[[tx('Por Ramo'), pes.ramo], [tx('Por categoria'), pes.categoria], [tx('Por vínculo'), pes.vinculo]].map(([t, l]) => (l ?? []).length > 0 && (
              <div key={t} className="col-lg-4"><h6 className="fw-bold">{t}</h6><ul className="list-unstyled">{l.map((x) => <li key={x.rotulo} className="d-flex justify-content-between border-bottom py-1"><span>{x.rotulo}</span><b>{x.valor}</b></li>)}</ul></div>
            ))}
          </div>
          {(pes.academicos.porAno ?? []).length > 0 && <div className="small text-muted">{tx('Estudantes por ano lectivo')}: {pes.academicos.porAno.map((a) => `${a.anoLetivo}: ${a.estudantes}`).join(' · ')}</div>}
        </Painel>
      )}

      {escola && (
        <Painel titulo={<><i className="fa fa-graduation-cap me-2" style={{ color: CORES.escolar }} />{tx('Ensino — ano lectivo {0}', { 0: escola.anoLetivo ?? '—' })}</>}>
          <div className="row">
            <CartaoNumero cor="bg-red" icone="fa-user-graduate" titulo={tx('Discentes')} valor={n(g.estudantes)} extra={tx('{0} turma(s)', { 0: g.turmas })} para="/estudantes" />
            <CartaoNumero cor="bg-dark" icone="fa-book-open" titulo={tx('Cadeiras')} valor={n(g.cadeiras)} extra={g.cadeirasSemDocente ? tx('{0} sem docente', { 0: g.cadeirasSemDocente }) : tx('todas com docente')} para="/estudantes" />
            <CartaoNumero cor="bg-orange" icone="fa-chart-line" titulo={tx('Aproveitamento')} valor={pc(g.taxaAprovacao)} extra={tx('assiduidade {0}', { 0: pc(g.assiduidade) })} para="/estudantes" />
            <CartaoNumero cor="bg-teal" icone="fa-exclamation-triangle" titulo={tx('Discentes em risco')} valor={n(g.emRisco)} extra={tx('{0} pauta(s) em atraso', { 0: g.pautasEmAtraso })} para="/estudantes" />
          </div>
          {escola.turmas.length > 0 && (
            <div className="table-responsive">
              <table className="table table-sm align-middle">
                <thead><tr><th>{tx('Turma')}</th><th>{tx('Curso')}</th><th className="text-end">{tx('Discentes')}</th><th className="text-end">{tx('Cadeiras')}</th><th className="text-end">{tx('Aproveitamento')}</th><th className="text-end">{tx('Média')}</th><th className="text-end">{tx('Assiduidade')}</th><th className="text-end">{tx('Em risco')}</th></tr></thead>
                <tbody>{escola.turmas.map((t) => <tr key={t.nome}><td className="fw-bold">{t.nome}</td><td className="small">{t.curso}</td><td className="text-end">{t.estudantes}</td><td className="text-end">{t.cadeiras}</td><td className="text-end">{pc(t.taxaAprovacao)}</td><td className="text-end">{t.media ?? '—'}</td><td className="text-end">{pc(t.assiduidade)}</td><td className={`text-end ${t.emRisco ? 'text-danger fw-bold' : ''}`}>{t.emRisco}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <div className="row">
            {escola.risco.length > 0 && <div className="col-lg-6"><h6 className="fw-bold">{tx('Discentes em risco')}</h6><ul className="small ps-3">{escola.risco.map((r, i) => <li key={i}><b>{r.nome}</b> ({r.turma}) — {r.motivos.join('; ')}</li>)}</ul></div>}
            {(escola.atrasos.length > 0 || escola.semDocente.length > 0) && <div className="col-lg-6">
              {escola.atrasos.length > 0 && <><h6 className="fw-bold">{tx('Pautas em atraso')}</h6><ul className="small ps-3">{escola.atrasos.map((a, i) => <li key={i}><b>{a.cadeira}</b> ({a.turma}) — {tx('{0} dia(s)', { 0: a.dias })}{a.docentes.length ? ` · ${a.docentes.join(', ')}` : ''}</li>)}</ul></>}
              {escola.semDocente.length > 0 && <><h6 className="fw-bold">{tx('Cadeiras sem docente')}</h6><ul className="small ps-3">{escola.semDocente.map((x) => <li key={x}>{x}</li>)}</ul></>}
            </div>}
          </div>
        </Painel>
      )}

      <div className="row">
        {site && <div className="col-xl-4 col-lg-6"><Painel titulo={<><i className="fa fa-globe me-2" style={{ color: CORES.site }} />{tx('O site da Escola')}</>}>
          <div className="row">
            <CartaoEstado coluna="col-6" icone="fa-eye" titulo={tx('Visitas hoje')} valor={n(site.visitas?.hoje?.visitantes ?? site.visitas?.hoje)} para="/" />
            <CartaoEstado coluna="col-6" icone="fa-chart-area" titulo={tx('Últimos 30 dias')} valor={n(site.visitas?.mes?.visitantes ?? site.visitas?.mes)} para="/" />
          </div>
          <ul className="list-unstyled small mb-2">{Object.entries(site.totais ?? {}).map(([k, v]) => <li key={k} className="d-flex justify-content-between border-bottom py-1"><span className="text-capitalize">{k}</span><b>{v}{site.rascunhos?.[k] ? <span className="text-muted fw-normal"> · {tx('{0} por publicar', { 0: site.rascunhos[k] })}</span> : null}</b></li>)}</ul>
        </Painel></div>}
        {bib && <div className="col-xl-4 col-lg-6"><Painel titulo={<><i className="fa fa-book me-2" style={{ color: CORES.biblioteca }} />{tx('A biblioteca')}</>}>
          <div className="row">
            <CartaoEstado coluna="col-6" icone="fa-book" titulo={tx('Obras')} valor={n(bib.obras)} dica={tx('{0} exemplares · {1} digitais', { 0: n(bib.exemplares), 1: n(bib.digitais) })} para="/" />
            <CartaoEstado coluna="col-6" icone="fa-exchange-alt" titulo={tx('Empréstimos')} valor={n(bib.ativos)} dica={tx('{0} este mês', { 0: n(bib.emprestimosMes) })} para="/" />
            <CartaoEstado coluna="col-6" icone="fa-clock" titulo={tx('Em atraso')} valor={n(bib.atrasados)} alerta={bib.atrasados > 0} para="/" />
            <CartaoEstado coluna="col-6" icone="fa-id-badge" titulo={tx('Leitores')} valor={n(bib.leitores)} dica={tx('{0} reserva(s)', { 0: n(bib.reservas) })} para="/" />
            {bib.visitasPorVerificar !== undefined && <CartaoEstado coluna="col-6" icone="fa-calendar-check" titulo={tx('Visitas por verificar')} valor={n(bib.visitasPorVerificar)} dica={tx('pedidos do site na biblioteca')} alerta={bib.visitasPorVerificar > 0} para="/" />}
            {bib.visitasPorDecidir !== undefined && <CartaoEstado coluna="col-6" icone="fa-gavel" titulo={tx('Visitas por decidir')} valor={n(bib.visitasPorDecidir)} dica={tx('encaminhadas ao Comandante')} alerta={bib.visitasPorDecidir > 0} para="/decidir" />}
          </div>
        </Painel></div>}
        {rev && <div className="col-xl-4 col-lg-6"><Painel titulo={<><i className="fa fa-newspaper me-2" style={{ color: CORES.revista }} />{tx('A revista (Angola — Rússia)')}</>}>
          <div className="row">
            <CartaoEstado coluna="col-6" icone="fa-newspaper" titulo={tx('Textos')} valor={n(rev.total)} dica={tx('{0} este ano', { 0: n(rev.desteAno) })} para="/" />
            <CartaoEstado coluna="col-6" icone="fa-gavel" titulo={tx('Em decisão')} valor={n(rev.contagem?.em_decisao ?? 0)} dica={tx('{0} em avaliação', { 0: n(rev.contagem?.em_avaliacao ?? 0) })} para="/decidir" />
            <CartaoEstado coluna="col-6" icone="fa-check-circle" titulo={tx('Aceitação')} valor={pc(rev.aceitacao)} para="/" />
            <CartaoEstado coluna="col-6" icone="fa-hourglass-end" titulo={tx('Avaliações atrasadas')} valor={n(rev.avaliacoesAtrasadas)} alerta={rev.avaliacoesAtrasadas > 0} para="/" />
          </div>
          {(rev.ultimos ?? []).length > 0 && <ul className="list-unstyled small mb-0">{rev.ultimos.slice(0, 5).map((x) => <li key={x.id} className="border-bottom py-1"><b>{x.titulo}</b><div className="text-muted">{[x.codigo, x.instituicao, dataHora(x.criadoEm)].filter(Boolean).join(' · ')}</div></li>)}</ul>}
        </Painel></div>}
      </div>
      {!escola && !site && !bib && !rev && !pes && <div className="alert alert-light border">{tx('Nenhum sistema respondeu com os seus números. Veja as ligações.')}</div>}
    </>
  )
}

function Decidir({ itens, sistemas, carregar, setAviso }) {
  const [filtro, setFiltro] = useState('')
  const [q, setQ] = useState('')
  const [decidir, setDecidir] = useState(null)
  const [aGravar, setAGravar] = useState(false)
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const vistos = itens.filter((x) => (!filtro || x.sistema === filtro) && termos.every((t) => sem(`${x.titulo} ${x.resumo ?? ''} ${x.pedidoPor ?? ''} ${x.nomeSistema}`).includes(t)))
    .sort((a, b) => String(a.pedidoEm ?? '').localeCompare(String(b.pedidoEm ?? '')))
  const executar = async (x, dec, motivo) => {
    setAGravar(true)
    try {
      await api('/comandante/decidir', { metodo: 'POST', corpo: { sistema: x.sistema, colecao: x.colecao, id: x.id, decisao: dec.valor, ...(motivo ? { motivo } : {}) } })
      setAviso({ texto: tx('{0}: {1} — feito.', { 0: x.nomeSistema, 1: dec.rotulo }) })
      setDecidir(null)
      carregar()
    } catch (e) { setAviso({ tipo: 'erro', texto: e.message }) } finally { setAGravar(false) }
  }
  return (
    <Painel titulo={tx('Por decidir ({0})', { 0: vistos.length })} corpo={false} acoes={<div className="d-flex gap-2">
      <div style={{ width: 200 }}><EscolhaPesquisa opcoes={sistemas.map((s) => ({ valor: s.sistema, rotulo: s.nome }))} valor={filtro} aoMudar={setFiltro} placeholder={tx('Todos os sistemas')} rotulo={tx('Sistema')} /></div>
      <input type="search" className="form-control form-control-sm" style={{ width: 240 }} placeholder={tx('Procurar assunto, quem pediu…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Procurar')} />
    </div>}>
      <ul className="list-group list-group-flush">
        {vistos.length === 0 && <li className="list-group-item text-center text-muted py-5"><i className="fa fa-check-circle fa-2x text-success d-block mb-2" />{tx('Nada à espera da sua decisão.')}</li>}
        {vistos.map((x) => (
          <li key={`${x.sistema}-${x.colecao}-${x.id}`} className="list-group-item">
            <div className="d-flex flex-wrap gap-2 align-items-start">
              <Selo s={{ sistema: x.sistema, nome: x.nomeSistema }} />
              <div className="flex-grow-1" style={{ minWidth: 260 }}>
                <b>{x.titulo}</b>
                {x.resumo && <div className="small text-muted" style={{ whiteSpace: 'pre-line', maxHeight: 160, overflow: 'auto' }}>{x.resumo}</div>}
                <div className="small text-muted">{[x.pedidoPor && tx('pedido por {0}', { 0: x.pedidoPor }), x.pedidoEm && dataHora(x.pedidoEm)].filter(Boolean).join(' · ')}</div>
                {(x.anexos ?? []).map((a) => <button key={a.caminho} type="button" className="btn btn-xs btn-white mt-1 me-1" onClick={() => obterFicheiro(`/comandante/${x.sistema}/anexo?colecao=${encodeURIComponent(x.colecao)}&id=${encodeURIComponent(x.id)}`, a.nome, { abrir: true }).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))}><i className="fa fa-id-card me-1 text-danger" />{tx('Abrir: {0}', { 0: a.nome })}</button>)}
              </div>
              <div className="d-flex flex-wrap gap-1">
                {(x.decisoes ?? []).map((dec) => (
                  <button key={dec.valor} type="button" disabled={aGravar} className={`btn btn-sm ${dec.motivo ? 'btn-outline-warning' : 'btn-success'}`} onClick={() => (dec.motivo ? setDecidir({ x, dec }) : window.confirm(tx('{0}: {1}?', { 0: dec.rotulo, 1: x.titulo })) && executar(x, dec))}>{dec.rotulo}</button>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {decidir && <Motivo d={decidir} fechar={() => setDecidir(null)} executar={executar} aGravar={aGravar} />}
    </Painel>
  )
}

// os estudantes de um ano lectivo, turma a turma (pede à Gestão Escolar; nada fica no Sistema do Comandante)
function Estudantes({ sistemas }) {
  const sis = sistemas.find((s) => s.resumo?.escola) ?? sistemas.find((s) => ['escolar'].includes(s.sistema))
  const [ano, setAno] = useState('')
  const [turmaId, setTurmaId] = useState(null)
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    if (!sis) return
    const p = new URLSearchParams({ ...(ano ? { anoLetivo: ano } : {}), ...(turmaId ? { turmaId: String(turmaId) } : {}) })
    api(`/comandante/${sis.sistema}/estudantes?${p}`).then((x) => { setErro(''); setD(x) }).catch((e) => setErro(e.message))
  }, [sis, ano, turmaId])
  if (!sis) return <div className="alert alert-light border">{tx('Ligue a Gestão Escolar para ver os estudantes.')}</div>
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando texto={tx('A pedir à Gestão Escolar…')} />
  const t = d.turma
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const vistos = (t?.estudantes ?? []).filter((e) => termos.every((x) => sem(`${e.nome} ${e.posto} ${e.ramo} ${e.numero}`).includes(x)))
  const cor = (v) => (v === null || v === undefined ? '' : Number(v) < 10 ? 'text-danger fw-bold' : '')
  return (
    <>
      <Painel titulo={tx('Ano lectivo')}>
        <div className="d-flex flex-wrap gap-2 align-items-center">
          {d.anos.map((a) => <button key={a} type="button" className={`btn btn-sm ${a === d.anoLetivo ? 'btn-theme' : 'btn-white'}`} onClick={() => { setAno(a); setTurmaId(null) }}>{a}</button>)}
          {!d.anos.length && <span className="text-muted">{tx('Ainda não há turmas.')}</span>}
        </div>
        <div className="row mt-3">
          {d.turmas.map((x) => (
            <div key={x.id} className="col-xl-3 col-md-4 col-6 mb-3">
              <button type="button" className="w-100 border-0 bg-transparent p-0 text-start" onClick={() => setTurmaId(x.id)}>
                <div className="card h-100" style={{ borderTop: `3px solid ${CORES.escolar}`, outline: t?.id === x.id ? `2px solid ${CORES.escolar}` : 'none' }}>
                  <div className="card-body py-2"><b>{x.nome}</b><div className="small text-muted">{x.curso}</div><div className="fs-4 fw-bold">{x.estudantes}</div><div className="small text-muted">{tx('estudante(s)')}{x.ativa ? '' : ` · ${tx('terminada')}`}</div></div>
                </div>
              </button>
            </div>
          ))}
        </div>
      </Painel>
      {t && (
        <Painel titulo={tx('{0} — {1} ({2} estudantes)', { 0: t.nome, 1: t.curso, 2: t.estudantes.length })} corpo={false} acoes={<input type="search" className="form-control form-control-sm" style={{ width: 220 }} placeholder={tx('Nome, posto, Ramo…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Procurar')} />}>
          {t.semPauta && <div className="alert alert-light border small m-3">{tx('Esta turma ainda não tem a pauta final (o plano de curso da ESG): mostra-se a lista dos estudantes.')}</div>}
          {t.estatistica && <div className="small text-muted px-3 pt-2">{tx('Média da turma {0} · máxima {1} · mínima {2}', { 0: t.estatistica.media.toFixed(2), 1: t.estatistica.maxima, 2: t.estatistica.minima })}</div>}
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle mb-0">
              <thead><tr><th>{tx('Ordem')}</th><th>{tx('Estudante')}</th>{t.ucs.map((u) => <th key={u.codigo} className="text-center" title={u.nome}>{u.codigo}</th>)}<th className="text-center">{tx('Média final')}</th><th>{tx('Menção')}</th><th>{tx('Último acesso ao portal')}</th></tr></thead>
              <tbody>
                {vistos.map((e) => (
                  <tr key={e.id}>
                    <td className="text-center">{e.ordem ?? '—'}</td>
                    <td><b>{e.posto ? `${e.posto} ` : ''}{e.nome}</b><div className="small text-muted">{[e.numero, e.ramo].filter(Boolean).join(' · ')}</div></td>
                    {t.ucs.map((u) => <td key={u.codigo} className={`text-center ${cor(e.ucs[u.codigo])}`}>{e.ucs[u.codigo] ?? '—'}</td>)}
                    <td className={`text-center fw-bold ${cor(e.final)}`}>{e.final === null ? '—' : Number(e.final).toFixed(2)}</td>
                    <td className="small">{e.mencao ?? '—'}{e.homologado ? <i className="fa fa-check-circle text-success ms-1" title={tx('Homologada')} /> : null}</td>
                    <td className="small text-nowrap">{e.ultimoAcesso ? dataHora(e.ultimoAcesso) : <span className="text-muted">{tx('nunca entrou')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Painel>
      )}
    </>
  )
}

// a revisão das contas: as activas que não entram há mais de 90 dias (ou nunca entraram) — quem saiu da Escola
// deve ser bloqueado; o Comandante revê-as de trimestre a trimestre
const DIAS_REVER = 90
const porRever = (u, agora) => u.ativo && !u.aprovacao && u.papel !== 'comandante' && (!u.ultimoAcesso || agora - new Date(u.ultimoAcesso).getTime() > DIAS_REVER * 86_400_000)
function Utilizadores({ lista, sistemas, carregar, setAviso, agora }) {
  const [filtro, setFiltro] = useState('')
  const [estado, setEstado] = useState('')
  const [q, setQ] = useState('')
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const rever = lista.filter((u) => porRever(u, agora))
  const vistos = lista.filter((u) => (!filtro || u.sis.sistema === filtro) && (!estado || (estado === 'rever' ? porRever(u, agora) : estado === 'activa' ? u.ativo : !u.ativo)) && termos.every((t) => sem(`${u.nome} ${u.email} ${u.nomePapel} ${u.sis.nome}`).includes(t)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
  const accao = (u, a, papel) => api(`/comandante/${u.sis.sistema}/utilizadores`, { metodo: 'POST', corpo: { id: u.id, accao: a, ...(papel ? { papel } : {}) } })
    .then(() => { setAviso({ texto: a === 'bloquear' ? tx('{0} foi bloqueado em {1} (sessões terminadas).', { 0: u.nome, 1: u.sis.nome }) : a === 'desbloquear' ? tx('{0} foi desbloqueado em {1}.', { 0: u.nome, 1: u.sis.nome }) : tx('Papel de {0} mudado em {1}.', { 0: u.nome, 1: u.sis.nome }) }); carregar() })
    .catch((e) => setAviso({ tipo: 'erro', texto: e.message }))
  return (
    <>
    {rever.length > 0 && estado !== 'rever' && (
      <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2">
        <i className="fa fa-user-clock" />
        <span>{tx('{0} conta(s) activa(s) sem entrar há mais de {1} dias (ou que nunca entraram). Quem saiu da Escola deve ser bloqueado.', { 0: rever.length, 1: DIAS_REVER })}</span>
        <button type="button" className="btn btn-sm btn-warning ms-auto" onClick={() => setEstado('rever')}><i className="fa fa-search me-1" />{tx('Rever agora')}</button>
      </div>
    )}
    <Painel titulo={tx('Utilizadores ({0})', { 0: vistos.length })} corpo={false} acoes={<div className="d-flex gap-2 flex-wrap">
      <div style={{ width: 190 }}><EscolhaPesquisa opcoes={sistemas.map((s) => ({ valor: s.sistema, rotulo: s.nome }))} valor={filtro} aoMudar={setFiltro} placeholder={tx('Todos os sistemas')} rotulo={tx('Sistema')} /></div>
      <select className="form-select form-select-sm" style={{ width: 150 }} value={estado} onChange={(e) => setEstado(e.target.value)} aria-label={tx('Estado')}><option value="">{tx('Todas as contas')}</option><option value="activa">{tx('Activas')}</option><option value="bloqueada">{tx('Bloqueadas')}</option><option value="rever">{tx('Por rever (sem entrar há 90 dias)')}</option></select>
      <input type="search" className="form-control form-control-sm" style={{ width: 220 }} placeholder={tx('Nome, e-mail, papel…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Procurar')} />
    </div>}>
      <div className="table-responsive">
        <table className="table table-hover align-middle mb-0">
          <thead><tr><th>{tx('Nome')}</th><th>{tx('Sistema')}</th><th>{tx('Papel')}</th><th>{tx('Estado')}</th><th>{tx('Último acesso')}</th><th className="text-end">{tx('Acções')}</th></tr></thead>
          <tbody>
            {vistos.length === 0 && <tr><td colSpan={6} className="text-center text-muted py-4">{tx('Nenhum utilizador.')}</td></tr>}
            {vistos.map((u) => (
              <tr key={`${u.sis.sistema}-${u.id}`}>
                <td><b>{u.nome}</b><div className="small text-muted">{u.email}</div></td>
                <td><Selo s={u.sis} /></td>
                <td style={{ minWidth: 190 }}>{u.papel === 'comandante' ? u.nomePapel : <select className="form-select form-select-sm" value={u.papel} onChange={(e) => window.confirm(tx('Mudar o papel de {0}?', { 0: u.nome })) && accao(u, 'papel', e.target.value)} aria-label={tx('Papel de {0}', { 0: u.nome })}>{u.sis.papeis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>}</td>
                <td><span className={`badge ${ESTADO_CONTA(u)[0]}`}>{ESTADO_CONTA(u)[1]}</span></td>
                <td className="small text-nowrap">{u.ultimoAcesso ? dataHora(u.ultimoAcesso) : tx('nunca entrou')}{porRever(u, agora) && <span className="badge bg-warning text-dark ms-1">{tx('por rever')}</span>}</td>
                <td className="text-end text-nowrap">{u.papel !== 'comandante' && (u.ativo
                  ? <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => window.confirm(tx('Bloquear {0}? Sai logo do sistema e não volta a entrar até ser desbloqueado.', { 0: u.nome })) && accao(u, 'bloquear')}><i className="fa fa-lock me-1" />{tx('Bloquear')}</button>
                  : <button type="button" className="btn btn-sm btn-outline-success" onClick={() => accao(u, 'desbloquear')}><i className="fa fa-lock-open me-1" />{tx('Desbloquear')}</button>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Painel>
    </>
  )
}

function Actividade({ sistemas }) {
  const [filtro, setFiltro] = useState('')
  const [q, setQ] = useState('')
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const linhas = sistemas.flatMap((s) => s.actividade.map((x) => ({ ...x, sis: s })))
    .filter((x) => (!filtro || x.sis.sistema === filtro) && termos.every((t) => sem(`${x.quem} ${x.acao} ${x.alvo} ${x.sis.nome}`).includes(t)))
    .sort((a, b) => String(b.em).localeCompare(String(a.em)))
  return (
    <Painel titulo={tx('Actividade ({0})', { 0: linhas.length })} corpo={false} acoes={<div className="d-flex gap-2">
      <div style={{ width: 190 }}><EscolhaPesquisa opcoes={sistemas.map((s) => ({ valor: s.sistema, rotulo: s.nome }))} valor={filtro} aoMudar={setFiltro} placeholder={tx('Todos os sistemas')} rotulo={tx('Sistema')} /></div>
      <input type="search" className="form-control form-control-sm" style={{ width: 220 }} placeholder={tx('Quem, o quê…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Procurar')} />
    </div>}>
      <div className="table-responsive">
        <table className="table table-sm mb-0">
          <thead><tr><th>{tx('Quando')}</th><th>{tx('Sistema')}</th><th>{tx('Quem')}</th><th>{tx('O quê')}</th><th>{tx('Sobre')}</th></tr></thead>
          <tbody>{linhas.map((x, i) => <tr key={i}><td className="small text-nowrap">{dataHora(x.em)}</td><td><Selo s={x.sis} /></td><td className="small">{x.quem || '—'}</td><td className="small">{tx(String(x.acao).replace(/_/g, ' '))}</td><td className="small">{x.alvo}</td></tr>)}</tbody>
        </table>
      </div>
    </Painel>
  )
}

function Motivo({ d, fechar, executar, aGravar }) {
  const [m, setM] = useState('')
  return (
    <Janela titulo={`${d.dec.rotulo}: ${d.x.titulo}`} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={m.trim().length < 3 || aGravar} onClick={() => executar(d.x, d.dec, m.trim())}>{d.dec.rotulo}</button></>}>
      <label className="form-label" htmlFor="cm-m">{tx('O motivo ou as recomendações (quem pediu vê-os)')}</label>
      <textarea id="cm-m" className="form-control" rows={4} value={m} onChange={(e) => setM(e.target.value)} autoFocus />
    </Janela>
  )
}

// as ligações aos sistemas: o endereço da API (para perguntar e decidir) e o do painel (para «Abrir»)
export function LigacoesComandante() {
  const { utilizador } = useSessao()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [estado, setEstado] = useState({}) // por sistema: { responde, erro }
  const [aDetectar, setADetectar] = useState(false)
  useEffect(() => { api('/comandante/ligacoes').then(setD).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  // detectar: os endereços deste servidor onde ainda não há nenhum, e quais respondem
  const detectar = () => {
    setADetectar(true)
    api('/comandante/detectar', { metodo: 'POST' }).then((r) => {
      setEstado(Object.fromEntries(r.sistemas.map((x) => [x.sistema, x])))
      setD((atual) => ({ ...atual, sistemas: atual.sistemas.map((s) => { const x = r.sistemas.find((y) => y.sistema === s.sistema); return x ? { ...s, api: s.api || x.api, painel: s.painel || x.painel } : s }) }))
      const n = r.sistemas.filter((x) => x.responde).length
      setAviso({ tipo: n ? undefined : 'erro', texto: tx('{0} de {1} sistema(s) respondem. Confira e carregue em «Guardar».', { 0: n, 1: r.sistemas.length }) })
    }).catch((e) => setAviso({ tipo: 'erro', texto: e.message })).finally(() => setADetectar(false))
  }
  const mudar = (i, k, v) => setD({ ...d, sistemas: d.sistemas.map((s, j) => (j === i ? { ...s, [k]: v } : s)) })
  const guardar = () => api('/comandante/ligacoes', { metodo: 'PUT', corpo: { sistemas: d.sistemas.map(({ sistema, api: a, painel }) => ({ sistema, api: a, painel })) } }).then((x) => { setD(x); setAviso({ texto: tx('Ligações guardadas.') }) }).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))
  return (
    <>
      <CabecalhoPagina titulo={tx('Ligações aos sistemas')} subtitulo={tx('onde o Sistema do Comandante pergunta o que espera por {0}', { 0: utilizador?.nome ?? '' })} migalhas={[{ rotulo: tx('Comandante'), para: '/' }, { rotulo: tx('Ligações') }]} />
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {!d.chave && <div className="alert alert-warning">{tx('Falta a chave de integração (INTEGRACAO_CHAVE) neste servidor: é a mesma dos outros sistemas. O administrador do servidor define-a.')}</div>}
      <Painel titulo={tx('Endereços')}>
        <p className="small text-muted">{tx('Para cada sistema: o endereço da API (ex.: http://10.0.0.5:3001) e o do painel (para abrir os assuntos). Os pedidos vão assinados com a chave que os sistemas partilham{0}.', { 0: d.ciberseguranca ? tx(' e passam pela Cibersegurança') : '' })}</p>
        <div className="table-responsive">
          <table className="table align-middle">
            <thead><tr><th>{tx('Sistema')}</th><th>{tx('Endereço da API')}</th><th>{tx('Endereço do painel')}</th><th>{tx('Estado')}</th></tr></thead>
            <tbody>
              {d.sistemas.map((s, i) => (
                <tr key={s.sistema}>
                  <td className="fw-bold text-nowrap"><i className={`fa ${ICONES[s.sistema]} me-2`} style={{ color: CORES[s.sistema] }} />{s.nome}</td>
                  <td><input className="form-control form-control-sm" value={s.api} onChange={(e) => mudar(i, 'api', e.target.value)} placeholder="http://…" aria-label={tx('API de {0}', { 0: s.nome })} /></td>
                  <td><input className="form-control form-control-sm" value={s.painel} onChange={(e) => mudar(i, 'painel', e.target.value)} placeholder="http://…" aria-label={tx('Painel de {0}', { 0: s.nome })} /></td>
                  <td className="small text-nowrap">{estado[s.sistema] ? (estado[s.sistema].responde ? <span className="badge bg-success"><i className="fa fa-check me-1" />{tx('responde')}</span> : <span className="text-danger" title={estado[s.sistema].erro}><i className="fa fa-times-circle me-1" />{estado[s.sistema].erro}</span>) : <span className="text-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="d-flex gap-2">
          <button type="button" className="btn btn-white" onClick={detectar} disabled={aDetectar}><i className={`fa ${aDetectar ? 'fa-spinner fa-spin' : 'fa-satellite-dish'} me-1`} />{tx('Detectar os sistemas')}</button>
          <button type="button" className="btn btn-theme" onClick={guardar}><i className="fa fa-save me-1" />{tx('Guardar')}</button>
        </div>
        <p className="small text-muted mt-2 mb-0">{tx('Os sistemas instalados neste servidor estão nas portas 3001 (Gestão Escolar), 3002 (Pessoal), 3003 (Gestão do Site), 3004 (Biblioteca) e 3005 (Cibersegurança). Num servidor diferente, escreva o endereço dele (ex.: http://10.0.0.5:3001). Com a Cibersegurança instalada, os pedidos passam por ela.')}</p>
      </Painel>
    </>
  )
}

// o que o Comandante decide e o que delega, em cada sistema (fica guardado no próprio sistema, onde se decide)
export function DelegacoesComandante() {
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [aGuardar, setAGuardar] = useState('')
  const carregar = useCallback(() => api('/comandante/delegacoes').then((x) => { setErro(''); setD(x) }).catch((e) => setErro(e.message)), [])
  useEffect(() => { carregar() }, [carregar])
  const guardar = async (s, escolhas) => {
    setAGuardar(s.sistema)
    try {
      await api(`/comandante/${s.sistema}/delegacoes`, { metodo: 'PUT', corpo: escolhas })
      setAviso({ texto: tx('{0}: guardado. As decisões delegadas passam já para quem as recebeu.', { 0: s.nome }) })
      carregar()
    } catch (e) {
      setAviso({ tipo: 'erro', texto: e.message })
    } finally {
      setAGuardar('')
    }
  }
  return (
    <>
      <CabecalhoPagina titulo={tx('O que decido e o que delego')} subtitulo={tx('por cada tipo de decisão, decide o Comandante ou quem ele escolher; o que delegar sai de «Por decidir»')} migalhas={[{ rotulo: tx('Comandante'), para: '/' }, { rotulo: tx('Delegações') }]} />
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {erro && <Erro texto={erro} onRepetir={carregar} />}
      {!d && !erro && <Carregando />}
      {d?.sistemas.length === 0 && <div className="alert alert-light border">{tx('Nenhum sistema com decisões para delegar está ligado.')} <Link to="/ligacoes">{tx('Ligar os sistemas')}</Link></div>}
      <div className="row">
        {d?.sistemas.map((s) => (
          <div key={s.sistema} className="col-xl-6">
            <Painel titulo={<Selo s={s} />}>
              {s.ok
                ? <FormDelegacoes key={JSON.stringify(s.categorias)} dados={s} aGuardar={aGuardar === s.sistema} aoGuardar={(escolhas) => guardar(s, escolhas)} />
                : <div className="alert alert-warning py-2 small mb-0"><i className="fa fa-plug me-1" />{tx('sem ligação')} — {s.erro}</div>}
            </Painel>
          </div>
        ))}
      </div>
    </>
  )
}
