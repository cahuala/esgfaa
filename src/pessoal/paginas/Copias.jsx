import { useCallback, useEffect, useRef, useState } from 'react'
import { abrirFicheiro, api, enviarComProgresso } from '../api'
import { useSessao } from '../sessao'
import { Cabecalho, Carregando, Painel } from '../componentes/Ui'
import { dataHoraPt } from '../formatar'

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`

/*
  Cópias de segurança: o sistema faz uma por dia sozinho; aqui faz-se uma à mão quando se quiser (antes de uma
  grande alteração, ou para levar num disco externo), descarrega-se o ficheiro cifrado para guardar fora do servidor,
  carrega-se uma cópia trazida de fora e restaura-se uma cópia (antes, o sistema guarda o estado actual).
*/
export default function Copias() {
  const { pode, avisar } = useSessao()
  const [d, setD] = useState(null)
  const [aCopiar, setACopiar] = useState(false)
  const [restaurar, setRestaurar] = useState(null) // { nome, confirmacao }
  const [aRestaurar, setARestaurar] = useState(false)
  const [envio, setEnvio] = useState(null) // percentagem do carregamento
  const escolher = useRef(null)
  const carregar = useCallback(() => api('/copias').then(setD).catch((x) => avisar(x.message, 'erro')), [avisar])
  useEffect(() => { carregar() }, [carregar])
  async function copiar() {
    setACopiar(true)
    try {
      setD(await api('/copias', { metodo: 'POST' }))
      avisar('Cópia de segurança feita.')
    } catch (x) {
      avisar(x.message, 'erro')
    } finally {
      setACopiar(false)
    }
  }
  // ensaiar o restauro: a cópia é reposta numa base à parte (o sistema não muda) e contam-se as tabelas e as linhas
  const [aEnsaiar, setAEnsaiar] = useState('')
  async function ensaiar(nome) {
    setAEnsaiar(nome)
    try {
      const r = await api(`/copias/${encodeURIComponent(nome)}/ensaiar`, { metodo: 'POST' })
      setD(r)
      avisar(r.ultimoEnsaio?.ok ? `Ensaio feito: a cópia serve. ${r.ultimoEnsaio.resumo ?? ''}` : `O ensaio falhou: ${r.ultimoEnsaio?.erro ?? ''}`, r.ultimoEnsaio?.ok ? undefined : 'erro')
    } catch (x) {
      avisar(x.message, 'erro')
    } finally {
      setAEnsaiar('')
    }
  }
  async function confirmarRestauro(e) {
    e.preventDefault()
    setARestaurar(true)
    try {
      const r = await api(`/copias/${encodeURIComponent(restaurar.nome)}/restaurar`, { metodo: 'POST', corpo: { confirmacao: restaurar.confirmacao } })
      setD(r)
      setRestaurar(null)
      avisar(`Cópia restaurada. O estado anterior ficou guardado em ${r.antes ?? '«antes-do-restauro»'}. Recarregue as páginas abertas.`)
    } catch (x) {
      avisar(x.message, 'erro')
    } finally {
      setARestaurar(false)
    }
  }
  async function carregarCopia(f) {
    if (!f) return
    setEnvio(0)
    try {
      setD(await enviarComProgresso(`/copias/carregar?nome=${encodeURIComponent(f.name)}`, f, setEnvio))
      avisar('Cópia carregada: pode restaurá-la na lista.')
    } catch (x) {
      avisar(x.message, 'erro')
    } finally {
      setEnvio(null)
      if (escolher.current) escolher.current.value = ''
    }
  }
  if (!d) return <Carregando />
  const ult = d.ultimaAutomatica
  return (
    <>
      <Cabecalho titulo="Cópias de segurança" subtitulo="a base de dados e os ficheiros (fotografias, documentos digitalizados), cifrados" migalhas={[['Administração'], ['Cópias de segurança']]}>
        {pode('administrar') && (
          <>
            <input ref={escolher} type="file" accept=".esgc" className="d-none" onChange={(e) => carregarCopia(e.target.files?.[0])} />
            <button type="button" className="btn btn-white me-2" disabled={envio !== null} onClick={() => escolher.current?.click()} title="Uma cópia (.esgc) de um disco externo ou de outro servidor">
              <i className={`fa ${envio !== null ? 'fa-spinner fa-spin' : 'fa-upload'} me-1`} />{envio !== null ? `A carregar… ${Math.round(envio)} %` : 'Carregar uma cópia'}
            </button>
          </>
        )}
        {pode('administrar') && (
          <button type="button" className="btn btn-theme" disabled={aCopiar || !d.disponivel || d.aCopiar} onClick={copiar}>
            <i className={`fa ${aCopiar || d.aCopiar ? 'fa-spinner fa-spin' : 'fa-shield-alt'} me-1`} />{aCopiar || d.aCopiar ? 'A fazer a cópia… (pode demorar uns minutos)' : 'Fazer uma cópia agora'}
          </button>
        )}
      </Cabecalho>
      {!d.disponivel && <div className="alert alert-warning">As cópias manuais não estão disponíveis neste servidor (falta o programa das cópias ou a COPIAS_CHAVE na configuração).</div>}
      <div className="row">
        <div className="col-xl-4">
          <Painel titulo="Como funciona" icone="fa-info-circle">
            <p>O sistema faz <strong>uma cópia por dia</strong> sozinho (às 2h) e guarda as últimas 30. Aqui pode fazer uma <strong>quando quiser</strong>: antes de uma grande alteração, ou para a levar num disco externo.</p>
            <p>Cada cópia leva a <strong>base de dados</strong> e os <strong>ficheiros</strong> (fotografias e documentos digitalizados), num só ficheiro <code>.esgc</code> <strong>cifrado</strong>.</p>
            <p className="mb-2"><i className="fa fa-key me-1 text-warning" />A cópia só abre com a <strong>COPIAS_CHAVE</strong> (está no ficheiro de configuração do servidor, <code>C:\ESG-Pessoal\config\pessoal.env</code>): guarde essa chave num cofre, fora do servidor.</p>
            <p className="mb-2"><i className="fa fa-undo me-1 text-danger" /><strong>Restaurar</strong> volta o sistema ao dia da cópia (a base de dados e os ficheiros). Antes, o sistema guarda o estado actual numa cópia «antes-do-restauro», para poder voltar atrás.</p>
            <p className="mb-0 small text-muted">Pasta das cópias no servidor (também tem um atalho no ambiente de trabalho): <code>{d.pasta}</code></p>
          </Painel>
          <Painel titulo="Último ensaio de restauro" icone="fa-vial">
            {!d.ultimoEnsaio ? <p className="text-muted mb-0">Ainda não se ensaiou: em cada cópia, «Ensaiar» repõe-na numa base à parte e prova que serve (o sistema não muda). Faz-se também sozinho no dia 1 de cada mês.</p> : (
              <p className="mb-0">{dataHoraPt(d.ultimoEnsaio.quando)} — {d.ultimoEnsaio.ok ? <span className="text-success"><i className="fa fa-check-circle me-1" />a cópia serve</span> : <span className="text-danger"><i className="fa fa-times-circle me-1" />falhou: {d.ultimoEnsaio.erro}</span>}{d.ultimoEnsaio.resumo && <span className="d-block small text-muted">{d.ultimoEnsaio.resumo}</span>}</p>
            )}
          </Painel>
          <Painel titulo="Última cópia automática" icone="fa-clock">
            {!ult ? <p className="text-muted mb-0">Ainda não há registo da cópia automática.</p> : (
              <p className="mb-0">{dataHoraPt(ult.quando)} — {ult.ok === false || ult.erro ? <span className="text-danger"><i className="fa fa-times-circle me-1" />falhou: {ult.erro}</span> : <span className="text-success"><i className="fa fa-check-circle me-1" />feita</span>}</p>
            )}
          </Painel>
        </div>
        <div className="col-xl-8">
          <Painel titulo={`Cópias guardadas (${d.copias.length})`} icone="fa-database" corpo={false}>
            {!d.copias.length ? <p className="text-muted p-3 mb-0">Ainda não há cópias.</p> : (
              <div className="table-responsive">
                <table className="table table-sm table-hover align-middle mb-0">
                  <thead><tr><th>Quando</th><th>Ficheiro</th><th className="text-end">Tamanho</th><th /></tr></thead>
                  <tbody>
                    {d.copias.map((c) => (
                      <tr key={c.nome}>
                        <td>{dataHoraPt(c.quando)}</td>
                        <td className="small"><code>{c.nome}</code>{/antes-do-restauro/.test(c.nome) && <span className="badge bg-warning text-dark ms-1">antes do restauro</span>}</td>
                        <td className="text-end">{mb(c.tamanho)}</td>
                        <td className="text-end">{pode('administrar') && <button type="button" className="btn btn-xs btn-white" onClick={() => abrirFicheiro(`/copias/${encodeURIComponent(c.nome)}`, c.nome).catch((x) => avisar(x.message, 'erro'))}><i className="fa fa-download me-1" />Descarregar</button>}
                          {pode('administrar') && d.disponivel && <button type="button" className="btn btn-xs btn-white ms-1" disabled={Boolean(aEnsaiar)} onClick={() => ensaiar(c.nome)} title="Repõe a cópia numa base à parte e prova que serve (o sistema não muda)"><i className={`fa ${aEnsaiar === c.nome ? 'fa-spinner fa-spin' : 'fa-vial'} me-1`} />Ensaiar</button>}
                          {pode('administrar') && d.disponivel && <button type="button" className="btn btn-xs btn-white text-danger ms-1" onClick={() => setRestaurar({ nome: c.nome, confirmacao: '' })}><i className="fa fa-undo me-1" />Restaurar</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Painel>
        </div>
      </div>
      {restaurar && (
        <>
          <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="rest-titulo" onClick={() => !aRestaurar && setRestaurar(null)}>
            <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
              <form className="modal-content" onSubmit={confirmarRestauro}>
                <div className="modal-header"><h4 className="modal-title" id="rest-titulo"><i className="fa fa-undo me-2 text-danger" />Restaurar a cópia</h4><button type="button" className="btn-close" onClick={() => setRestaurar(null)} disabled={aRestaurar} aria-label="Fechar" /></div>
                <div className="modal-body">
                  <div className="alert alert-danger">
                    O sistema volta ao estado de <strong>{dataHoraPt(d.copias.find((c) => c.nome === restaurar.nome)?.quando)}</strong>: o que se registou depois deixa de aparecer.
                    Antes, o estado actual fica guardado numa cópia «antes-do-restauro» (para voltar atrás, restaure essa).
                  </div>
                  <label htmlFor="rest-conf" className="form-label">Para confirmar, escreva o nome do ficheiro: <code className="user-select-all">{restaurar.nome}</code></label>
                  <input id="rest-conf" className="form-control" autoComplete="off" value={restaurar.confirmacao} onChange={(e) => setRestaurar({ ...restaurar, confirmacao: e.target.value })} disabled={aRestaurar} />
                  {aRestaurar && <p className="mt-3 mb-0"><i className="fa fa-spinner fa-spin me-1" />A restaurar… pode demorar uns minutos. Não feche esta página.</p>}
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-white" onClick={() => setRestaurar(null)} disabled={aRestaurar}>Cancelar</button>
                  <button type="submit" className="btn btn-danger" disabled={aRestaurar || restaurar.confirmacao.trim() !== restaurar.nome}><i className="fa fa-undo me-1" />Restaurar</button>
                </div>
              </form>
            </div>
          </div>
          <div className="modal-backdrop fade show" />
        </>
      )}
    </>
  )
}
