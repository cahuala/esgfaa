import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import EditorHorario from './EditorHorario'
import { textoEstado } from '../../../utils/horarioBiblioteca'
import { t as tx } from '../../../i18n/linguas'

/*
  Horário e planta da biblioteca (do bibliotecário): o horário de funcionamento (cada dia com os seus períodos, os
  encerramentos e uma nota) — aparece no portal, com «aberta agora»; e as estantes (o código pintado na estante,
  onde fica, quantas prateleiras e os assuntos), para cada exemplar dizer onde está.
*/
export default function Espaco({ inicio = 'horario' }) {
  const gere = useSessao().pode('biblioteca.gerir')
  const [h, setH] = useState(null)
  const [estantes, setEstantes] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [editar, setEditar] = useState(null)
  const [arrumar, setArrumar] = useState(null)
  const [separador, setSeparador] = useState(inicio)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  useEffect(() => {
    api('/biblioteca/horario').then(setH).catch((e) => setErro(e.message))
    api('/biblioteca/estantes').then(setEstantes).catch((e) => setErro(e.message))
  }, [])
  const guardarHorario = () => api('/biblioteca/horario', { metodo: 'PUT', corpo: h.horario }).then((r) => { setH(r); setAviso({ texto: tx('Horário guardado: o portal já o mostra.') }) }).catch(falhou)
  const apagar = (e) => api(`/biblioteca/estantes/${e.id}`, { metodo: 'DELETE' }).then(setEstantes).catch(falhou)

  if (erro) return <Erro texto={erro} />
  if (!h || !estantes) return <Carregando />
  return (
    <>
      <CabecalhoPagina titulo={tx('Horário e planta')} subtitulo={tx('quando a biblioteca abre e onde está cada livro')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Horário e planta') }]} />
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <div className={`alert ${h.estado.aberto ? 'alert-success' : 'alert-secondary'} d-flex align-items-center gap-2`}><i className={`fa ${h.estado.aberto ? 'fa-door-open' : 'fa-door-closed'} fa-lg`} /><b>{textoEstado(h.estado)}</b></div>
      <ul className="nav nav-tabs">
        <li className="nav-item"><button type="button" className={`nav-link ${separador === 'horario' ? 'active' : ''}`} onClick={() => setSeparador('horario')}><i className="fa fa-clock me-1" />{tx('Horário')}</button></li>
        <li className="nav-item"><button type="button" className={`nav-link ${separador === 'estantes' ? 'active' : ''}`} onClick={() => setSeparador('estantes')}><i className="fa fa-th me-1" />{tx('Estantes ({0})', { 0: estantes.length })}</button></li>
      </ul>
      {separador === 'horario' ? (
        <Painel titulo={tx('Horário de funcionamento')} acoes={gere && <button type="button" className="btn btn-xs btn-theme" onClick={guardarHorario}><i className="fa fa-save me-1" />{tx('Guardar')}</button>}>
          <fieldset disabled={!gere}>
            <EditorHorario valor={h.horario} mudar={(v) => setH({ ...h, horario: v })} />
          </fieldset>
          <div className="small text-muted mt-3">{tx('Cada sala de leitura segue este horário, a não ser que tenha o seu (em Salas de leitura › editar a sala).')}</div>
          {gere && <button type="button" className="btn btn-theme mt-3" onClick={guardarHorario}><i className="fa fa-save me-1" />{tx('Guardar o horário')}</button>}
        </Painel>
      ) : (
        <Painel titulo={tx('Estantes')} corpo={false} acoes={gere && <button type="button" className="btn btn-xs btn-theme" onClick={() => setEditar({ codigo: '', nome: '', local: '', prateleiras: 5, assuntos: '' })}><i className="fa fa-plus me-1" />{tx('Nova estante')}</button>}>
          <div className="p-3 small text-muted border-bottom">{tx('Pinte o código em cada estante (A, B, C…) e numere as prateleiras de cima para baixo. Em cada exemplar escolhe-se a estante e a prateleira: o portal diz ao leitor onde está o livro.')}</div>
          <div className="row g-3 p-3">
            {estantes.length === 0 && <div className="col-12 text-muted">{tx('Ainda não há estantes.')}</div>}
            {estantes.map((e) => (
              <div key={e.id} className="col-xl-3 col-lg-4 col-md-6">
                <div className="border rounded p-3 h-100 d-flex flex-column" style={{ borderTop: '4px solid #861d0c' }}>
                  <div className="d-flex align-items-center gap-2 mb-2">
                    <span className="badge bg-dark fs-5">{e.codigo}</span>
                    <div className="flex-grow-1 min-w-0"><b className="d-block text-truncate">{e.nome || tx('Estante {0}', { 0: e.codigo })}</b><span className="small text-muted">{e.local || '—'}</span></div>
                  </div>
                  <div className="d-flex flex-column gap-1 mb-2" aria-hidden="true">
                    {Array.from({ length: Math.min(e.prateleiras, 8) }, (_, i) => <div key={i} className="d-flex align-items-center gap-2 small"><span className="text-muted" style={{ width: 16 }}>{i + 1}</span><span className="flex-grow-1" style={{ height: 6, background: '#c9a227', borderRadius: 2, opacity: 0.6 }} /></div>)}
                  </div>
                  <div className="small text-muted mt-auto">{tx('{0} prateleiras · {1} exemplar(es)', { 0: e.prateleiras, 1: e.exemplares ?? 0 })}{e.assuntos && ` · ${e.assuntos}`}</div>
                  <div className="mt-2 d-flex gap-1 flex-wrap"><button type="button" className="btn btn-xs btn-theme" onClick={() => setArrumar(e)}><i className="fa fa-book me-1" />{gere ? tx('Arrumar livros') : tx('Ver os livros')}</button></div>
                  {gere && <div className="mt-2 d-flex gap-1"><button type="button" className="btn btn-xs btn-white" onClick={() => setEditar(e)}><i className="fa fa-pen me-1" />{tx('Editar')}</button>{!e.exemplares && <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => apagar(e)} aria-label={tx('Apagar a estante')}><i className="fa fa-trash-alt" /></button>}</div>}
                </div>
              </div>
            ))}
          </div>
        </Painel>
      )}
      {arrumar && <ArrumarEstante estante={arrumar} gere={gere} fechar={() => { setArrumar(null); api('/biblioteca/estantes').then(setEstantes).catch(() => {}) }} />}
      {editar && <EditarEstante inicial={editar} fechar={() => setEditar(null)} feito={(l) => { setEditar(null); setEstantes(l) }} falhou={falhou} />}
    </>
  )
}

