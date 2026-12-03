import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Janela, Painel } from '../../componentes/Ui'
import { confirmar } from '../../../portal/dialogos'
import { descarregarCsv } from '../academico/documentos/csv'
import Capa from '../../../portal/biblioteca/Capa'
import { nomeTipo } from './comum'
import ProcurarLeitor, { FotoLeitor } from './ProcurarLeitor'
import { t as tx, localAtual } from '../../../i18n/linguas'

const dia = (iso) => (iso ? new Date(iso).toLocaleDateString(localAtual()) : '—')
const SEPARADORES = { ativos: tx('Emprestados'), atrasados: tx('Em atraso'), reservas: tx('Reservas'), historico: tx('Histórico') }

// balcão da biblioteca: emprestar e devolver pelo código do exemplar; listas e avisos de atraso
function Circulacao() {
  const [params, setParams] = useSearchParams()
  const gere = useSessao().pode('biblioteca.gerir')
  const estado = SEPARADORES[params.get('estado')] ? params.get('estado') : 'ativos'
  const [lista, setLista] = useState(null)
  const [aviso, setAviso] = useState(null)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  const [reservas, setReservas] = useState(null)
  const [janela, setJanela] = useState('') // 'emprestar' | 'devolver'
  const carregar = useCallback(() => {
    api('/biblioteca/reservas').then(setReservas).catch(falhou)
    if (estado !== 'reservas') api(`/biblioteca/emprestimos?estado=${estado}`).then(setLista).catch(falhou)
  }, [estado, falhou])
  useEffect(() => { carregar() }, [carregar])

  const renovar = (e) => api(`/biblioteca/emprestimos/${e.id}/renovar`, { metodo: 'POST' }).then((r) => { setAviso({ texto: tx('Renovado até {0}.', { 0: dia(r.prazo) }) }); carregar() }).catch(falhou)
  async function devolver(e) {
    if (!(await confirmar(tx('Registar a devolução de "{0}" ({1}) por {2}?', { 0: e.exemplar.obra.titulo, 1: e.exemplar.codigo, 2: e.leitor.nome }), { titulo: tx('Devolução'), botao: tx('Devolvido') }))) return
    await api('/biblioteca/devolucoes', { metodo: 'POST', corpo: { id: e.id } }).then(() => { setAviso({ texto: tx('Devolução registada.') }); carregar() }).catch(falhou)
  }
  async function avisarAtrasados() {
    if (!(await confirmar(tx('Avisar no portal (e por e-mail, para quem o recebe) todos os leitores com livros fora do prazo?'), { titulo: tx('Avisar atrasos'), botao: tx('Avisar') }))) return
    await api('/biblioteca/avisar-atrasos', { metodo: 'POST' }).then((r) => setAviso({ texto: r.leitores ? tx('{0} leitor(es) avisado(s) de {1} livro(s) em atraso.', { 0: r.leitores, 1: r.emprestimos }) : tx('Não há livros em atraso.') })).catch(falhou)
  }
  const exportar = () => descarregarCsv(`biblioteca-${estado}`, [
    ['Código', 'Obra', 'Leitor', 'N.º', 'Emprestado', 'Prazo', 'Devolvido', 'Dias de atraso', 'Renovações'],
    ...lista.map((e) => [e.exemplar.codigo, e.exemplar.obra.titulo, e.leitor.nome, e.leitor.numero, dia(e.emprestadoEm), dia(e.prazo), dia(e.devolvidoEm), e.diasAtraso || '', e.renovacoes]),
  ])

  return (
    <>
      <CabecalhoPagina titulo={tx('Empréstimos')} subtitulo={tx('balcão da biblioteca')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Empréstimos') }]}>
        {/* o balcão (emprestar e devolver) é de quem gere a biblioteca; quem consulta vê as listas */}
        {gere && <div className="d-flex gap-2">
          <button type="button" className="btn btn-white" onClick={avisarAtrasados}><i className="fa fa-bell me-1 text-danger" />{tx('Avisar atrasos')}</button>
          <button type="button" className="btn btn-white" onClick={() => setJanela('devolver')}><i className="fa fa-undo me-1" />{tx('Devolução')}</button>
          <button type="button" className="btn btn-theme" onClick={() => setJanela('emprestar')}><i className="fa fa-hand-holding me-1" />{tx('Novo empréstimo')}</button>
        </div>}
      </CabecalhoPagina>
      {janela === 'emprestar' && <Emprestar fechar={() => setJanela('')} feito={(t) => { setAviso({ texto: t }); setJanela(''); carregar() }} falhou={falhou} />}
      {janela === 'devolver' && <Devolver fechar={() => setJanela('')} feito={(t) => { setAviso({ texto: t }); carregar() }} falhou={falhou} />}
      <ul className="nav nav-tabs">
        {Object.entries(SEPARADORES).map(([k, v]) => (
          <li key={k} className="nav-item"><button type="button" className={`nav-link ${estado === k ? 'active' : ''}`} onClick={() => setParams(k === 'ativos' ? {} : { estado: k })}>{v}{k === 'reservas' && reservas?.length > 0 && <span className="badge bg-purple ms-1">{reservas.length}</span>}</button></li>
        ))}
      </ul>
      {estado === 'reservas' ? <Reservas l={reservas} recarregar={carregar} avisar={setAviso} falhou={falhou} /> : (
      <Painel titulo={lista ? `${SEPARADORES[estado]} (${lista.length})` : SEPARADORES[estado]} corpo={false} acoes={lista?.length > 0 && <button type="button" className="btn btn-xs btn-white" onClick={exportar}><i className="fa fa-file-excel me-1 text-success" />{tx('Excel')}</button>}>
        {!lista ? <Carregando /> : (
          <div className="table-responsive">
            <table className="table table-striped align-middle mb-0">
              <thead><tr><th>{tx('Obra')}</th><th>{tx('Leitor')}</th><th>{tx('Emprestado')}</th><th>{estado === 'historico' ? tx('Devolvido') : tx('Prazo')}</th><th /></tr></thead>
              <tbody>
                {lista.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">{estado === 'atrasados' ? tx('Nenhum livro em atraso.') : tx('Nada a mostrar.')}</td></tr>}
                {lista.map((e) => (
                  <tr key={e.id} className={e.emAtraso ? 'table-danger' : ''}>
                    <td><Link to={`/biblioteca/obras/${e.exemplar.obra.id}`} className="fw-bold text-body" translate="no">{e.exemplar.obra.titulo}</Link><div className="small text-muted font-monospace">{e.exemplar.codigo}</div></td>
                    <td>{e.leitor.nome}<div className="small text-muted">{e.leitor.numero} · {nomeTipo(e.leitor.tipo)}{e.leitor.contacto ? ` · ${e.leitor.contacto}` : ''}</div></td>
                    <td className="small">{dia(e.emprestadoEm)}</td>
                    <td className="small">
                      {estado === 'historico' ? (e.devolvidoEm ? dia(e.devolvidoEm) : <span className="badge bg-info">{tx('Emprestado')}</span>) : <>{dia(e.prazo)}{e.renovacoes > 0 && <span className="text-muted"> {tx('· renovado')} {e.renovacoes}×</span>}</>}
                      {e.emAtraso && <span className="badge bg-danger ms-1">{e.diasAtraso} {tx('dia(s) de atraso')}</span>}
                    </td>
                    <td className="text-end text-nowrap">
                      {e.ativo && <button type="button" className="btn btn-xs btn-white me-1" disabled={!e.podeRenovar} onClick={() => renovar(e)} title={e.podeRenovar ? tx('Renovar o prazo') : tx('Já não se pode renovar')}><i className="fa fa-redo me-1" />{tx('Renovar')}</button>}
                      {e.ativo && gere && <button type="button" className="btn btn-xs btn-theme" onClick={() => devolver(e)}><i className="fa fa-undo me-1" />{tx('Devolver')}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Painel>
      )}
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

// reservas feitas no portal: separar o livro (o leitor é avisado), emprestar quando vem levantar, ou cancelar
function Reservas({ l, recarregar, avisar, falhou }) {
  const preparar = (r) => api(`/biblioteca/reservas/${r.id}/preparar`, { metodo: 'POST' }).then(() => { avisar({ texto: tx('{0} foi avisado de que o livro está pronto a levantar.', { 0: r.leitor.nome }) }); recarregar() }).catch(falhou)
  async function emprestar(r) {
    const codigo = r.naEstante[0]?.codigo
    if (!(await confirmar(tx('Emprestar "{0}" ({1}) a {2}?', { 0: r.obra.titulo, 1: codigo, 2: r.leitor.nome }), { titulo: tx('Levantamento'), botao: tx('Emprestar') }))) return
    await api('/biblioteca/emprestimos', { metodo: 'POST', corpo: { codigo, contaId: r.leitor.id } }).then((e) => { avisar({ texto: tx('Emprestado até {0}. Reserva atendida.', { 0: dia(e.prazo) }) }); recarregar() }).catch(falhou)
  }
  async function cancelar(r) {
    if (!(await confirmar(tx('Cancelar a reserva de "{0}" feita por {1}? O leitor é avisado.', { 0: r.obra.titulo, 1: r.leitor.nome }), { titulo: tx('Cancelar reserva'), botao: tx('Cancelar reserva'), perigo: true }))) return
    await api(`/biblioteca/reservas/${r.id}/cancelar`, { metodo: 'POST' }).then(recarregar).catch(falhou)
  }
  return (
    <Painel titulo={l ? tx('Reservas ({0})', { 0: l.length }) : tx('Reservas')} corpo={false}>
      {!l ? <Carregando /> : (
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead><tr><th>{tx('Obra')}</th><th>{tx('Leitor')}</th><th>{tx('Pedida')}</th><th>{tx('Estado')}</th><th>{tx('Na estante')}</th><th /></tr></thead>
            <tbody>
              {l.length === 0 && <tr><td colSpan={6} className="text-center text-muted py-4">{tx('Não há reservas por atender.')}</td></tr>}
              {l.map((r) => (
                <tr key={r.id} className={r.expirada ? 'table-warning' : ''}>
                  <td>
                    <div className="d-flex align-items-center gap-2">
                      <div style={{ width: 34, flex: '0 0 34px' }}><Capa o={r.obra} /></div>
                      <div><Link to={`/biblioteca/obras/${r.obra.id}`} className="fw-bold text-body" translate="no">{r.obra.titulo}</Link><div className="small text-muted" translate="no">{r.obra.cota}</div></div>
                    </div>
                  </td>
                  <td>{r.leitor.nome}<div className="small text-muted">{r.leitor.numero}</div></td>
                  <td className="small">{dia(r.criadaEm)}</td>
                  <td>
                    {r.estado === 'pendente' ? <span className="badge bg-warning text-dark">{tx('Por separar')}</span> : <span className="badge bg-purple">{tx('Separado até')} {dia(r.levantarAte)}</span>}
                    {r.expirada && <div className="small text-danger">{tx('Prazo para levantar passou')}</div>}
                  </td>
                  <td className="small">{r.naEstante.length ? r.naEstante.map((x) => <div key={x.codigo}><span className="font-monospace">{x.codigo}</span>{x.localizacao && <span className="text-muted"> · {x.localizacao}</span>}</div>) : <span className="text-muted">{tx('todos emprestados')}</span>}</td>
                  <td className="text-end text-nowrap">
                    {r.estado === 'pendente' && <button type="button" className="btn btn-xs btn-white me-1" disabled={!r.naEstante.length} onClick={() => preparar(r)} title={tx('Separar o livro e avisar o leitor')}><i className="fa fa-box me-1" />{tx('Separar')}</button>}
                    <button type="button" className="btn btn-xs btn-theme me-1" disabled={!r.naEstante.length} onClick={() => emprestar(r)}><i className="fa fa-hand-holding me-1" />{tx('Emprestar')}</button>
                    <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => cancelar(r)} aria-label={tx('Cancelar reserva')}><i className="fa fa-times" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Painel>
  )
}

/*
  Novo empréstimo, numa janela e em três passos: 1. o leitor (com quantos livros já tem e se tem atrasos); 2. os
  livros — procura-se pelo título, pelo autor ou pelo código (o leitor de código de barras escreve o código e o Enter
  junta-o), e de cada obra vai um exemplar que esteja na estante; 3. confirmar: emprestam-se todos de uma vez.
*/
function Emprestar({ fechar, feito, falhou }) {
  const [passo, setPasso] = useState(0)
  const [leitor, setLeitor] = useState(null)
  const [q, setQ] = useState('')
  const [obras, setObras] = useState([])
  const [livros, setLivros] = useState([]) // [{ codigo, titulo, cota }]
  const [aEnviar, setAEnviar] = useState(false)
  const livresDoLeitor = leitor ? Math.max(0, (leitor.maximo ?? 0) - (leitor.emprestados ?? 0)) : 0
  useEffect(() => {
    if (passo !== 1 || q.trim().length < 2) return undefined
    const t = setTimeout(() => api(`/biblioteca/obras?${new URLSearchParams({ q: q.trim() })}`).then((l) => setObras(l.slice(0, 8))).catch(falhou), 250)
    return () => clearTimeout(t)
  }, [q, passo, falhou])
  const naEstante = (o) => o.exemplares.filter((x) => ['bom', 'danificado'].includes(x.estado) && !x.emprestimo && !x.emConsulta && !livros.some((l) => l.codigo === x.codigo))
  const juntar = (codigo, o) => {
    if (livros.length >= livresDoLeitor) return falhou(new Error(tx('Este leitor só pode levar mais {0} livro(s).', { 0: livresDoLeitor })))
    setLivros((l) => [...l, { codigo, titulo: o?.titulo ?? codigo, cota: o?.cota ?? '' }])
    setQ('')
    setObras([])
  }
  // o código lido pela pistola (ou escrito): procura a obra desse exemplar
  const porCodigo = () => {
    const c = q.trim().toUpperCase()
    if (!c) return
    const o = obras.find((x) => x.exemplares.some((e) => e.codigo.toUpperCase() === c))
    if (o) return juntar(o.exemplares.find((e) => e.codigo.toUpperCase() === c).codigo, o)
    api(`/biblioteca/obras?${new URLSearchParams({ q: c })}`).then((l) => {
      const ob = l.find((x) => x.exemplares.some((e) => e.codigo.toUpperCase() === c))
      if (!ob) return falhou(new Error(tx('Não há nenhum exemplar com o código {0}.', { 0: c })))
      juntar(ob.exemplares.find((e) => e.codigo.toUpperCase() === c).codigo, ob)
    }).catch(falhou)
  }
  async function emprestar() {
    setAEnviar(true)
    const feitos = []
    try {
      for (const l of livros) {
        const r = await api('/biblioteca/emprestimos', { metodo: 'POST', corpo: { codigo: l.codigo, ...(leitor.externo ? { leitorId: leitor.id } : { contaId: leitor.id }) } })
        feitos.push(r)
      }
      feito(tx('{0} livro(s) emprestado(s) a {1} até {2}.', { 0: feitos.length, 1: leitor.nome, 2: dia(feitos[0]?.prazo) }))
    } catch (falha) {
      if (feitos.length) setLivros((l) => l.slice(feitos.length))
      falhou(falha)
    } finally { setAEnviar(false) }
  }
  const PASSOS = [tx('Leitor'), tx('Livros'), tx('Confirmar')]
  const pode = [Boolean(leitor) && !leitor.atrasados && livresDoLeitor > 0, livros.length > 0, true]
  return (
    <Janela larga titulo={<><i className="fa fa-hand-holding me-2" />{tx('Novo empréstimo')}</>} onFechar={fechar}
      rodape={<>
        {passo > 0 ? <button type="button" className="btn btn-white me-auto" onClick={() => setPasso(passo - 1)}>{tx('Voltar')}</button> : <button type="button" className="btn btn-white me-auto" onClick={fechar}>{tx('Cancelar')}</button>}
        {passo < 2
          ? <button type="button" className="btn btn-theme" disabled={!pode[passo]} onClick={() => setPasso(passo + 1)}>{tx('Continuar')}</button>
          : <button type="button" className="btn btn-theme" disabled={aEnviar} onClick={emprestar}><i className="fa fa-check me-1" />{aEnviar ? tx('A registar…') : tx('Emprestar {0} livro(s)', { 0: livros.length })}</button>}
      </>}>
      <ul className="nav nav-pills mb-3">
        {PASSOS.map((p, i) => <li key={p} className="nav-item"><span className={`nav-link py-1 ${i === passo ? 'active' : i < passo ? 'text-success' : 'text-muted'}`}>{i < passo ? <i className="fa fa-check me-1" /> : `${i + 1}. `}{p}</span></li>)}
      </ul>
      {passo === 0 && (
        <>
          <label className="form-label" htmlFor="emp-leitor">{tx('Quem leva os livros')}</label>
          <ProcurarLeitor id="emp-leitor" leitor={leitor} escolher={(l) => { setLeitor(l); setLivros([]) }} falhou={falhou} semVisitantes naJanela />
          <div className="small text-muted mt-1">{tx('Estudantes e docentes, todo o efectivo da Escola (militares e civis, do Sistema de Pessoal) e leitores externos. Os visitantes só lêem nas salas de leitura.')}</div>
          {leitor && (
            <div className={`alert mt-3 mb-0 ${leitor.atrasados ? 'alert-danger' : livresDoLeitor ? 'alert-success' : 'alert-warning'}`}>
              <div className="d-flex align-items-center gap-2"><FotoLeitor l={leitor} tamanho={48} /><span><b>{leitor.nome}</b> · {leitor.numero} · {nomeTipo(leitor.tipo)}</span></div>
              <div className="small">{leitor.atrasados ? tx('Tem {0} livro(s) em atraso: só leva mais depois de os devolver.', { 0: leitor.atrasados }) : livresDoLeitor ? tx('Tem {0} de {1} livro(s): pode levar mais {2}.', { 0: leitor.emprestados ?? 0, 1: leitor.maximo ?? 0, 2: livresDoLeitor }) : tx('Já tem o máximo de livros ({0}).', { 0: leitor.maximo ?? 0 })}</div>
            </div>
          )}
        </>
      )}
      {passo === 1 && (
        <>
          <label className="form-label" htmlFor="emp-q">{tx('Procurar o livro')}</label>
          <input id="emp-q" className="form-control" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); porCodigo() } }} placeholder={tx('Título, autor ou código do exemplar (a pistola lê a etiqueta)')} autoComplete="off" />
          {obras.length > 0 && (
            <div className="list-group mt-2">
              {obras.map((o) => {
                const livres = naEstante(o)
                return (
                  <button key={o.id} type="button" className="list-group-item list-group-item-action d-flex align-items-center gap-2" disabled={!livres.length} onClick={() => juntar(livres[0].codigo, o)}>
                    <div style={{ width: 30, flex: '0 0 30px' }}><Capa o={o} /></div>
                    <span className="flex-grow-1"><b translate="no">{o.titulo}</b><span className="d-block small text-muted" translate="no">{[o.autores.join('; '), o.cota].filter(Boolean).join(' · ')}</span></span>
                    {livres.length ? <span className="badge bg-success">{tx('{0} na estante', { 0: livres.length })}</span> : <span className="badge bg-secondary">{tx('nenhum na estante')}</span>}
                  </button>
                )
              })}
            </div>
          )}
          <h6 className="mt-3">{tx('Livros a emprestar ({0} de {1})', { 0: livros.length, 1: livresDoLeitor })}</h6>
          {livros.length === 0 && <p className="text-muted small mb-0">{tx('Ainda nenhum. Procure acima.')}</p>}
          <ul className="list-group">
            {livros.map((l) => <li key={l.codigo} className="list-group-item d-flex align-items-center gap-2"><span className="flex-grow-1"><b translate="no">{l.titulo}</b> <span className="small text-muted font-monospace">{l.codigo}</span></span><button type="button" className="btn btn-xs btn-white text-danger" onClick={() => setLivros(livros.filter((x) => x.codigo !== l.codigo))} aria-label={tx('Tirar {0}', { 0: l.titulo })}><i className="fa fa-times" /></button></li>)}
          </ul>
        </>
      )}
      {passo === 2 && (
        <>
          <div className="d-flex align-items-center gap-2 mb-2"><FotoLeitor l={leitor} tamanho={48} /><span>{tx('Emprestar a')} <b>{leitor.nome}</b> ({leitor.numero}):</span></div>
          <ul className="list-group mb-2">{livros.map((l) => <li key={l.codigo} className="list-group-item"><b translate="no">{l.titulo}</b> <span className="small text-muted font-monospace">{l.codigo}</span></li>)}</ul>
          <div className="small text-muted">{tx('O prazo é o das regras da biblioteca para este tipo de leitor; o leitor vê-o no portal e é avisado antes de acabar.')}</div>
        </>
      )}
    </Janela>
  )
}

// a devolução: o código (pela pistola, o Enter regista) — pode devolver vários seguidos sem fechar a janela
function Devolver({ fechar, feito, falhou }) {
  const [codigo, setCodigo] = useState('')
  const [feitos, setFeitos] = useState([])
  async function enviar(e) {
    e.preventDefault()
    try {
      const r = await api('/biblioteca/devolucoes', { metodo: 'POST', corpo: { codigo } })
      const t = tx('"{0}" devolvido por {1}{2}.', { 0: r.exemplar.obra.titulo, 1: r.leitor.nome, 2: r.diasAtrasoNaDevolucao ? `, com ${r.diasAtrasoNaDevolucao} dia(s) de atraso` : '' })
      setFeitos((l) => [t, ...l])
      feito(t)
      setCodigo('')
    } catch (falha) {
      falhou(falha)
    }
  }
  return (
    <Janela titulo={<><i className="fa fa-undo me-2" />{tx('Devolução')}</>} onFechar={fechar} rodape={<button type="button" className="btn btn-white" onClick={fechar}>{tx('Fechar')}</button>}>
      <form onSubmit={enviar}>
        <label className="form-label" htmlFor="dev-codigo">{tx('Código do exemplar')}</label>
        <div className="input-group">
          <input id="dev-codigo" className="form-control font-monospace" autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder={tx('BIB-000001')} required />
          <button type="submit" className="btn btn-theme">{tx('Devolver')}</button>
        </div>
        <div className="small text-muted mt-2">{tx('Com o leitor de código de barras: o código entra no campo e o Enter regista. Pode devolver vários seguidos.')}</div>
      </form>
      {feitos.length > 0 && <ul className="small mt-3 mb-0 ps-3">{feitos.map((t, i) => <li key={i} className="text-success">{t}</li>)}</ul>}
    </Janela>
  )
}

export default Circulacao
