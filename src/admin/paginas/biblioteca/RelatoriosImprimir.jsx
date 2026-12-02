import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { CabecalhoPagina, Carregando, Erro } from '../../componentes/Ui'
import Documento from '../academico/documentos/Documento'
import { dataPt, descarregarCsv } from '../academico/documentos/csv'
import { useAssinantesBiblioteca } from './assinantes'
import { t as tx } from '../../../i18n/linguas'

/*
  Os relatórios da biblioteca para imprimir, no formato dos documentos da Escola (o brasão, a Escola e a
  Biblioteca, a data por extenso), assinados pelo Chefe da Biblioteca (o nome e o posto vêm do Pessoal); os que
  precisam do Comandante (o inventário e a proposta de abate) levam o «Aprovado». Descarregam-se também em Word e Excel.
*/
const TIPOS = [
  ['inventario', 'fa-clipboard-list', tx('Inventário do acervo'), false, true],
  ['estantes', 'fa-th', tx('Exemplares por estante e prateleira'), false, true],
  ['aquisicoes', 'fa-star', tx('Novas aquisições do período'), true, false],
  ['emprestimos', 'fa-exchange-alt', tx('Empréstimos do período'), true, false],
  ['atrasos', 'fa-clock', tx('Empréstimos em atraso'), false, false],
  ['requisitadas', 'fa-fire', tx('Obras mais requisitadas'), true, false],
  ['abate', 'fa-trash-alt', tx('Proposta de abate de exemplares'), false, true],
  ['estatistica', 'fa-chart-pie', tx('Estatística do acervo'), false, false],
]
const COM_COMANDANTE = new Set(['inventario', 'abate'])
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export default function RelatoriosImprimir() {
  const [p, setP] = useSearchParams()
  const tipo = p.get('tipo') ?? ''
  const hoje = new Date()
  const de = p.get('de') || iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1))
  const ate = p.get('ate') || iso(hoje)
  const def = TIPOS.find((t) => t[0] === tipo)
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const quem = useAssinantesBiblioteca()
  const chave = def ? `${tipo}|${def[3] ? `${de}|${ate}` : ''}` : ''
  useEffect(() => {
    if (!chave) return
    const [t, d, a] = chave.split('|')
    api(`/biblioteca/relatorios/${t}${d ? `?de=${d}&ate=${a}` : ''}`).then((r) => setDados({ chave, r })).catch((e) => setErro(e.message))
  }, [chave])
  const mudar = (k, v) => { const n = new URLSearchParams(p); n.set(k, v); setP(n) }

  if (!def) {
    return (
      <>
        <CabecalhoPagina titulo={tx('Relatórios para imprimir')} subtitulo={tx('no formato dos documentos da Escola, assinados pelo Chefe da Biblioteca')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Relatórios para imprimir') }]} />
        <div className="row">
          {TIPOS.map(([k, icone, nome, periodo]) => (
            <div key={k} className="col-xl-3 col-md-4 col-sm-6 mb-3">
              <Link to={`?tipo=${k}`} className="card h-100 text-body text-decoration-none esg-cartao-link">
                <div className="card-body">
                  <i className={`fa ${icone} fa-2x text-theme mb-2`} />
                  <div className="fw-bold">{nome}</div>
                  <div className="small text-muted">{[periodo && tx('por período'), COM_COMANDANTE.has(k) && tx('aprovado pelo Comandante')].filter(Boolean).join(' · ') || tx('à data de hoje')}</div>
                </div>
              </Link>
            </div>
          ))}
          <div className="col-xl-3 col-md-4 col-sm-6 mb-3">
            <Link to="/biblioteca/ofertas" className="card h-100 text-body text-decoration-none esg-cartao-link"><div className="card-body"><i className="fa fa-file-signature fa-2x text-theme mb-2" /><div className="fw-bold">{tx('Termos de aceitação de ofertas')}</div><div className="small text-muted">{tx('aprovado pelo Comandante')}</div></div></Link>
          </div>
        </div>
      </>
    )
  }
  if (erro) return <Erro texto={erro} />
  const r = dados?.chave === chave ? dados.r : null
  if (!r || !quem) return <Carregando />
  const { colunas, linhas } = tabela(tipo, r)
  const subtitulo = def[3] ? `De ${dataPt(r.de)} a ${dataPt(r.ate)}` : `À data de ${dataPt(r.geradoEm)}`
  const aprovado = COM_COMANDANTE.has(tipo) ? quem.comandante : null
  const excel = () => descarregarCsv(tipo, [[r.titulo], [subtitulo], [], colunas, ...linhas], { assinaturas: [quem.chefe], ...(aprovado ? { aprovado } : {}) })
  return (
    <Documento titulo={r.titulo} subtitulo={subtitulo} voltar="/biblioteca/relatorios-imprimir" orgao="Biblioteca da Escola Superior de Guerra" paisagem={def[4] || colunas.length > 6} aprovado={aprovado} assinaturas={[quem.chefe]}
      acoes={<>
        {def[3] && <><input type="date" className="form-control" style={{ width: 160 }} value={de} onChange={(e) => mudar('de', e.target.value)} aria-label={tx('De')} /><input type="date" className="form-control" style={{ width: 160 }} value={ate} onChange={(e) => mudar('ate', e.target.value)} aria-label={tx('Até')} /></>}
        <button type="button" className="btn btn-white" onClick={excel}><i className="fa fa-file-excel me-1 text-success" />{tx('Excel')}</button>
      </>}>
      {tipo === 'estatistica' ? <Estatistica r={r} /> : (
        <>
          <table>
            <thead><tr>{colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {linhas.map((l, i) => <tr key={i}>{l.map((v, k) => <td key={k}>{v}</td>)}</tr>)}
              {!linhas.length && <tr><td colSpan={colunas.length} style={{ textAlign: 'center' }}>Nada a registar.</td></tr>}
            </tbody>
          </table>
          {tipo === 'abate' && linhas.length > 0 && <p style={{ textAlign: 'justify' }}>Propõe-se o abate ao acervo dos {linhas.length} exemplar(es) acima, perdidos ou danificados sem recuperação, e a sua retirada do catálogo da Biblioteca.</p>}
          {tipo === 'inventario' && <p>Total: {linhas.length} obra(s), {r.linhas.reduce((s, o) => s + o.exemplares.length, 0)} exemplar(es).</p>}
        </>
      )}
    </Documento>
  )
}

// as colunas e as linhas de cada relatório (as mesmas no ecrã, no papel e no Excel)
function tabela(tipo, r) {
  const n = r.nomes
  const N = (l) => l.map((x, i) => [i + 1, ...x])
  if (tipo === 'inventario') return { colunas: ['N.º', 'Cota', 'Título', 'Autor(es)', 'Editora / Ano', 'Tipo', 'Entrada', 'Ex.', 'N.º de tombo', 'Digital'], linhas: N(r.linhas.map((o) => [o.cota, o.titulo, o.autores, [o.editora, o.ano].filter(Boolean).join(', '), n.tipos[o.tipo] ?? o.tipo, n.aquisicoes[o.aquisicao] ?? '', o.exemplares.length, o.exemplares.map((x) => x.codigo).join(', '), o.digital ? 'Sim' : 'Não'])) }
  if (tipo === 'estantes') {
    const l = r.linhas.flatMap((o) => o.exemplares.map((x) => ({ ...x, cota: o.cota, titulo: o.titulo, autores: o.autores })))
      .sort((a, b) => (a.estante || '~').localeCompare(b.estante || '~') || String(a.prateleira).localeCompare(String(b.prateleira), 'pt', { numeric: true }) || a.codigo.localeCompare(b.codigo, 'pt', { numeric: true }))
    return { colunas: ['N.º', 'Estante', 'Prateleira', 'N.º de tombo', 'Cota', 'Título', 'Autor(es)', 'Estado'], linhas: N(l.map((x) => [x.estante || 'Sem lugar', x.prateleira, x.codigo, x.cota, x.titulo, x.autores, x.emprestado ? 'Emprestado' : n.estados[x.estado] ?? x.estado])) }
  }
  if (tipo === 'aquisicoes') return { colunas: ['N.º', 'Data', 'Título', 'Autor(es)', 'Editora / Ano', 'ISBN', 'Entrada', 'Oferecido por', 'Ex.'], linhas: N(r.linhas.map((o) => [dataPt(o.entrada), o.titulo, o.autores, [o.editora, o.ano].filter(Boolean).join(', '), o.isbn, n.aquisicoes[o.aquisicao] ?? '', o.doador, o.exemplares])) }
  if (tipo === 'emprestimos') return { colunas: ['N.º', 'Leitor', 'Posto', 'Tipo', 'Obra', 'N.º de tombo', 'Emprestado', 'Prazo', 'Devolvido'], linhas: N(r.linhas.map((e) => [e.nome, e.posto, e.tipo, e.titulo, e.codigo, dataPt(e.emprestadoEm), dataPt(e.prazo), e.devolvidoEm ? dataPt(e.devolvidoEm) : '—'])) }
  if (tipo === 'atrasos') return { colunas: ['N.º', 'Leitor', 'Posto', 'Tipo', 'Obra', 'N.º de tombo', 'Emprestado', 'Prazo', 'Dias de atraso'], linhas: N(r.linhas.map((e) => [e.nome, e.posto, e.tipo, e.titulo, e.codigo, dataPt(e.emprestadoEm), dataPt(e.prazo), e.dias])) }
  if (tipo === 'requisitadas') return { colunas: ['N.º', 'Título', 'Autor(es)', 'Cota', 'Empréstimos'], linhas: N(r.linhas.map((o) => [o.titulo, o.autores, o.cota, o.vezes])) }
  if (tipo === 'abate') return { colunas: ['N.º', 'N.º de tombo', 'Cota', 'Título', 'Autor(es)', 'Estado'], linhas: N(r.linhas.map((x) => [x.codigo, x.cota, x.titulo, x.autores, n.estados[x.estado] ?? x.estado])) }
  // estatística (no Excel, os quatro quadros seguidos)
  const quadro = (titulo, obj, nomes) => [[titulo, 'Obras', 'Exemplares'], ...Object.entries(obj).sort((a, b) => b[1].obras - a[1].obras).map(([k, v]) => [nomes?.[k] ?? (k || 'Não indicado'), v.obras, v.exemplares]), []]
  return { colunas: [], linhas: [...quadro('Por tipo', r.porTipo, n.tipos), ...quadro('Por idioma', r.porIdioma, n.idiomas), ...quadro('Por forma de aquisição', r.porAquisicao, n.aquisicoes), ...quadro('Por classe (CDU)', r.porClasse, n.classes), ['Total', r.total.obras, r.total.exemplares]] }
}

function Quadro({ titulo, obj, nomes }) {
  return (
    <table>
      <thead><tr><th>{titulo}</th><th>Obras</th><th>Exemplares</th></tr></thead>
      <tbody>{Object.entries(obj).sort((a, b) => b[1].obras - a[1].obras).map(([k, v]) => <tr key={k}><td>{nomes?.[k] ?? (k && k !== 'outra' ? k : 'Sem classificação / não indicado')}</td><td>{v.obras}</td><td>{v.exemplares}</td></tr>)}</tbody>
    </table>
  )
}

function Estatistica({ r }) {
  const n = r.nomes
  return (
    <>
      <p>Acervo: <b>{r.total.obras}</b> obra(s), <b>{r.total.exemplares}</b> exemplar(es) em uso, <b>{r.total.digitais}</b> com versão digital.</p>
      <Quadro titulo="Por tipo" obj={r.porTipo} nomes={n.tipos} />
      <Quadro titulo="Por idioma" obj={r.porIdioma} nomes={n.idiomas} />
      <Quadro titulo="Por forma de aquisição" obj={r.porAquisicao} nomes={n.aquisicoes} />
      <Quadro titulo="Por classe (CDU)" obj={r.porClasse} nomes={n.classes} />
    </>
  )
}