function EditarEstante({ inicial, fechar, feito, falhou }) {
  const [f, setF] = useState(inicial)
  const campo = (k) => ({ id: `es-${k}`, value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  async function enviar(e) {
    e.preventDefault()
    try {
      const corpo = { codigo: f.codigo, nome: f.nome, local: f.local, prateleiras: Number(f.prateleiras), assuntos: f.assuntos }
      feito(await api(inicial.id ? `/biblioteca/estantes/${inicial.id}` : '/biblioteca/estantes', { metodo: inicial.id ? 'PUT' : 'POST', corpo }))
    } catch (falha) { falhou(falha) }
  }
  return (
    <Janela titulo={inicial.id ? tx('Estante {0}', { 0: inicial.codigo }) : tx('Nova estante')} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="submit" form="form-estante" className="btn btn-theme">{tx('Guardar')}</button></>}>
      <form id="form-estante" onSubmit={enviar} className="row g-2">
        <div className="col-4"><label className="form-label" htmlFor="es-codigo">{tx('Código')}</label><input className="form-control text-uppercase" {...campo('codigo')} required maxLength={10} placeholder="A" /></div>
        <div className="col-8"><label className="form-label" htmlFor="es-nome">{tx('Nome (opcional)')}</label><input className="form-control" {...campo('nome')} placeholder={tx('Estratégia e Arte Militar')} /></div>
        <div className="col-8"><label className="form-label" htmlFor="es-local">{tx('Onde fica')}</label><input className="form-control" {...campo('local')} placeholder={tx('Sala de Leitura 1, Depósito…')} /></div>
        <div className="col-4"><label className="form-label" htmlFor="es-prateleiras">{tx('Prateleiras')}</label><input type="number" min={1} max={30} className="form-control" {...campo('prateleiras')} required /></div>
        <div className="col-12"><label className="form-label" htmlFor="es-assuntos">{tx('Assuntos (opcional)')}</label><input className="form-control" {...campo('assuntos')} placeholder={tx('CDU 355–359')} /></div>
      </form>
    </Janela>
  )
}

/*
  Arrumar os livros numa estante: escolhe-se a prateleira e lê-se (com o leitor de códigos de barras) ou escreve-se o
  n.º de tombo de cada exemplar — ou procura-se pelo título ou pela cota e clica-se. O exemplar fica fixado nessa
  prateleira (o portal diz ao leitor onde está o livro). Em cada prateleira vêem-se os livros que lá estão.
*/
function ArrumarEstante({ estante, gere, fechar }) {
  const [d, setD] = useState(null)
  const [prateleira, setPrateleira] = useState('1')
  const [codigo, setCodigo] = useState('')
  const [q, setQ] = useState('')
  const [achados, setAchados] = useState([])
  const [msg, setMsg] = useState(null)
  const base = `/biblioteca/estantes/${estante.id}`
  useEffect(() => { api(`${base}/exemplares`).then(setD).catch((e) => setMsg({ erro: true, texto: e.message })) }, [base])
  useEffect(() => {
    const t = setTimeout(() => (q.trim().length < 2 ? Promise.resolve([]) : api(`/biblioteca/exemplares-procurar?q=${encodeURIComponent(q.trim())}`)).then(setAchados).catch(() => {}), 250)
    return () => clearTimeout(t)
  }, [q])
  const enviar = (corpo, texto) => api(`${base}/arrumar`, { metodo: 'POST', corpo })
    .then((r) => { setD(r); setMsg({ texto }); setCodigo('') })
    .catch((e) => setMsg({ erro: true, texto: e.message }))
  const porCodigo = (ev) => {
    ev.preventDefault()
    if (codigo.trim()) enviar({ codigo: codigo.trim(), prateleira: Number(prateleira) }, tx('{0} arrumado na prateleira {1}.', { 0: codigo.trim(), 1: prateleira }))
  }
  const porPrateleira = (n) => (d?.exemplares ?? []).filter((x) => x.prateleira === String(n))
  const semPrateleira = (d?.exemplares ?? []).filter((x) => !x.prateleira)
  return (
    <Janela larga titulo={<>{tx('Estante')} {estante.codigo}{estante.nome ? ` · ${estante.nome}` : ''}<div className="small text-muted fw-normal">{estante.local}</div></>} onFechar={fechar}
      rodape={<button type="button" className="btn btn-white" onClick={fechar}>{tx('Fechar')}</button>}>
      {msg && <div className={`alert py-2 ${msg.erro ? 'alert-danger' : 'alert-success'}`}>{msg.texto}</div>}
      {gere && (
        <div className="border rounded p-3 mb-3 bg-light">
          <form className="row g-2 align-items-end" onSubmit={porCodigo}>
            <div className="col-sm-3">
              <label className="form-label small fw-bold" htmlFor="ar-prat">{tx('Prateleira')}</label>
              <select id="ar-prat" className="form-select" value={prateleira} onChange={(e) => setPrateleira(e.target.value)}>
                {Array.from({ length: estante.prateleiras }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </div>
            <div className="col-sm-6">
              <label className="form-label small fw-bold" htmlFor="ar-cod">{tx('N.º de tombo (leia o código de barras ou escreva)')}</label>
              <input id="ar-cod" className="form-control" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoFocus autoComplete="off" />
            </div>
            <div className="col-sm-3"><button type="submit" className="btn btn-theme w-100"><i className="fa fa-thumbtack me-1" />{tx('Fixar aqui')}</button></div>
          </form>
          <div className="mt-3">
            <label className="form-label small fw-bold" htmlFor="ar-q">{tx('Ou procure pelo título, pela cota ou pelo n.º de tombo')}</label>
            <input id="ar-q" className="form-control form-control-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Escreva pelo menos 2 letras')} />
            {achados.length > 0 && (
              <div className="list-group mt-2" style={{ maxHeight: 220, overflowY: 'auto' }}>
                {achados.map((x) => (
                  <button key={x.id} type="button" className="list-group-item list-group-item-action py-1 d-flex justify-content-between gap-2"
                    onClick={() => enviar({ exemplarId: x.id, prateleira: Number(prateleira) }, tx('{0} arrumado na prateleira {1}.', { 0: x.codigo, 1: prateleira }))}>
                    <span><b>{x.codigo}</b> · {x.obra.titulo}{x.obra.cota && <span className="text-muted small"> · {x.obra.cota}</span>}</span>
                    <span className="small text-muted text-nowrap">{x.estante ? tx('agora: {0}{1}', { 0: x.estante, 1: x.prateleira ? `-${x.prateleira}` : '' }) : tx('sem lugar')}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {!d ? <Carregando compacta /> : (
        <>
          {Array.from({ length: estante.prateleiras }, (_, i) => i + 1).map((n) => (
            <div key={n} className="mb-2">
              <div className="d-flex align-items-center gap-2 mb-1">
                <span className="badge bg-dark">{tx('Prateleira {0}', { 0: n })}</span>
                <span className="small text-muted">{tx('{0} exemplar(es)', { 0: porPrateleira(n).length })}</span>
                <span className="flex-grow-1" style={{ height: 4, background: '#c9a227', opacity: 0.5, borderRadius: 2 }} />
              </div>
              <div className="d-flex flex-wrap gap-1">
                {porPrateleira(n).map((x) => (
                  <span key={x.id} className="badge bg-light text-dark border fw-normal text-start" style={{ maxWidth: 320, whiteSpace: 'normal' }} title={x.obra.titulo}>
                    <b>{x.codigo}</b> · {x.obra.titulo}
                    {gere && <button type="button" className="btn btn-link btn-sm p-0 ms-1 text-danger" aria-label={tx('Tirar da prateleira')} onClick={() => enviar({ exemplarId: x.id, tirar: true }, tx('{0} tirado da estante.', { 0: x.codigo }))}><i className="fa fa-times" /></button>}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {semPrateleira.length > 0 && <div className="small text-muted mt-2">{tx('Nesta estante sem prateleira: {0}', { 0: semPrateleira.map((x) => x.codigo).join(', ') })}</div>}
        </>
      )}
    </Janela>
  )
}
