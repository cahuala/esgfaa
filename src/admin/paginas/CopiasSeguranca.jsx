import { useCallback, useEffect, useRef, useState } from 'react'
import { api, obterFicheiro } from '../api'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../componentes/Ui'
import { dataHora } from '../formatar'
import { t as tx } from '../../i18n/linguas'

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`

/*
  Cópias de segurança do sistema (como no Sistema de Pessoal): o sistema faz uma por dia sozinho; aqui faz-se uma
  quando se quiser, descarrega-se o ficheiro cifrado para guardar fora do servidor, carrega-se uma cópia trazida de
  fora e restaura-se uma cópia — antes, o sistema guarda o estado actual («antes do restauro»).
*/
export default function CopiasSeguranca() {
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [aFazer, setAFazer] = useState('') // 'copiar' | 'carregar' | 'restaurar'
  const [restaurar, setRestaurar] = useState(null) // { nome, confirmacao }
  const escolher = useRef(null)
  const carregar = useCallback(() => api('/copias').then((r) => { setErro(''); setD(r) }).catch((e) => setErro(e.message)), [])
  useEffect(() => { carregar() }, [carregar])

  async function correr(tipo, fazer, texto) {
    setAFazer(tipo)
    try {
      const r = await fazer()
      setD(r)
      setAviso({ tipo: 'sucesso', texto: typeof texto === 'function' ? texto(r) : texto })
      return true
    } catch (e) {
      setAviso({ tipo: 'erro', texto: e.message })
      return false
    } finally {
      setAFazer('')
    }
  }
  const copiar = () => correr('copiar', () => api('/copias', { metodo: 'POST' }), tx('Cópia de segurança feita.'))
  const carregarCopia = async (f) => {
    if (!f) return
    await correr('carregar', () => api(`/copias/carregar?nome=${encodeURIComponent(f.name)}`, { metodo: 'POST', formulario: f }), tx('Cópia carregada: pode restaurá-la na lista.'))
    if (escolher.current) escolher.current.value = ''
  }
  // ensaiar o restauro: a cópia é reposta numa base à parte (o sistema não muda) e contam-se as tabelas e as linhas
  const ensaiar = (nome) => correr('ensaiar', () => api(`/copias/${encodeURIComponent(nome)}/ensaiar`, { metodo: 'POST' }),
    (r) => (r.ultimoEnsaio?.ok ? tx('Ensaio feito: a cópia serve. {0}', { 0: r.ultimoEnsaio.resumo ?? '' }) : tx('O ensaio falhou: {0}', { 0: r.ultimoEnsaio?.erro ?? '' })))
  async function confirmarRestauro(e) {
    e.preventDefault()
    const ok = await correr('restaurar', () => api(`/copias/${encodeURIComponent(restaurar.nome)}/restaurar`, { metodo: 'POST', corpo: { confirmacao: restaurar.confirmacao } }),
      (r) => tx('Cópia restaurada. O estado anterior ficou guardado em {0}. Recarregue as páginas abertas.', { 0: r.antes ?? tx('«antes do restauro»') }))
    if (ok) setRestaurar(null)
  }

  if (erro) return <Erro texto={erro} onRepetir={carregar} />
  if (!d) return <Carregando />
  const ult = d.ultimaAutomatica
  const ocupado = Boolean(aFazer) || d.aCorrer
  const quando = restaurar && d.copias.find((c) => c.nome === restaurar.nome)?.quando
  return (
    <>
      <CabecalhoPagina titulo={tx('Cópias de segurança')} subtitulo={tx('a base de dados e os ficheiros do sistema, cifrados')} migalhas={[{ rotulo: tx('Administração do sistema') }, { rotulo: tx('Cópias de segurança') }]}>
        <input ref={escolher} type="file" accept=".esgc" className="d-none" onChange={(e) => carregarCopia(e.target.files?.[0])} />
        <button type="button" className="btn btn-white me-2" disabled={ocupado} onClick={() => escolher.current?.click()} title={tx('Uma cópia (.esgc) de um disco externo ou de outro servidor')}>
          <i className={`fa ${aFazer === 'carregar' ? 'fa-spinner fa-spin' : 'fa-upload'} me-1`} />{aFazer === 'carregar' ? tx('A carregar…') : tx('Carregar uma cópia')}
        </button>
        <button type="button" className="btn btn-theme" disabled={ocupado || !d.disponivel} onClick={copiar}>
          <i className={`fa ${aFazer === 'copiar' || d.aCorrer ? 'fa-spinner fa-spin' : 'fa-shield-alt'} me-1`} />{aFazer === 'copiar' || d.aCorrer ? tx('A fazer a cópia… (pode demorar uns minutos)') : tx('Fazer uma cópia agora')}
        </button>
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {!d.disponivel && <div className="alert alert-warning">{tx('As cópias manuais e o restauro não estão disponíveis neste servidor (falta o programa das cópias ou a COPIAS_CHAVE na configuração).')}</div>}
      <div className="row">
        <div className="col-xl-4">
          <Painel titulo={tx('Como funciona')}>
            <p>{tx('O sistema faz uma cópia por dia sozinho (às 2h) e guarda as últimas 30. Aqui pode fazer uma quando quiser: antes de uma grande alteração, ou para a levar num disco externo.')}</p>
            <p>{tx('Cada cópia leva a base de dados e os ficheiros carregados num só ficheiro .esgc cifrado: só abre com a COPIAS_CHAVE do ficheiro de configuração do servidor. Guarde essa chave num cofre, fora do servidor.')}</p>
            <p><i className="fa fa-undo me-1 text-danger" />{tx('Restaurar volta o sistema ao dia da cópia (a base de dados e os ficheiros). Antes, o sistema guarda o estado actual numa cópia «antes do restauro», para poder voltar atrás.')}</p>
            <p className="mb-0 small text-muted">{tx('Pasta das cópias no servidor (também tem um atalho no ambiente de trabalho):')} <code className="user-select-all">{d.pasta}</code></p>
          </Painel>
          <Painel titulo={tx('Último ensaio de restauro')}>
            {!d.ultimoEnsaio ? <p className="text-muted mb-0">{tx('Ainda não se ensaiou: em cada cópia, «Ensaiar» repõe-na numa base à parte e prova que serve (o sistema não muda). Faz-se também sozinho no dia 1 de cada mês.')}</p> : (
              <p className="mb-0">{dataHora(d.ultimoEnsaio.quando)} — {d.ultimoEnsaio.ok ? <span className="text-success"><i className="fa fa-check-circle me-1" />{tx('a cópia serve')}</span> : <span className="text-danger"><i className="fa fa-times-circle me-1" />{tx('falhou:')} {d.ultimoEnsaio.erro}</span>}{d.ultimoEnsaio.resumo && <span className="d-block small text-muted">{d.ultimoEnsaio.resumo}</span>}</p>
            )}
          </Painel>
          <Painel titulo={tx('Última cópia automática')}>
            {!ult ? <p className="text-muted mb-0">{tx('Ainda não há registo da cópia automática.')}</p> : (
              <p className="mb-0">{dataHora(ult.quando)} — {ult.ok === false || ult.erro ? <span className="text-danger"><i className="fa fa-times-circle me-1" />{tx('falhou:')} {ult.erro}</span> : <span className="text-success"><i className="fa fa-check-circle me-1" />{tx('feita')}</span>}</p>
            )}
          </Painel>
        </div>
        <div className="col-xl-8">
          <Painel titulo={tx('Cópias guardadas ({0})', { 0: d.copias.length })} corpo={false}>
            {!d.copias.length ? <p className="text-muted p-3 mb-0">{tx('Ainda não há cópias.')}</p> : (
              <div className="table-responsive">
                <table className="table table-sm table-hover align-middle mb-0">
                  <thead><tr><th>{tx('Quando')}</th><th>{tx('Ficheiro')}</th><th className="text-end">{tx('Tamanho')}</th><th /></tr></thead>
                  <tbody>
                    {d.copias.map((c) => (
                      <tr key={c.nome}>
                        <td className="text-nowrap">{dataHora(c.quando)}</td>
                        <td className="small"><code>{c.nome}</code>{/antes-do-restauro/.test(c.nome) && <span className="badge bg-warning text-dark ms-1">{tx('antes do restauro')}</span>}</td>
                        <td className="text-end text-nowrap">{mb(c.tamanho)}</td>
                        <td className="text-end text-nowrap">
                          <button type="button" className="btn btn-xs btn-white" onClick={() => obterFicheiro(`/copias/${encodeURIComponent(c.nome)}`, c.nome).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))}><i className="fa fa-download me-1" />{tx('Descarregar')}</button>
                          {d.disponivel && <button type="button" className="btn btn-xs btn-white ms-1" disabled={ocupado} onClick={() => ensaiar(c.nome)} title={tx('Repõe a cópia numa base à parte e prova que serve (o sistema não muda)')}><i className={`fa ${aFazer === 'ensaiar' ? 'fa-spinner fa-spin' : 'fa-vial'} me-1`} />{tx('Ensaiar')}</button>}
                          {d.disponivel && <button type="button" className="btn btn-xs btn-white text-danger ms-1" disabled={ocupado} onClick={() => setRestaurar({ nome: c.nome, confirmacao: '' })}><i className="fa fa-undo me-1" />{tx('Restaurar')}</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Painel>
        </div>
      </div>
      <Janela aberta={Boolean(restaurar)} titulo={<><i className="fa fa-undo me-2 text-danger" />{tx('Restaurar a cópia')}</>} onFechar={() => aFazer !== 'restaurar' && setRestaurar(null)}
        rodape={<>
          <button type="button" className="btn btn-white" onClick={() => setRestaurar(null)} disabled={aFazer === 'restaurar'}>{tx('Cancelar')}</button>
          <button type="submit" form="form-restauro" className="btn btn-danger" disabled={aFazer === 'restaurar' || restaurar?.confirmacao.trim() !== restaurar?.nome}><i className="fa fa-undo me-1" />{tx('Restaurar')}</button>
        </>}>
        {restaurar && (
          <form id="form-restauro" onSubmit={confirmarRestauro}>
            <div className="alert alert-danger">{tx('O sistema volta ao estado de {0}: o que se registou depois deixa de aparecer. Antes, o estado actual fica guardado numa cópia «antes do restauro» (para voltar atrás, restaure essa).', { 0: quando ? dataHora(quando) : '—' })}</div>
            <label htmlFor="rest-conf" className="form-label">{tx('Para confirmar, escreva o nome do ficheiro:')} <code className="user-select-all">{restaurar.nome}</code></label>
            <input id="rest-conf" className="form-control" autoComplete="off" value={restaurar.confirmacao} onChange={(e) => setRestaurar({ ...restaurar, confirmacao: e.target.value })} disabled={aFazer === 'restaurar'} />
            {aFazer === 'restaurar' && <p className="mt-3 mb-0"><i className="fa fa-spinner fa-spin me-1" />{tx('A restaurar… pode demorar uns minutos. Não feche esta página.')}</p>}
          </form>
        )}
      </Janela>
    </>
  )
}
