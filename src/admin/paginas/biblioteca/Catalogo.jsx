import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, obterFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { imprimirEtiquetas, lerTabela } from './comum'
import Capa from '../../../portal/biblioteca/Capa'
import Exportar from '../../componentes/Exportar'
import PainelBiblioteca from './PainelBiblioteca'
import { JanelaObra } from './Obra'
import { t as tx } from '../../../i18n/linguas'

// os filtros que o painel põe no endereço (cada número abre o catálogo já filtrado)
const FILTROS_URL = ['tipo', 'idioma', 'aquisicao', 'doacaoId', 'suporte', 'semLugar', 'estado', 'assunto']
const NOMES_SUPORTE = { fisico: tx('só na estante (sem digital)'), digital: tx('com versão digital') }

// catálogo da biblioteca: números, pesquisa e lista de obras
function Catalogo() {
  const [resumo, setResumo] = useState(null)
  const gere = useSessao().pode('biblioteca.gerir')
  const [obras, setObras] = useState(null)
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const filtrosUrl = Object.fromEntries(FILTROS_URL.filter((k) => params.get(k)).map((k) => [k, params.get(k)]))
  const chaveUrl = new URLSearchParams(filtrosUrl).toString()
  const f = { q, tipo: filtrosUrl.tipo ?? '' }
  const mudarFiltro = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p) }
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [importar, setImportar] = useState(false)
  const [nova, setNova] = useState(false)
  const ir = useNavigate()
  useEffect(() => { api('/biblioteca').then(setResumo).catch((e) => setErro(e.message)) }, [])
  const procurar = useCallback((filtros) => api(`/biblioteca/obras?${new URLSearchParams(filtros)}`).then(setObras).catch((e) => setErro(e.message)), [])
  // pesquisa enquanto escreve, com uma pequena pausa
  useEffect(() => { const t = setTimeout(() => procurar({ q, ...Object.fromEntries(new URLSearchParams(chaveUrl)) }), 250); return () => clearTimeout(t) }, [q, chaveUrl, procurar])
  if (erro) return <Erro texto={erro} />
  if (!resumo) return <Carregando />

  return (
    <>
      <CabecalhoPagina titulo={tx('Biblioteca')} subtitulo={tx('catálogo de obras, exemplares e versões digitais')} migalhas={[{ rotulo: tx('Biblioteca') }, { rotulo: tx('Catálogo') }]}>
        <div className="d-flex gap-2">
          <button type="button" className="btn btn-white" onClick={() => obterFicheiro('/biblioteca/exportar', 'catalogo-dublin-core.xml').catch((e) => setAviso({ tipo: 'erro', texto: e.message }))} title={tx('Registos Dublin Core (OAI-DC) para repositórios e catálogos colectivos')}><i className="fa fa-file-code me-1" />{tx('Exportar Dublin Core')}</button>
          {obras?.length > 0 && <button type="button" className="btn btn-white" onClick={() => imprimirEtiquetas(obras.flatMap((o) => o.exemplares.map((x) => ({ codigo: x.codigo, cota: o.cota, titulo: o.titulo }))), { titulo: 'etiquetas-dos-exemplares' }).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))} title={tx('As etiquetas (com QR) dos exemplares das obras da lista')}><i className="fa fa-qrcode me-1" />{tx('Etiquetas')}</button>}
          {gere && <button type="button" className="btn btn-white" onClick={() => setImportar(true)}><i className="fa fa-file-excel me-1 text-success" />{tx('Importar do Excel')}</button>}
          {gere && <button type="button" className="btn btn-theme" onClick={() => setNova(true)}><i className="fa fa-plus me-1" />{tx('Registar obra')}</button>}
        </div>
      </CabecalhoPagina>
      <PainelBiblioteca r={resumo} comFiltro={Boolean(chaveUrl || q)} />
      <Painel titulo={obras ? tx('Obras ({0})', { 0: obras.length }) : tx('Obras')} corpo={false}>
        <div className="p-3 d-flex flex-wrap gap-2 border-bottom">
          <input type="search" className="form-control" style={{ maxWidth: 420 }} placeholder={tx('Título, autor, assunto, ISBN, cota ou código do exemplar')} value={f.q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Pesquisar no catálogo')} />
          <select className="form-select" style={{ maxWidth: 240 }} value={f.tipo} onChange={(e) => mudarFiltro('tipo', e.target.value)} aria-label={tx('Tipo de obra')}>
            <option value="">{tx('Todos os tipos')}</option>
            {Object.entries(resumo.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {Object.entries(filtrosUrl).filter(([k]) => k !== 'tipo').map(([k, v]) => (
            <button key={k} type="button" className="btn btn-sm btn-light border align-self-center" onClick={() => mudarFiltro(k, '')} title={tx('Tirar este filtro')}>
              {nomeFiltro(k, v, resumo)} <i className="fa fa-times ms-1" />
            </button>
          ))}
          {obras && (
            <Exportar
              className="ms-auto align-self-center"
              titulo={tx('Catálogo da biblioteca')}
              filtro={[f.tipo && resumo.tipos[f.tipo], ...Object.entries(filtrosUrl).filter(([k]) => k !== 'tipo').map(([k, v]) => nomeFiltro(k, v, resumo)), f.q.trim() && tx('pesquisa: «{0}»', { 0: f.q.trim() })].filter(Boolean).join(' · ')}
              linhas={obras}
              colunas={[
                { titulo: tx('Título'), valor: (o) => (o.subtitulo ? `${o.titulo}: ${o.subtitulo}` : o.titulo) },
                { titulo: tx('Autores'), valor: (o) => o.autores.join('; ') },
                { titulo: tx('Editora'), valor: (o) => o.editora },
                { titulo: tx('Ano'), valor: (o) => o.ano },
                { titulo: tx('Tipo'), valor: (o) => resumo.tipos[o.tipo] },
                { titulo: tx('Cota'), valor: (o) => o.cota },
                { titulo: 'ISBN', valor: (o) => o.isbn },
                { titulo: tx('Exemplares'), valor: (o) => o.exemplares.filter((x) => x.estado === 'bom' || x.estado === 'danificado').length },
                { titulo: tx('Disponíveis'), valor: (o) => o.exemplares.filter((x) => (x.estado === 'bom' || x.estado === 'danificado') && !x.emprestimo).length },
                { titulo: tx('Digital'), valor: (o) => Boolean(o.ficheiro) },
              ]}
            />
          )}
        </div>
        {!obras ? <Carregando /> : (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead><tr><th>{tx('Obra')}</th><th>{tx('Tipo')}</th><th>{tx('Cota')}</th><th className="text-center">{tx('Disponíveis')}</th><th className="text-center">{tx('Digital')}</th></tr></thead>
              <tbody>
                {obras.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">{f.q || chaveUrl ? tx('Nada encontrado.') : tx('O catálogo está vazio. Registe a primeira obra.')}</td></tr>}
                {obras.map((o) => {
                  const uteis = o.exemplares.filter((x) => x.estado === 'bom' || x.estado === 'danificado')
                  const livres = uteis.filter((x) => !x.emprestimo).length
                  return (
                    <tr key={o.id}>
                      <td>
                        <div className="d-flex align-items-center gap-3">
                          <Link to={`/biblioteca/obras/${o.id}`} style={{ width: 42, flex: '0 0 42px' }} tabIndex={-1}><Capa o={o} /></Link>
                          <div>
                            <Link to={`/biblioteca/obras/${o.id}`} className="fw-bold text-body" translate="no">{o.titulo}</Link>{o.subtitulo && <span className="text-muted" translate="no">: {o.subtitulo}</span>}
                            <div className="small text-muted" translate="no">{[o.autores.join('; '), o.editora, o.ano].filter(Boolean).join(' · ')}</div>
                            {o.portal === 'aprovado' ? <span className="badge bg-success mt-1"><i className="fa fa-globe me-1" />{tx('no portal')}</span> : o.portal === 'pedido' ? <span className="badge bg-warning text-dark mt-1"><i className="fa fa-hourglass-half me-1" />{tx('à espera do Comandante')}</span> : <span className="badge bg-light text-dark border mt-1"><i className="fa fa-building me-1" />{tx('só na biblioteca')}</span>}
                          </div>
                        </div>
                      </td>
                      <td className="small">{resumo.tipos[o.tipo]}</td>
                      <td className="small text-nowrap" translate="no">{o.cota || '—'}</td>
                      <td className="text-center">{uteis.length ? <span className={`badge ${livres ? 'bg-success' : 'bg-warning text-dark'}`}>{livres} / {uteis.length}</span> : <span className="text-muted small">—</span>}</td>
                      <td className="text-center">{o.ficheiro ? <i className="fa fa-file-pdf text-danger" title={o.acesso === 'docentes' ? tx('Só docentes') : tx('Todos')} /> : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Painel>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      {nova && <JanelaObra meta={resumo} fechar={() => setNova(false)} feito={(g) => { setNova(false); ir(`/biblioteca/obras/${g.id}`) }} falhou={(e) => setAviso({ tipo: 'erro', texto: e.message })} />}
      {importar && <ImportarCatalogo fechar={() => setImportar(false)} feito={(t) => { setImportar(false); setAviso({ texto: t }); procurar({ q, ...filtrosUrl }); api('/biblioteca').then(setResumo).catch(() => {}) }} falhou={(e) => setAviso({ tipo: 'erro', texto: e.message })} />}
    </>
  )
}

// o filtro em palavras (no botão para o tirar e no título do que se exporta)
function nomeFiltro(k, v, r) {
  if (k === 'idioma') return tx('idioma: {0}', { 0: r.idiomas[v] ?? v })
  if (k === 'aquisicao') return tx('entrada: {0}', { 0: r.aquisicoes[v] ?? v })
  if (k === 'suporte') return NOMES_SUPORTE[v] ?? v
  if (k === 'semLugar') return tx('exemplares sem lugar na estante')
  if (k === 'estado') return tx('exemplares: {0}', { 0: r.estados[v] ?? v })
  if (k === 'doacaoId') return tx('da oferta n.º {0}', { 0: v })
  if (k === 'assunto') return tx('assunto: {0}', { 0: v })
  return v
}

const COLUNAS = {
  titulo: /^titulo|^title/, subtitulo: /subtitulo/, autores: /autor/, ano: /^ano|data de publica/, editora: /editora|editor$/, edicao: /edicao/,
  isbn: /isbn/, cota: /cota|cdu|classifica/, assuntos: /assunto|tema|palavras/, idioma: /idioma|lingua/, tipo: /^tipo/, exemplares: /exemplares|quantidade|qtd|n\.? de exemplares/,
  codigos: /tombo|codigo/, localizacao: /localiza|estante|prateleira/, resumo: /resumo|sinopse/,
}

// o modelo para preencher (o cabeçalho que a importação reconhece e duas linhas de exemplo)
const MODELO = [
  ['Título', 'Subtítulo', 'Autores', 'Ano', 'Editora', 'Edição', 'ISBN', 'Cota', 'Assuntos', 'Idioma', 'Tipo', 'Exemplares', 'Tombo', 'Localização', 'Resumo'],
  ['Da Guerra', '', 'Carl von Clausewitz', '1832', 'Edições Sílabo', '3.ª', '9789726182016', '355.01 CLA', 'Estratégia; Teoria da guerra', 'Português', 'Livro', '2', 'T-0001; T-0002', 'Estante A, prateleira 1', ''],
  ['Estratégia Militar', '', 'André Beaufre', '1963', 'Ulisseia', '', '', '355.4 BEA', 'Estratégia', 'Português', 'Livro', '1', '', 'Estante A, prateleira 2', ''],
]
async function descarregarModelo() {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  await writeXlsxFile([MODELO[0].map((t) => ({ value: t, fontWeight: 'bold', backgroundColor: '#14100e', textColor: '#ffffff' })), ...MODELO.slice(1).map((l) => l.map((v) => (v ? { value: v, type: String } : null)))], { columns: MODELO[0].map((t) => ({ width: Math.max(14, t.length + 4) })), sheet: 'Livros' }).toFile('modelo-catalogo-biblioteca.xlsx')
}

// importar o catálogo do Excel: primeiro simula (quantas obras novas, as que já existem, os erros), depois importa
function ImportarCatalogo({ fechar, feito, falhou }) {
  const [tabela, setTabela] = useState(null)
  const [simulado, setSimulado] = useState(null)
  const [aEnviar, setAEnviar] = useState(false)
  async function escolher(ficheiro) {
    if (!ficheiro) return
    try {
      const t = await lerTabela(ficheiro, COLUNAS)
      if (!t.colunas.includes('titulo')) throw new Error(tx('A folha tem de ter a coluna «Título».'))
      setTabela(t)
      setSimulado(await api('/biblioteca/importar', { metodo: 'POST', corpo: { linhas: t.linhas, simular: true } }))
    } catch (e) { falhou(e) }
  }
  async function importar() {
    setAEnviar(true)
    try {
      const r = await api('/biblioteca/importar', { metodo: 'POST', corpo: { linhas: tabela.linhas, simular: false } })
      feito(tx('{0} obra(s) e {1} exemplar(es) importados; {2} já estavam no catálogo.', { 0: r.novas, 1: r.exemplares, 2: r.existentes }))
    } catch (e) { falhou(e) } finally { setAEnviar(false) }
  }
  return (
    <Janela larga titulo={<><i className="fa fa-file-excel me-2 text-success" />{tx('Importar o catálogo do Excel')}</>} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={!simulado?.novas || aEnviar} onClick={importar}>{aEnviar ? tx('A importar…') : tx('Importar {0} obra(s)', { 0: simulado?.novas ?? 0 })}</button></>}>
      <p className="small text-muted">{tx('Uma linha por obra, com o cabeçalho por cima. Colunas reconhecidas: Título (obrigatória), Subtítulo, Autores (separados por «;»), Ano, Editora, Edição, ISBN, Cota/CDU, Assuntos, Idioma, Tipo, Exemplares (quantos), Tombo (os números, separados por «;»), Localização, Resumo. Obras que já estão no catálogo (o mesmo ISBN, ou o mesmo título, ano e autor) não se repetem.')}</p>
      <div className="d-flex gap-2 mb-2">
        <button type="button" className="btn btn-outline-success text-nowrap" onClick={() => descarregarModelo().catch(falhou)}><i className="fa fa-download me-1" />{tx('Descarregar o modelo')}</button>
        <input type="file" accept=".xlsx,.csv" className="form-control" onChange={(e) => escolher(e.target.files?.[0])} aria-label={tx('Folha (.xlsx ou .csv)')} />
      </div>
      {simulado && (
        <div className="alert alert-info mb-0">
          {tx('{0} linha(s) lida(s): {1} obra(s) nova(s) com {2} exemplar(es); {3} já no catálogo.', { 0: tabela.linhas.length, 1: simulado.novas, 2: simulado.exemplares, 3: simulado.existentes })}
          {simulado.erros.length > 0 && <ul className="mb-0 mt-2 small text-danger">{simulado.erros.slice(0, 10).map((e) => <li key={e}>{e}</li>)}{simulado.erros.length > 10 && <li>… {simulado.erros.length - 10}</li>}</ul>}
          <div className="small mt-1 text-muted">{tx('Colunas encontradas')}: {tabela.colunas.join(', ')}</div>
        </div>
      )}
    </Janela>
  )
}

export default Catalogo
