import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import EscolhaPesquisa from '../../componentes/EscolhaPesquisa'
import { t as tx } from '../../../i18n/linguas'

/*
  O Sistema do Comandante: a Escola inteira num só lugar, sem entrar em cada sistema. Pergunta a todos os sistemas
  ligados (Gestão Escolar, Gestão do Site, Biblioteca, Revista, Cibersegurança) e junta tudo:
    Visão geral — o ano lectivo (turmas, discentes, aproveitamento, assiduidade, discentes em risco, pautas em
      atraso, cadeiras sem docente), o site, a biblioteca e a revista;
    Por decidir — o que espera por ele em todos os sistemas, numa só lista (aprova, recusa, manda mudar: a decisão
      fica feita no próprio sistema);
    Utilizadores — todas as contas de todos os sistemas numa só tabela (bloquear, desbloquear, mudar o papel);
    Actividade — o que se fez em todos os sistemas, por ordem.
*/
const ICONES = { escolar: 'fa-graduation-cap', site: 'fa-globe', biblioteca: 'fa-book', revista: 'fa-newspaper', ciberseguranca: 'fa-shield-alt' }
const CORES = { escolar: '#861d0c', site: '#4a5b25', biblioteca: '#7a4a22', revista: '#7a1f4e', ciberseguranca: '#121212' }
const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '')
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const n = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-PT'))
const pc = (v) => (v === null || v === undefined ? '—' : `${v}%`)
const ESTADO_CONTA = (u) => (u.aprovacao ? ['bg-warning text-dark', tx('À espera de aprovação')] : u.ativo ? ['bg-success', tx('Activa')] : ['bg-danger', tx('Bloqueada')])
const Selo = ({ s }) => <span className="badge" style={{ background: CORES[s.sistema] ?? '#555' }}><i className={`fa ${ICONES[s.sistema] ?? 'fa-server'} me-1`} />{s.nome}</span>
const Numero = ({ rotulo, valor, nota, cor, alerta, col = 'col-xl-3 col-md-4 col-6' }) => (
  <div className={`${col} mb-3`}>
    <div className="card h-100" style={{ borderTop: `3px solid ${alerta ? '#b42318' : cor ?? '#121212'}` }}>
      <div className="card-body py-2">
        <div className="small text-muted text-uppercase" style={{ letterSpacing: '.06em', fontSize: 11 }}>{rotulo}</div>
        <div className="fs-3 fw-bold" style={{ color: alerta ? '#b42318' : undefined }}>{valor}</div>
        {nota && <div className="small text-muted">{nota}</div>}
      </div>
    </div>
  </div>
)

// tudo de todos os sistemas (um pedido; actualiza-se sozinho de minuto a minuto)
function useGeral() {
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const carregar = useCallback(() => api('/comandante/geral').then((x) => { setErro(''); setD(x) }).catch((e) => setErro(e.message)), [])
  useEffect(() => { carregar(); const t = setInterval(carregar, 60_000); return () => clearInterval(t) }, [carregar])
  return [d, erro, carregar]
}

const VISTAS = [['/', 'fa-chart-pie', tx('Visão geral')], ['/decidir', 'fa-stamp', tx('Por decidir')], ['/contas', 'fa-users-cog', tx('Utilizadores')], ['/actividade', 'fa-history', tx('Actividade')]]

export function PainelComandante({ vista = 'geral' }) {
  const [d, erro, carregar] = useGeral()
  const [aviso, setAviso] = useState(null)
  if (erro) return <Erro texto={erro} onRepetir={carregar} />
  if (!d) return <Carregando texto={tx('A reunir a informação de todos os sistemas…')} />
  const itens = d.sistemas.flatMap((s) => s.itens.map((x) => ({ ...x, sistema: s.sistema, nomeSistema: s.nome, painel: s.painel })))
  const utilizadores = d.sistemas.flatMap((s) => s.utilizadores.map((u) => ({ ...u, sis: s })))
  const titulo = { geral: tx('A Escola num só lugar'), decidir: tx('O que espera pela sua decisão'), utilizadores: tx('Os utilizadores de todos os sistemas'), actividade: tx('O que se fez em todos os sistemas') }[vista]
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
      {vista === 'utilizadores' && <Utilizadores lista={utilizadores} sistemas={d.sistemas} carregar={carregar} setAviso={setAviso} />}
      {vista === 'actividade' && <Actividade sistemas={d.sistemas} />}
    </>
  )
}

// a primeira resposta de qualquer sistema com essa parte (a Gestão completa responde pela escola, o site e a biblioteca)
const parte = (d, k) => d.sistemas.map((s) => s.resumo?.[k]).find(Boolean) ?? null

