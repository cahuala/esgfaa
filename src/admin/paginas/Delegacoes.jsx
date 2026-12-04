import { useEffect, useState } from 'react'
import { api } from '../api'
import { Janela } from '../componentes/Ui'
import { t as tx } from '../../i18n/linguas'

/*
  O que o Comandante decide e o que delega: por cada tipo de decisão, ele próprio ou um papel (ex.: o Director de
  Ensino). O que delegou deixa de lhe aparecer em «Por aprovar» e passa a quem o recebeu. As contas do painel não se
  delegam. Usado no painel de cada sistema e no Sistema do Comandante (com «carregar» e «guardar» próprios).
*/
export function FormDelegacoes({ dados, aoGuardar, aGuardar }) {
  const [escolhas, setEscolhas] = useState(() => Object.fromEntries(dados.categorias.map((c) => [c.id, c.papel])))
  return (
    <>
      <div className="table-responsive">
        <table className="table table-sm align-middle mb-2">
          <thead><tr><th>{tx('Decisão')}</th><th style={{ width: '45%' }}>{tx('Quem decide')}</th></tr></thead>
          <tbody>
            {dados.categorias.map((c) => (
              <tr key={c.id}>
                <td>{tx(c.nome)}</td>
                <td>
                  <select className="form-select form-select-sm" value={escolhas[c.id] ?? ''} onChange={(e) => setEscolhas({ ...escolhas, [c.id]: e.target.value })} aria-label={tx(c.nome)}>
                    <option value="">{tx('O Comandante')}</option>
                    {dados.papeis.map((p) => <option key={p.id} value={p.id}>{tx('Delegado: {0}', { 0: tx(p.nome) })}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small text-muted">{tx('As contas novas e as mudanças de papel do painel são sempre do Comandante. O que delegar continua a poder ser decidido por si.')}</p>
      <button type="button" className="btn btn-theme" disabled={aGuardar} onClick={() => aoGuardar(escolhas)}><i className="fa fa-save me-1" />{tx('Guardar')}</button>
    </>
  )
}

export default function Delegacoes({ onFechar }) {
  const [dados, setDados] = useState(null)
  const [msg, setMsg] = useState(null)
  const [aGuardar, setAGuardar] = useState(false)
  useEffect(() => { api('/delegacoes').then(setDados).catch((e) => setMsg({ tipo: 'danger', texto: e.message })) }, [])
  const guardar = async (escolhas) => {
    setAGuardar(true)
    try {
      setDados(await api('/delegacoes', { metodo: 'PUT', corpo: escolhas }))
      setMsg({ tipo: 'success', texto: tx('Guardado. As decisões delegadas passam já para quem as recebeu.') })
      window.dispatchEvent(new Event('esg-publicacoes'))
    } catch (e) {
      setMsg({ tipo: 'danger', texto: e.message })
    } finally {
      setAGuardar(false)
    }
  }
  return (
    <Janela larga titulo={<><i className="fa fa-user-tie me-2" />{tx('O que decido e o que delego')}</>} onFechar={onFechar} rodape={<button type="button" className="btn btn-white" onClick={onFechar}>{tx('Fechar')}</button>}>
      {msg && <div className={`alert alert-${msg.tipo} py-2`}>{msg.texto}</div>}
      {dados ? <FormDelegacoes key={JSON.stringify(dados.categorias)} dados={dados} aoGuardar={guardar} aGuardar={aGuardar} /> : !msg && <p className="text-muted">{tx('A carregar…')}</p>}
    </Janela>
  )
}
