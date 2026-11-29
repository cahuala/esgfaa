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
export default function Espaco() {
  const gere = useSessao().pode('biblioteca.gerir')
  const [h, setH] = useState(null)
  const [estantes, setEstantes] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [editar, setEditar] = useState(null)
  const [separador, setSeparador] = useState('horario')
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
                  {gere && <div className="mt-2 d-flex gap-1"><button type="button" className="btn btn-xs btn-white" onClick={() => setEditar(e)}><i className="fa fa-pen me-1" />{tx('Editar')}</button>{!e.exemplares && <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => apagar(e)} aria-label={tx('Apagar a estante')}><i className="fa fa-trash-alt" /></button>}</div>}
                </div>
              </div>
            ))}
          </div>
        </Painel>
      )}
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