function VisaoGeral({ d, itens }) {
  const escola = parte(d, 'escola')
  const site = parte(d, 'site')
  const bib = parte(d, 'biblioteca')
  const rev = parte(d, 'revista')
  const g = escola?.geral
  return (
    <>
      <Painel titulo={tx('À espera da sua decisão: {0}', { 0: itens.length })}>
        <div className="d-flex flex-wrap gap-2 align-items-center">
          {d.sistemas.map((s) => <Link key={s.sistema} to="/decidir" className="text-decoration-none"><span className="badge fs-6 fw-normal" style={{ background: CORES[s.sistema] }}><i className={`fa ${ICONES[s.sistema]} me-1`} />{s.nome}: <b>{s.itens.length}</b></span></Link>)}
          {itens.length > 0 && <Link to="/decidir" className="btn btn-sm btn-theme ms-auto"><i className="fa fa-stamp me-1" />{tx('Decidir agora')}</Link>}
        </div>
      </Painel>

      {escola && (
        <Painel titulo={<><i className="fa fa-graduation-cap me-2" style={{ color: CORES.escolar }} />{tx('Ensino — ano lectivo {0}', { 0: escola.anoLetivo ?? '—' })}</>}>
          <div className="row">
            <Numero cor={CORES.escolar} rotulo={tx('Discentes')} valor={n(g.estudantes)} nota={tx('{0} turma(s)', { 0: g.turmas })} />
            <Numero cor={CORES.escolar} rotulo={tx('Cadeiras')} valor={n(g.cadeiras)} nota={g.cadeirasSemDocente ? tx('{0} sem docente', { 0: g.cadeirasSemDocente }) : tx('todas com docente')} alerta={g.cadeirasSemDocente > 0} />
            <Numero cor={CORES.escolar} rotulo={tx('Aproveitamento')} valor={pc(g.taxaAprovacao)} nota={tx('assiduidade {0}', { 0: pc(g.assiduidade) })} />
            <Numero cor={CORES.escolar} rotulo={tx('Discentes em risco')} valor={n(g.emRisco)} nota={tx('{0} pauta(s) em atraso', { 0: g.pautasEmAtraso })} alerta={g.emRisco > 0 || g.pautasEmAtraso > 0} />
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
            <Numero col="col-6" cor={CORES.site} rotulo={tx('Visitas hoje')} valor={n(site.visitas?.hoje?.visitantes ?? site.visitas?.hoje)} />
            <Numero col="col-6" cor={CORES.site} rotulo={tx('Últimos 30 dias')} valor={n(site.visitas?.mes?.visitantes ?? site.visitas?.mes)} />
          </div>
          <ul className="list-unstyled small mb-2">{Object.entries(site.totais ?? {}).map(([k, v]) => <li key={k} className="d-flex justify-content-between border-bottom py-1"><span className="text-capitalize">{k}</span><b>{v}{site.rascunhos?.[k] ? <span className="text-muted fw-normal"> · {tx('{0} por publicar', { 0: site.rascunhos[k] })}</span> : null}</b></li>)}</ul>
        </Painel></div>}
        {bib && <div className="col-xl-4 col-lg-6"><Painel titulo={<><i className="fa fa-book me-2" style={{ color: CORES.biblioteca }} />{tx('A biblioteca')}</>}>
          <div className="row">
            <Numero col="col-6" cor={CORES.biblioteca} rotulo={tx('Obras')} valor={n(bib.obras)} nota={tx('{0} exemplares · {1} digitais', { 0: n(bib.exemplares), 1: n(bib.digitais) })} />
            <Numero col="col-6" cor={CORES.biblioteca} rotulo={tx('Empréstimos')} valor={n(bib.ativos)} nota={tx('{0} este mês', { 0: n(bib.emprestimosMes) })} />
            <Numero col="col-6" cor={CORES.biblioteca} rotulo={tx('Em atraso')} valor={n(bib.atrasados)} alerta={bib.atrasados > 0} />
            <Numero col="col-6" cor={CORES.biblioteca} rotulo={tx('Leitores')} valor={n(bib.leitores)} nota={tx('{0} reserva(s)', { 0: n(bib.reservas) })} />
          </div>
        </Painel></div>}
        {rev && <div className="col-xl-4 col-lg-6"><Painel titulo={<><i className="fa fa-newspaper me-2" style={{ color: CORES.revista }} />{tx('A revista (Angola — Rússia)')}</>}>
          <div className="row">
            <Numero col="col-6" cor={CORES.revista} rotulo={tx('Textos')} valor={n(rev.total)} nota={tx('{0} este ano', { 0: n(rev.desteAno) })} />
            <Numero col="col-6" cor={CORES.revista} rotulo={tx('Em decisão')} valor={n(rev.contagem?.em_decisao ?? 0)} nota={tx('{0} em avaliação', { 0: n(rev.contagem?.em_avaliacao ?? 0) })} />
            <Numero col="col-6" cor={CORES.revista} rotulo={tx('Aceitação')} valor={pc(rev.aceitacao)} />
            <Numero col="col-6" cor={CORES.revista} rotulo={tx('Avaliações atrasadas')} valor={n(rev.avaliacoesAtrasadas)} alerta={rev.avaliacoesAtrasadas > 0} />
          </div>
          {(rev.ultimos ?? []).length > 0 && <ul className="list-unstyled small mb-0">{rev.ultimos.slice(0, 5).map((x) => <li key={x.id} className="border-bottom py-1"><b>{x.titulo}</b><div className="text-muted">{[x.codigo, x.instituicao, dataHora(x.criadoEm)].filter(Boolean).join(' · ')}</div></li>)}</ul>}
        </Painel></div>}
      </div>
      {!escola && !site && !bib && !rev && <div className="alert alert-light border">{tx('Nenhum sistema respondeu com os seus números. Veja as ligações.')}</div>}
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

function Utilizadores({ lista, sistemas, carregar, setAviso }) {
  const [filtro, setFiltro] = useState('')
  const [estado, setEstado] = useState('')
  const [q, setQ] = useState('')
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const vistos = lista.filter((u) => (!filtro || u.sis.sistema === filtro) && (!estado || (estado === 'activa' ? u.ativo : !u.ativo)) && termos.every((t) => sem(`${u.nome} ${u.email} ${u.nomePapel} ${u.sis.nome}`).includes(t)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
  const accao = (u, a, papel) => api(`/comandante/${u.sis.sistema}/utilizadores`, { metodo: 'POST', corpo: { id: u.id, accao: a, ...(papel ? { papel } : {}) } })
    .then(() => { setAviso({ texto: a === 'bloquear' ? tx('{0} foi bloqueado em {1} (sessões terminadas).', { 0: u.nome, 1: u.sis.nome }) : a === 'desbloquear' ? tx('{0} foi desbloqueado em {1}.', { 0: u.nome, 1: u.sis.nome }) : tx('Papel de {0} mudado em {1}.', { 0: u.nome, 1: u.sis.nome }) }); carregar() })
    .catch((e) => setAviso({ tipo: 'erro', texto: e.message }))
  return (
    <Painel titulo={tx('Utilizadores ({0})', { 0: vistos.length })} corpo={false} acoes={<div className="d-flex gap-2 flex-wrap">
      <div style={{ width: 190 }}><EscolhaPesquisa opcoes={sistemas.map((s) => ({ valor: s.sistema, rotulo: s.nome }))} valor={filtro} aoMudar={setFiltro} placeholder={tx('Todos os sistemas')} rotulo={tx('Sistema')} /></div>
      <select className="form-select form-select-sm" style={{ width: 150 }} value={estado} onChange={(e) => setEstado(e.target.value)} aria-label={tx('Estado')}><option value="">{tx('Todas as contas')}</option><option value="activa">{tx('Activas')}</option><option value="bloqueada">{tx('Bloqueadas')}</option></select>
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
                <td className="small text-nowrap">{u.ultimoAcesso ? dataHora(u.ultimoAcesso) : '—'}</td>
                <td className="text-end text-nowrap">{u.papel !== 'comandante' && (u.ativo
                  ? <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => window.confirm(tx('Bloquear {0}? Sai logo do sistema e não volta a entrar até ser desbloqueado.', { 0: u.nome })) && accao(u, 'bloquear')}><i className="fa fa-lock me-1" />{tx('Bloquear')}</button>
                  : <button type="button" className="btn btn-sm btn-outline-success" onClick={() => accao(u, 'desbloquear')}><i className="fa fa-lock-open me-1" />{tx('Desbloquear')}</button>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Painel>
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
  useEffect(() => { api('/comandante/ligacoes').then(setD).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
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
            <thead><tr><th>{tx('Sistema')}</th><th>{tx('Endereço da API')}</th><th>{tx('Endereço do painel')}</th></tr></thead>
            <tbody>
              {d.sistemas.map((s, i) => (
                <tr key={s.sistema}>
                  <td className="fw-bold text-nowrap"><i className={`fa ${ICONES[s.sistema]} me-2`} style={{ color: CORES[s.sistema] }} />{s.nome}</td>
                  <td><input className="form-control form-control-sm" value={s.api} onChange={(e) => mudar(i, 'api', e.target.value)} placeholder="http://…" aria-label={tx('API de {0}', { 0: s.nome })} /></td>
                  <td><input className="form-control form-control-sm" value={s.painel} onChange={(e) => mudar(i, 'painel', e.target.value)} placeholder="http://…" aria-label={tx('Painel de {0}', { 0: s.nome })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-theme" onClick={guardar}><i className="fa fa-save me-1" />{tx('Guardar')}</button>
      </Painel>
    </>
  )
}
