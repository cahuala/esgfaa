import { useState } from 'react'
import { documentoExcel, documentoPdf } from '../exportar'
import { Modal } from './Ui'

/*
  Imprimir uma lista à medida, no modelo dos documentos da Escola (o emblema, o título sublinhado, N/O, a data e a
  assinatura do Chefe da Repartição): escolhem-se os campos que vão no relatório (e a ordem em que se marcam),
  agrupa-se se se quiser (por curso, por Ramo, por posto…) e, nos docentes, sai uma linha por disciplina.
  campos: [{ chave, titulo, valor(linha), padrao }]; grupos: [[chave, rotulo, valor(linha)]];
  expandir: { rotulo, fn(linha) → linhas } (ex.: uma linha por disciplina).
*/
export default function RelatorioLista({ titulo, subtitulo = '', campos, linhas, grupos = [], expandir = null, aoFechar, avisar }) {
  const [t, setT] = useState(titulo)
  const [escolha, setEscolha] = useState(() => campos.filter((c) => c.padrao).map((c) => c.chave))
  const [grupo, setGrupo] = useState('')
  const [porItem, setPorItem] = useState(false)
  const [orientacao, setOrientacao] = useState('auto')
  const [aGerar, setAGerar] = useState(false)
  const marcar = (k) => setEscolha((e) => (e.includes(k) ? e.filter((x) => x !== k) : [...e, k]))
  const mover = (k, d) => setEscolha((e) => { const i = e.indexOf(k); const j = i + d; if (j < 0 || j >= e.length) return e; const n = [...e]; [n[i], n[j]] = [n[j], n[i]]; return n })
  const colunas = escolha.map((k) => campos.find((c) => c.chave === k)).filter(Boolean).map((c) => ({ titulo: c.titulo, valor: (l) => c.valor(l) ?? '' }))

  async function gerar(formato) {
    if (!colunas.length) return
    setAGerar(true)
    try {
      const todas = porItem && expandir ? linhas.flatMap((l) => expandir.fn(l)) : linhas
      const g = grupos.find(([k]) => k === grupo)
      let seccoes
      if (g) {
        const mapa = new Map()
        for (const l of todas) { const k = g[2](l) || 'Sem indicação'; if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(l) }
        seccoes = [...mapa.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'pt')).map(([k, ls]) => ({ titulo: String(k), colunas, linhas: ls }))
      } else seccoes = [{ colunas, linhas: todas }]
      const d = { titulo: t.toUpperCase(), subtitulo, orientacao: orientacao === 'auto' ? (colunas.length > 6 ? 'landscape' : 'portrait') : orientacao, seccoes }
      await (formato === 'excel' ? documentoExcel(d) : documentoPdf(d))
      aoFechar()
    } catch (e) {
      avisar?.(e.message, 'erro')
    } finally {
      setAGerar(false)
    }
  }
  return (
    <Modal titulo="Imprimir a lista" aoFechar={aoFechar} largo rodape={<>
      <button type="button" className="btn btn-outline-secondary" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="btn btn-outline-success" disabled={!colunas.length || aGerar} onClick={() => gerar('excel')}><i className="fa fa-file-excel me-1" />Excel</button>
      <button type="button" className="btn btn-theme" disabled={!colunas.length || aGerar} onClick={() => gerar('pdf')}><i className="fa fa-print me-1" />{aGerar ? 'A preparar…' : 'Imprimir (PDF)'}</button>
    </>}>
      <div className="row g-2 mb-3">
        <div className="col-md-8"><label className="form-label small fw-bold" htmlFor="rl-t">Título do relatório</label><input id="rl-t" className="form-control" value={t} onChange={(e) => setT(e.target.value)} /></div>
        <div className="col-md-4"><label className="form-label small fw-bold" htmlFor="rl-o">Folha</label><select id="rl-o" className="form-select" value={orientacao} onChange={(e) => setOrientacao(e.target.value)}><option value="auto">Automática</option><option value="portrait">Ao alto</option><option value="landscape">Deitada</option></select></div>
        {grupos.length > 0 && <div className="col-md-6"><label className="form-label small fw-bold" htmlFor="rl-g">Agrupar</label><select id="rl-g" className="form-select" value={grupo} onChange={(e) => setGrupo(e.target.value)}><option value="">Sem grupos (uma só lista)</option>{grupos.map(([k, r]) => <option key={k} value={k}>Por {r}</option>)}</select></div>}
        {expandir && <div className="col-md-6 d-flex align-items-end"><label className="form-check"><input type="checkbox" className="form-check-input" checked={porItem} onChange={(e) => setPorItem(e.target.checked)} /> <span className="form-check-label">{expandir.rotulo}</span></label></div>}
      </div>
      <div className="small text-muted mb-1">{linhas.length} pessoa(s) — as da lista que está à vista (com os filtros escolhidos). Marque os campos; a ordem é a das setas.</div>
      <div className="row">
        <div className="col-md-6">
          <div className="fw-bold small mb-1">Campos disponíveis</div>
          <div className="border rounded p-2" style={{ maxHeight: 320, overflowY: 'auto' }}>
            {campos.map((c) => <label key={c.chave} className="form-check d-block"><input type="checkbox" className="form-check-input" checked={escolha.includes(c.chave)} onChange={() => marcar(c.chave)} /> <span className="form-check-label">{c.titulo}</span></label>)}
          </div>
        </div>
        <div className="col-md-6">
          <div className="fw-bold small mb-1">No relatório, por esta ordem ({escolha.length})</div>
          <ol className="list-group list-group-numbered" style={{ maxHeight: 320, overflowY: 'auto' }}>
            {escolha.map((k, i) => (
              <li key={k} className="list-group-item py-1 d-flex align-items-center gap-1 small">
                <span className="flex-grow-1 ms-1">{campos.find((c) => c.chave === k)?.titulo}</span>
                <button type="button" className="btn btn-xs btn-white" disabled={i === 0} onClick={() => mover(k, -1)} aria-label="Subir"><i className="fa fa-arrow-up" /></button>
                <button type="button" className="btn btn-xs btn-white" disabled={i === escolha.length - 1} onClick={() => mover(k, 1)} aria-label="Descer"><i className="fa fa-arrow-down" /></button>
                <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => marcar(k)} aria-label="Tirar"><i className="fa fa-times" /></button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Modal>
  )
}
