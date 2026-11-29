import { useEffect, useState } from 'react'

/*
  O aviso no topo do painel e do Pessoal quando se trabalha sem ligação ao servidor: o que se vê são os dados
  guardados neste computador e as gravações ficam em fila; quando o servidor volta, enviam-se sozinhas.
  As que o servidor recusar ficam aqui com o motivo, para descartar (depois de as refazer, se for preciso).
  fila: a de src/utils/filaOffline.js; tx: a função de tradução (opcional).
*/
const NOMES = { POST: 'Criar', PUT: 'Alterar', PATCH: 'Alterar', DELETE: 'Apagar' }

export default function EstadoLigacao({ fila, tx = (t, v) => (v ? t.replace(/\{(\w+)\}/g, (_, k) => v[k]) : t) }) {
  const [e, setE] = useState(() => fila.estado())
  const [ver, setVer] = useState(false)
  useEffect(() => fila.ouvir(setE), [fila])
  if (!e.semLigacao && !e.pendentes && !e.comErro.length) return null
  return (
    <div className={`alert ${e.comErro.length ? 'alert-danger' : 'alert-warning'} mb-3`} role="status">
      <div className="d-flex align-items-center flex-wrap gap-2">
        <i className={`fa ${e.semLigacao ? 'fa-plug' : 'fa-sync-alt'} fa-lg me-2`} />
        <div className="flex-fill">
          {e.semLigacao
            ? <><strong>{tx('Sem ligação ao servidor.')}</strong> {tx('Está a ver os dados guardados neste computador; o que gravar fica em fila e envia-se quando o servidor voltar.')}</>
            : <strong>{tx('A ligação voltou: a enviar as alterações em fila…')}</strong>}
          {e.pendentes > 0 && <> {tx('{n} alteração(ões) em fila.', { n: e.pendentes })}</>}
          {e.comErro.length > 0 && <> {tx('{n} recusada(s) pelo servidor.', { n: e.comErro.length })}</>}
        </div>
        {e.pendentes > 0 && !e.semLigacao && <button type="button" className="btn btn-sm btn-white" onClick={() => fila.sincronizar()}>{tx('Enviar agora')}</button>}
        {e.comErro.length > 0 && <button type="button" className="btn btn-sm btn-white" onClick={() => setVer(!ver)}>{ver ? tx('Esconder') : tx('Ver as recusadas')}</button>}
      </div>
      {ver && e.comErro.length > 0 && (
        <ul className="list-unstyled mt-2 mb-0 small">
          {e.comErro.map((x) => (
            <li key={x.n} className="d-flex align-items-center gap-2 py-1 border-top">
              <span className="flex-fill">
                <b>{tx(NOMES[x.metodo] ?? x.metodo)}</b> <code>{x.caminho}</code> · {new Date(x.criadoEm).toLocaleString('pt-PT')} — {x.erro}
              </span>
              <button type="button" className="btn btn-xs btn-white" onClick={() => fila.descartar(x.n)}>{tx('Descartar')}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
