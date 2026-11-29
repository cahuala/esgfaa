import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { descarregarCsv } from '../academico/documentos/csv'
import { nomeTipo } from './comum'
import ProcurarLeitor from './ProcurarLeitor'
import EditorHorario from './EditorHorario'
import { textoEstado } from '../../../utils/horarioBiblioteca'
import { t as tx, localAtual } from '../../../i18n/linguas'

const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString(localAtual(), { hour: '2-digit', minute: '2-digit' }) : '—')
const MOTIVOS = [tx('Leitura'), tx('Estudo'), tx('Pesquisa'), tx('Trabalho de grupo'), tx('Consulta de periódicos'), tx('Uso dos computadores')]
const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/*
  Salas de leitura: em cada sala, os lugares ocupados e quem lá está (estudantes, docentes, pessoal da Escola,
  leitores externos e visitantes), com os livros que tirou da estante para ler lá dentro. Regista-se a entrada,
  os livros (pelo código do exemplar) e a saída — à saída os livros voltam à estante. O histórico de cada dia.
*/
export default function Salas() {
  const gere = useSessao().pode('biblioteca.gerir')
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [entrada, setEntrada] = useState(null) // { salaId }
  const [sala, setSala] = useState(null) // { id?, nome, lugares, descricao, ativa }
  const [livro, setLivro] = useState(null) // a entrada (visita) a que se junta um livro
  const [separador, setSeparador] = useState('agora')
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  const [erro, setErro] = useState('')
  const carregar = useCallback(() => api('/biblioteca/salas').then((r) => { setErro(''); setD(r) }).catch((e) => setErro(e.message)), [])
  useEffect(() => {
    carregar()
    const t = setInterval(carregar, 30_000)
    return () => clearInterval(t)
  }, [carregar])

  const sair = (v) => api(`/biblioteca/entradas/${v.id}/saida`, { metodo: 'POST' }).then(() => { setAviso({ texto: tx('Saída de {0} registada.', { 0: v.nome }) }); carregar() }).catch(falhou)
  const voltou = (c) => api('/biblioteca/consultas/devolver', { metodo: 'POST', corpo: { consultaId: c.id } }).then(carregar).catch(falhou)

  if (!d) return erro ? <Erro texto={erro} onRepetir={carregar} /> : <Carregando />
  const ativas = d.salas.filter((s) => s.ativa)
  const ocupados = ativas.reduce((n, s) => n + s.ocupados, 0)
  const lugares = ativas.reduce((n, s) => n + s.lugares, 0)
  return (
    <>
      <CabecalhoPagina titulo={tx('Salas de leitura')} subtitulo={tx('quem está a ler, onde e com que livros')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Salas de leitura') }]}>
        {gere && ativas.length > 0 && <button type="button" className="btn btn-theme me-2" onClick={() => setEntrada({ salaId: ativas[0].id })}><i className="fa fa-sign-in-alt me-1" />{tx('Registar entrada')}</button>}
        {gere && <button type="button" className="btn btn-white" onClick={() => setSala({ nome: '', lugares: 20, descricao: '', ativa: true })}><i className="fa fa-plus me-1" />{tx('Nova sala')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />

      <div className="row">
        {[[tx('A ler agora'), ocupados, 'fa-book-reader', 'esg-w-vermelho'], [tx('Lugares livres'), Math.max(0, lugares - ocupados), 'fa-chair', 'esg-w-preto'], [tx('Entradas hoje'), d.hoje.visitas, 'fa-door-open', 'esg-w-dourado'], [tx('Livros lidos na sala hoje'), d.hoje.consultas, 'fa-book-open', 'esg-w-cinza']].map(([t, v, i, c]) => (
          <div key={t} className="col-xl-3 col-md-6">
            <div className={`widget widget-stats ${c}`}><div className="stats-icon"><i className={`fa ${i}`} /></div><div className="stats-info"><h4>{t.toUpperCase()}</h4><p>{v}</p></div></div>
          </div>
        ))}
      </div>

      <ul className="nav nav-tabs mb-3">
        <li className="nav-item"><button type="button" className={`nav-link ${separador === 'agora' ? 'active' : ''}`} onClick={() => setSeparador('agora')}><i className="fa fa-users me-1" />{tx('Agora')}</button></li>
        <li className="nav-item"><button type="button" className={`nav-link ${separador === 'historico' ? 'active' : ''}`} onClick={() => setSeparador('historico')}><i className="fa fa-history me-1" />{tx('Histórico')}</button></li>
      </ul>

      {separador === 'historico' ? <Historico falhou={falhou} /> : (
        <>
          {d.salas.length === 0 && <div className="alert alert-info">{tx('Ainda não há salas de leitura. Crie-as em «Nova sala» (o nome e o número de lugares).')}</div>}
          <div className="row">
            {d.salas.map((s) => (
              <div key={s.id} className="col-xl-6">
                <Painel titulo={<><i className="fa fa-door-open me-2" />{s.nome}{!s.ativa && <span className="badge bg-secondary ms-2">{tx('fechada')}</span>}</>} corpo={false}
                  acoes={<>
                    {gere && s.ativa && <button type="button" className="btn btn-xs btn-theme me-1" disabled={!s.livres} onClick={() => setEntrada({ salaId: s.id })}><i className="fa fa-sign-in-alt me-1" />{tx('Entrada')}</button>}
                    {gere && <button type="button" className="btn btn-xs btn-white" onClick={() => setSala(s)} aria-label={tx('Editar a sala')}><i className="fa fa-pen" /></button>}
                  </>}>
                  <div className="p-3 border-bottom">
                    <div className="d-flex justify-content-between small mb-1"><span>{tx('{0} de {1} lugares ocupados', { 0: s.ocupados, 1: s.lugares })}</span><span className={s.livres ? 'text-success' : 'text-danger fw-bold'}>{s.livres ? tx('{0} livre(s)', { 0: s.livres }) : tx('Cheia')}</span></div>
                    <div className="progress" style={{ height: 8 }}><div className={`progress-bar ${s.ocupados / s.lugares > 0.9 ? 'bg-danger' : s.ocupados / s.lugares > 0.7 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${Math.min(100, (s.ocupados / s.lugares) * 100)}%` }} /></div>
                    {s.estado && <div className={`small mt-2 ${s.estado.aberto ? 'text-success' : 'text-muted'}`}><i className={`fa ${s.estado.aberto ? 'fa-door-open' : 'fa-door-closed'} me-1`} />{textoEstado(s.estado)}{s.horario && ` · ${tx('horário próprio')}`}</div>}
                    {s.descricao && <div className="small text-muted mt-1">{s.descricao}</div>}
                  </div>
                  {s.presentes.length === 0 ? <p className="text-muted p-3 mb-0">{tx('Ninguém na sala.')}</p> : (
                    <div className="list-group list-group-flush">
                      {s.presentes.map((v) => (
                        <div key={v.id} className="list-group-item">
                          <div className="d-flex flex-wrap align-items-center gap-2">
                            <div className="flex-grow-1 min-w-0">
                              <b>{v.nome}</b> <span className="badge bg-light text-dark border">{nomeTipo(v.tipo)}</span>
                              <div className="small text-muted">{tx('entrou às {0}', { 0: hora(v.entrada) })}{v.lugar && ` · ${tx('lugar')} ${v.lugar}`}{v.motivo && ` · ${v.motivo}`}{v.documento && ` · ${v.documento}`}</div>
                            </div>
                            {gere && <button type="button" className="btn btn-xs btn-white" onClick={() => setLivro(v)}><i className="fa fa-book me-1" />{tx('+ Livro')}</button>}
                            {gere && <button type="button" className="btn btn-xs btn-theme" onClick={() => sair(v)}><i className="fa fa-sign-out-alt me-1" />{tx('Saída')}</button>}
                          </div>
                          {v.consultas.filter((c) => !c.fim).map((c) => (
                            <div key={c.id} className="d-flex align-items-center gap-2 small mt-1 ms-3">
                              <i className="fa fa-book-open text-theme" />
                              <span className="flex-grow-1 text-truncate" translate="no">{c.exemplar.titulo} <span className="text-muted font-monospace">{c.exemplar.codigo}</span></span>
                              {gere && <button type="button" className="btn btn-xs btn-white" onClick={() => voltou(c)} title={tx('O livro voltou à estante')}><i className="fa fa-check me-1 text-success" />{tx('voltou à estante')}</button>}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </Painel>
              </div>
            ))}
          </div>
        </>
      )}

      {entrada && <Entrada salas={ativas} inicial={entrada} fechar={() => setEntrada(null)} feito={(v) => { setEntrada(null); setAviso({ texto: tx('{0} entrou na sala {1}.', { 0: v.nome, 1: v.sala }) }); carregar() }} falhou={falhou} />}
      {sala && <EditarSala sala={sala} fechar={() => setSala(null)} feito={(r) => { setSala(null); setD(r) }} falhou={falhou} />}
      {livro && <JuntarLivro visita={livro} fechar={() => setLivro(null)} feito={() => { setLivro(null); carregar() }} falhou={falhou} />}
    </>
  )
}

function Entrada({ salas, inicial, fechar, feito, falhou }) {
  const [f, setF] = useState({ salaId: inicial.salaId, modo: 'leitor', nome: '', documento: '', motivo: MOTIVOS[0], lugar: '' })
  const [leitor, setLeitor] = useState(null)
  const [aEnviar, setAEnviar] = useState(false)
  async function enviar(e) {
    e.preventDefault()
    if (f.modo === 'leitor' && !leitor) return falhou(new Error(tx('Escolha o leitor (ou registe um visitante).')))
    setAEnviar(true)
    try {
      const quem = f.modo === 'leitor' ? (leitor.externo ? { leitorId: leitor.id } : { contaId: leitor.id }) : { nome: f.nome, documento: f.documento }
      feito(await api('/biblioteca/entradas', { metodo: 'POST', corpo: { salaId: Number(f.salaId), ...quem, motivo: f.motivo, lugar: f.lugar } }))
    } catch (falha) { falhou(falha) } finally { setAEnviar(false) }
  }
  return (
    <Janela titulo={<><i className="fa fa-sign-in-alt me-2" />{tx('Registar entrada')}</>} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="submit" form="form-entrada" className="btn btn-theme" disabled={aEnviar}>{tx('Registar entrada')}</button></>}>
      <form id="form-entrada" onSubmit={enviar}>
        <div className="mb-2"><label className="form-label" htmlFor="en-sala">{tx('Sala')}</label>
          <select id="en-sala" className="form-select" value={f.salaId} onChange={(e) => setF({ ...f, salaId: e.target.value })}>
            {salas.map((s) => <option key={s.id} value={s.id} disabled={!s.livres}>{s.nome} — {s.livres ? tx('{0} livre(s)', { 0: s.livres }) : tx('Cheia')}</option>)}
          </select>
        </div>
        <div className="btn-group w-100 mb-2" role="group">
          <button type="button" className={`btn ${f.modo === 'leitor' ? 'btn-dark' : 'btn-white'}`} onClick={() => setF({ ...f, modo: 'leitor' })}><i className="fa fa-id-card me-1" />{tx('Leitor (portal ou cartão)')}</button>
          <button type="button" className={`btn ${f.modo === 'visitante' ? 'btn-dark' : 'btn-white'}`} onClick={() => setF({ ...f, modo: 'visitante' })}><i className="fa fa-user me-1" />{tx('Visitante sem cartão')}</button>
        </div>
        {f.modo === 'leitor' ? (
          <div className="mb-2"><label className="form-label" htmlFor="en-leitor">{tx('Leitor')}</label><ProcurarLeitor id="en-leitor" leitor={leitor} escolher={setLeitor} falhou={falhou} /></div>
        ) : (
          <div className="row g-2 mb-2">
            <div className="col-md-7"><label className="form-label" htmlFor="en-nome">{tx('Nome')}</label><input id="en-nome" className="form-control" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required minLength={3} /></div>
            <div className="col-md-5"><label className="form-label" htmlFor="en-doc">{tx('Documento (BI, passaporte)')}</label><input id="en-doc" className="form-control" value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} required minLength={3} /></div>
          </div>
        )}
        <div className="row g-2">
          <div className="col-md-8"><label className="form-label" htmlFor="en-motivo">{tx('Para quê')}</label>
            <select id="en-motivo" className="form-select" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })}>{MOTIVOS.map((m) => <option key={m}>{m}</option>)}</select>
          </div>
          <div className="col-md-4"><label className="form-label" htmlFor="en-lugar">{tx('Lugar (opcional)')}</label><input id="en-lugar" className="form-control" value={f.lugar} onChange={(e) => setF({ ...f, lugar: e.target.value })} maxLength={20} /></div>
        </div>
      </form>
    </Janela>
  )
}

function JuntarLivro({ visita, fechar, feito, falhou }) {
  const [codigo, setCodigo] = useState('')
  async function enviar(e) {
    e.preventDefault()
    try { await api(`/biblioteca/entradas/${visita.id}/consultas`, { metodo: 'POST', corpo: { codigo } }); feito() } catch (falha) { falhou(falha) }
  }
  return (
    <Janela titulo={<><i className="fa fa-book me-2" />{tx('Livro para ler na sala')}</>} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="submit" form="form-livro" className="btn btn-theme">{tx('Juntar')}</button></>}>
      <form id="form-livro" onSubmit={enviar}>
        <p className="mb-2">{tx('Leitor')}: <b>{visita.nome}</b></p>
        <label className="form-label" htmlFor="lv-codigo">{tx('Código do exemplar')}</label>
        <input id="lv-codigo" className="form-control font-monospace" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="BIB-000001" autoFocus required />
        <div className="small text-muted mt-2">{tx('O livro fica «em consulta na sala»: não se empresta enquanto lá está. À saída do leitor volta à estante.')}</div>
      </form>
    </Janela>
  )
}

function EditarSala({ sala, fechar, feito, falhou }) {
  const [f, setF] = useState({ nome: sala.nome, lugares: sala.lugares, descricao: sala.descricao ?? '', ativa: sala.ativa !== false, horario: sala.horario ?? null })
  async function enviar(e) {
    e.preventDefault()
    try {
      feito(await api(sala.id ? `/biblioteca/salas/${sala.id}` : '/biblioteca/salas', { metodo: sala.id ? 'PUT' : 'POST', corpo: { ...f, lugares: Number(f.lugares) } }))
    } catch (falha) { falhou(falha) }
  }
  return (
    <Janela larga titulo={sala.id ? tx('Editar a sala') : tx('Nova sala de leitura')} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="submit" form="form-sala" className="btn btn-theme">{tx('Guardar')}</button></>}>
      <form id="form-sala" onSubmit={enviar}>
        <div className="row g-2">
          <div className="col-md-8"><label className="form-label" htmlFor="sl-nome">{tx('Nome')}</label><input id="sl-nome" className="form-control" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required placeholder={tx('Sala de Leitura 1')} /></div>
          <div className="col-md-4"><label className="form-label" htmlFor="sl-lugares">{tx('Lugares')}</label><input id="sl-lugares" type="number" min={1} max={2000} className="form-control" value={f.lugares} onChange={(e) => setF({ ...f, lugares: e.target.value })} required /></div>
          <div className="col-12"><label className="form-label" htmlFor="sl-desc">{tx('Descrição (opcional)')}</label><input id="sl-desc" className="form-control" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder={tx('Ex.: silêncio; computadores; periódicos')} /></div>
          {sala.id && <div className="col-12 form-check ms-1"><input id="sl-ativa" type="checkbox" className="form-check-input" checked={f.ativa} onChange={(e) => setF({ ...f, ativa: e.target.checked })} /><label className="form-check-label" htmlFor="sl-ativa">{tx('Aberta (recebe leitores)')}</label></div>}
          <div className="col-12 form-check ms-1"><input id="sl-horario" type="checkbox" className="form-check-input" checked={Boolean(f.horario)} onChange={(e) => setF({ ...f, horario: e.target.checked ? { semana: { 1: [{ abre: '08:00', fecha: '17:00' }] }, encerramentos: [], nota: '' } : null })} /><label className="form-check-label" htmlFor="sl-horario">{tx('Horário próprio (senão, o da biblioteca)')}</label></div>
          {f.horario && <div className="col-12"><EditorHorario valor={f.horario} mudar={(h) => setF({ ...f, horario: h })} /></div>}
        </div>
      </form>
    </Janela>
  )
}

function Historico({ falhou }) {
  const [de, setDe] = useState(hojeIso())
  const [ate, setAte] = useState(hojeIso())
  const [l, setL] = useState(null)
  useEffect(() => { api(`/biblioteca/visitas?de=${de}&ate=${ate}`).then(setL).catch(falhou) }, [de, ate, falhou])
  const exportar = () => descarregarCsv(`salas-de-leitura-${de}-${ate}`, [
    ['Sala', 'Nome', 'Tipo', 'Documento', 'Motivo', 'Entrada', 'Saída', 'Livros lidos'],
    ...l.map((v) => [v.sala, v.nome, nomeTipo(v.tipo), v.documento, v.motivo, new Date(v.entrada).toLocaleString('pt-PT'), v.saida ? new Date(v.saida).toLocaleString('pt-PT') : '', v.consultas.map((c) => `${c.exemplar.titulo} (${c.exemplar.codigo})`).join('; ')]),
  ])
  return (
    <Painel titulo={l ? tx('Entradas ({0})', { 0: l.length }) : tx('Entradas')} corpo={false} acoes={l?.length > 0 && <button type="button" className="btn btn-xs btn-white" onClick={exportar}><i className="fa fa-file-excel me-1 text-success" />{tx('Excel')}</button>}>
      <div className="p-3 d-flex flex-wrap gap-2 align-items-end border-bottom">
        <div><label className="form-label small mb-0" htmlFor="h-de">{tx('De')}</label><input id="h-de" type="date" className="form-control form-control-sm" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><label className="form-label small mb-0" htmlFor="h-ate">{tx('Até')}</label><input id="h-ate" type="date" className="form-control form-control-sm" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
      </div>
      {!l ? <Carregando /> : (
        <div className="table-responsive">
          <table className="table table-striped align-middle mb-0">
            <thead><tr><th>{tx('Leitor')}</th><th>{tx('Sala')}</th><th>{tx('Entrada')}</th><th>{tx('Saída')}</th><th>{tx('Livros lidos na sala')}</th></tr></thead>
            <tbody>
              {l.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">{tx('Nenhuma entrada neste período.')}</td></tr>}
              {l.map((v) => (
                <tr key={v.id}>
                  <td>{v.nome}<div className="small text-muted">{nomeTipo(v.tipo)}{v.motivo && ` · ${v.motivo}`}</div></td>
                  <td>{v.sala}</td>
                  <td className="small text-nowrap">{new Date(v.entrada).toLocaleString(localAtual(), { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td className="small">{v.saida ? hora(v.saida) : <span className="badge bg-success">{tx('na sala')}</span>}</td>
                  <td className="small" translate="no">{v.consultas.map((c) => c.exemplar.titulo).join('; ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Painel>
  )
}
