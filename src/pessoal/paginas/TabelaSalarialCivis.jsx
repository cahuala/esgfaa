import { useState } from 'react'
import { api } from '../api'
import { useDados } from '../useDados'
import { useSessao } from '../sessao'
import { Cabecalho, Carregando, Erro, Modal } from '../componentes/Ui'
import { exportarExcel, exportarPdf } from '../exportar'
import { lerCsv, lerXlsx } from '../../admin/paginas/academico/lerFolha'

// como no SIGP: «1 234 567,89»
const KZ = (v) => (v === null || v === undefined ? '—' : (() => { const [i, d] = Number(v || 0).toFixed(2).split('.'); return `${i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${d}` })())
const numero = (t) => Number(String(t ?? '').replace(/\s/g, '').replace(',', '.')) || 0
const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/*
  Tabela salarial dos civis por CATEGORIA, como nas folhas salariais (SIGP/DPQ): o salário do civil é o da sua
  categoria («Técnico Superior de 1.ª Classe», «Primeiro Oficial»…) — vencimento base, subsídios de alimentação e
  de transporte, Segurança Social (3 %) e IRT —, não o do cargo. As categorias agrupam-se pela carreira. Carrega-se
  da folha salarial (Excel): o vencimento base de cada categoria é o que mais se repete em quem a tem.
*/
export default function TabelaSalarialCivis() {
  const { pode, avisar } = useSessao()
  const { dados, erro, recarregar } = useDados('/tabela-salarial-civis/categorias')
  const [q, setQ] = useState('')
  const [editar, setEditar] = useState({})
  const [aGuardar, setAGuardar] = useState(null)
  const [carregar, setCarregar] = useState(false)
  const alterar = pode('administrar')
  if (erro) return <Erro texto={erro} aoRepetir={recarregar} />
  if (!dados) return <Carregando />
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const linhas = dados.filter((l) => termos.every((t) => sem(`${l.nome} ${l.carreiraNome}`).includes(t)))
  const grupos = [...new Set(linhas.map((l) => l.carreiraNome))]
  const valor = (l, k) => editar[l.chave]?.[k] ?? (l[k] === null || l[k] === undefined ? '' : String(l[k]).replace('.', ','))
  const mudar = (l, k, v) => setEditar((e) => ({ ...e, [l.chave]: { ...(e[l.chave] ?? {}), [k]: v } }))
  async function guardar(l) {
    const e = editar[l.chave] ?? {}
    const base = numero(e.vencimentoBase ?? l.vencimentoBase)
    if (!base) { avisar('Escreva o vencimento base.', 'erro'); return }
    setAGuardar(l.chave)
    try {
      await api('/tabela-salarial-civis/categorias', { metodo: 'PUT', corpo: { nome: l.nome, carreira: l.carreira || undefined, base, subsidioAlimentacao: numero(e.subsidioAlimentacao ?? l.subsidioAlimentacao), subsidioTransporte: numero(e.subsidioTransporte ?? l.subsidioTransporte) } })
      setEditar(({ [l.chave]: _, ...r }) => { void _; return r })
      avisar(`Vencimento de ${l.nome} actualizado.`)
      recarregar()
    } catch (x) { avisar(x.message, 'erro') } finally { setAGuardar(null) }
  }
  const colunas = [
    { titulo: 'Carreira', valor: (l) => l.carreiraNome }, { titulo: 'Categoria', valor: (l) => l.nome },
    { titulo: 'Venc. Base', valor: (l) => KZ(l.vencimentoBase), alinhar: 'right' }, { titulo: 'Sub. Alimentação', valor: (l) => KZ(l.subsidioAlimentacao), alinhar: 'right' },
    { titulo: 'Sub. Transporte', valor: (l) => KZ(l.subsidioTransporte), alinhar: 'right' }, { titulo: 'Total Ilíq.', valor: (l) => KZ(l.bruto), alinhar: 'right' },
    { titulo: 'Seg. Social', valor: (l) => KZ(l.segSocial), alinhar: 'right' }, { titulo: 'IRT', valor: (l) => KZ(l.irt), alinhar: 'right' }, { titulo: 'Total Líquido', valor: (l) => KZ(l.liquido), alinhar: 'right' },
  ]
  const semValor = dados.filter((l) => !l.definida).length
  return (
    <>
      <Cabecalho titulo={<><i className="fa fa-table me-2 pes-ouro" />Tabela Salarial dos Civis por Categoria</>} subtitulo={`${dados.length} categorias${semValor ? ` · ${semValor} ainda com o valor do nível (DPQ)` : ''}`} migalhas={[['Carreiras'], ['Tabela salarial (civis)']]}>
        {alterar && <button type="button" className="btn btn-theme" onClick={() => setCarregar(true)}><i className="fa fa-file-excel me-1" />Carregar da folha salarial</button>}
        <button type="button" className="btn btn-white" onClick={() => exportarExcel('Tabela Salarial dos Civis por Categoria', colunas, linhas)}><i className="fa fa-file-excel me-1 text-success" />Excel</button>
        <button type="button" className="btn btn-white" onClick={() => exportarPdf('Tabela Salarial dos Civis por Categoria', colunas, linhas)}><i className="fa fa-file-pdf me-1 text-danger" />PDF</button>
      </Cabecalho>
      <div className="pes-info mb-3">O salário do funcionário civil é o da sua <b>categoria</b> (como nas folhas salariais), não o do cargo. Sem vencimento próprio na ficha, as declarações levam o líquido da categoria. Como no DPQ: a Segurança Social é 3 % do vencimento base e o IRT vai por escalões (taxa menos a parcela a deduzir); a categoria sem valor próprio fica com o do seu nível (os seis níveis do DPQ).</div>
      <input type="search" className="form-control mb-3" style={{ maxWidth: 420 }} placeholder="Procurar a categoria ou a carreira…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Procurar" />
      <div className="table-responsive card">
        <table className="table table-sm align-middle mb-0">
          <thead><tr><th>Categoria</th><th className="text-center">Pessoas</th><th className="text-end">Venc. base</th><th className="text-end">Sub. alim.</th><th className="text-end">Sub. transp.</th><th className="text-end">Ilíquido</th><th className="text-end">Seg. Social</th><th className="text-end">IRT</th><th className="text-end">Líquido</th>{alterar && <th />}</tr></thead>
          <tbody>
            {grupos.map((g) => [
              <tr key={`g-${g}`} className="table-light"><td colSpan={alterar ? 10 : 9} className="fw-bold">{g}</td></tr>,
              ...linhas.filter((l) => l.carreiraNome === g).map((l) => (
                <tr key={l.chave}>
                  <td>{l.nome}{!l.definida && <span className="badge bg-light text-muted border ms-1" title="Ainda sem valor próprio: vale o do nível (DPQ)">do nível (DPQ)</span>}</td>
                  <td className="text-center">{l.pessoas || ''}</td>
                  {alterar ? ['vencimentoBase', 'subsidioAlimentacao', 'subsidioTransporte'].map((k) => <td key={k} className="text-end" style={{ width: 130 }}><input className="form-control form-control-sm text-end" value={valor(l, k)} onChange={(e) => mudar(l, k, e.target.value)} aria-label={`${k} de ${l.nome}`} /></td>)
                    : <><td className="text-end">{KZ(l.vencimentoBase)}</td><td className="text-end">{KZ(l.subsidioAlimentacao)}</td><td className="text-end">{KZ(l.subsidioTransporte)}</td></>}
                  <td className="text-end">{KZ(l.bruto)}</td><td className="text-end">{KZ(l.segSocial)}</td><td className="text-end">{KZ(l.irt)}</td><td className="text-end fw-bold">{KZ(l.liquido)}</td>
                  {alterar && <td>{editar[l.chave] && <button type="button" className="btn btn-xs btn-theme" disabled={aGuardar === l.chave} onClick={() => guardar(l)}>Guardar</button>}</td>}
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      {carregar && <CarregarFolha fechar={() => setCarregar(false)} feito={() => { setCarregar(false); recarregar() }} />}
    </>
  )
}

// carregar da folha salarial (Excel/CSV): as colunas da categoria, do vencimento base e dos subsídios reconhecem-se pelo nome
const COLUNAS = { categoria: /^categoria|classe/, base: /venc.*base|vencimento base|salario base|base$/, subsidioAlimentacao: /alimenta/, subsidioTransporte: /transporte/ }
function CarregarFolha({ fechar, feito }) {
  const { avisar } = useSessao()
  const [linhas, setLinhas] = useState(null)
  const [sim, setSim] = useState(null)
  async function ler(f) {
    if (!f) return
    try {
      const t = /\.xlsx$/i.test(f.name) ? await lerXlsx(await f.arrayBuffer()) : lerCsv(await f.text())
      const i = t.findIndex((l) => l.some((h) => COLUNAS.categoria.test(sem(h))) && l.some((h) => COLUNAS.base.test(sem(h))))
      if (i < 0) throw new Error('A folha tem de ter as colunas «Categoria» e «Vencimento base».')
      const idx = Object.fromEntries(Object.entries(COLUNAS).map(([k, re]) => [k, t[i].findIndex((h) => re.test(sem(h)))]))
      const l = t.slice(i + 1).map((r) => ({ categoria: String(r[idx.categoria] ?? '').trim(), base: numero(r[idx.base]), ...(idx.subsidioAlimentacao >= 0 ? { subsidioAlimentacao: numero(r[idx.subsidioAlimentacao]) } : {}), ...(idx.subsidioTransporte >= 0 ? { subsidioTransporte: numero(r[idx.subsidioTransporte]) } : {}) })).filter((x) => x.categoria && x.base > 0)
      setLinhas(l)
      setSim(await api('/tabela-salarial-civis/categorias/carregar', { metodo: 'POST', corpo: { linhas: l, simular: true } }))
    } catch (e) { avisar(e.message, 'erro') }
  }
  const gravar = () => api('/tabela-salarial-civis/categorias/carregar', { metodo: 'POST', corpo: { linhas, simular: false } }).then((r) => { avisar(`${r.categorias.length} categoria(s) carregadas da folha salarial.`); feito() }).catch((e) => avisar(e.message, 'erro'))
  return (
    <Modal titulo="Carregar a tabela da folha salarial" aoFechar={fechar} largo rodape={<><button type="button" className="btn btn-outline-secondary" onClick={fechar}>Cancelar</button><button type="button" className="btn btn-theme" disabled={!sim?.categorias.length} onClick={gravar}>Carregar {sim?.categorias.length ?? 0} categoria(s)</button></>}>
      <p className="small text-muted">A folha salarial dos civis (Excel ou CSV), uma linha por funcionário, com as colunas «Categoria» e «Vencimento base» (e, se houver, os subsídios de alimentação e de transporte). De cada categoria fica o vencimento que mais se repete.</p>
      <input type="file" accept=".xlsx,.csv" className="form-control mb-3" onChange={(e) => ler(e.target.files?.[0])} />
      {sim && (
        <div className="table-responsive" style={{ maxHeight: 380 }}>
          <table className="table table-sm mb-0">
            <thead><tr><th>Categoria</th><th className="text-center">Pessoas</th><th className="text-end">Venc. base</th><th className="text-end">Antes</th><th className="text-end">Sub. alim.</th><th className="text-end">Sub. transp.</th></tr></thead>
            <tbody>{sim.categorias.map((c) => <tr key={c.chave} className={c.valores > 1 ? 'table-warning' : ''}><td>{c.nome}{c.valores > 1 && <div className="small text-muted">{c.valores} valores diferentes na folha: fica o mais comum</div>}</td><td className="text-center">{c.pessoas}</td><td className="text-end fw-bold">{KZ(c.base)}</td><td className="text-end text-muted">{KZ(c.antes)}</td><td className="text-end">{KZ(c.subsidioAlimentacao)}</td><td className="text-end">{KZ(c.subsidioTransporte)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
