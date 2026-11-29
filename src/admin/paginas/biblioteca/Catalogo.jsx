import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, obterFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import { imprimirEtiquetas, lerTabela } from './comum'
import Capa from '../../../portal/biblioteca/Capa'
import Exportar from '../../componentes/Exportar'
import { t as tx } from '../../../i18n/linguas'

const NUMEROS = [['obras', tx('Obras'), 'fa-book', 'bg-theme'], ['exemplares', tx('Exemplares'), 'fa-barcode', 'bg-dark'], ['ativos', tx('Emprestados'), 'fa-hand-holding', 'bg-info'], ['atrasados', tx('Em atraso'), 'fa-clock', 'bg-danger'], ['digitais', tx('Digitais'), 'fa-file-pdf', 'bg-success'], ['reservas', tx('Reservas'), 'fa-bookmark', 'bg-purple']]

// catálogo da biblioteca: números, pesquisa e lista de obras
function Catalogo() {
  const [resumo, setResumo] = useState(null)
  const gere = useSessao().pode('biblioteca.gerir')
  const [obras, setObras] = useState(null)
  const [f, setF] = useState({ q: '', tipo: '' })
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [importar, setImportar] = useState(false)
  useEffect(() => { api('/biblioteca').then(setResumo).catch((e) => setErro(e.message)) }, [])
  const procurar = useCallback((filtros) => api(`/biblioteca/obras?${new URLSearchParams(filtros)}`).then(setObras).catch((e) => setErro(e.message)), [])
  // pesquisa enquanto escreve, com uma pequena pausa
  useEffect(() => { const t = setTimeout(() => procurar(f), 250); return () => clearTimeout(t) }, [f, procurar])
  if (erro) return <Erro texto={erro} />
  if (!resumo) return <Carregando />

  return (
    <>
      <CabecalhoPagina titulo={tx('Biblioteca')} subtitulo={tx('catálogo de obras, exemplares e versões digitais')} migalhas={[{ rotulo: tx('Biblioteca') }, { rotulo: tx('Catálogo') }]}>
        <div className="d-flex gap-2">
          <button type="button" className="btn btn-white" onClick={() => obterFicheiro('/biblioteca/exportar', 'catalogo-dublin-core.xml').catch((e) => setAviso({ tipo: 'erro', texto: e.message }))} title={tx('Registos Dublin Core (OAI-DC) para repositórios e catálogos colectivos')}><i className="fa fa-file-code me-1" />{tx('Exportar Dublin Core')}</button>
          {obras?.length > 0 && <button type="button" className="btn btn-white" onClick={() => imprimirEtiquetas(obras.flatMap((o) => o.exemplares.map((x) => ({ codigo: x.codigo, cota: o.cota, titulo: o.titulo }))), { titulo: 'etiquetas-dos-exemplares' }).catch((e) => setAviso({ tipo: 'erro', texto: e.message }))} title={tx('As etiquetas (com QR) dos exemplares das obras da lista')}><i className="fa fa-qrcode me-1" />{tx('Etiquetas')}</button>}
          {gere && <button type="button" className="btn btn-white" onClick={() => setImportar(true)}><i className="fa fa-file-excel me-1 text-success" />{tx('Importar do Excel')}</button>}
          {gere && <Link to="/biblioteca/obras/nova" className="btn btn-theme"><i className="fa fa-plus me-1" />{tx('Nova obra')}</Link>}
        </div>
      </CabecalhoPagina>
      <div className="row g-3 mb-3">
        {NUMEROS.map(([k, rotulo, icone, cor]) => (
          <div key={k} className="col-6 col-md">
            <div className={`widget widget-stats ${cor} mb-0`}>
              <div className="stats-icon"><i className={`fa ${icone}`} /></div>
              <div className="stats-info"><h4>{rotulo}</h4><p>{resumo[k]}</p></div>
              {k === 'reservas' && resumo[k] > 0 && <div className="stats-link"><Link to="/biblioteca/emprestimos?estado=reservas">{tx('Atender')} <i className="fa fa-arrow-alt-circle-right" /></Link></div>}
              {k === 'atrasados' && resumo[k] > 0 && <div className="stats-link"><Link to="/biblioteca/emprestimos?estado=atrasados">{tx('Ver atrasos')} <i className="fa fa-arrow-alt-circle-right" /></Link></div>}
            </div>
          </div>
        ))}
      </div>
      <Painel titulo={obras ? tx('Obras ({0})', { 0: obras.length }) : tx('Obras')} corpo={false}>
        <div className="p-3 d-flex flex-wrap gap-2 border-bottom">
          <input type="search" className="form-control" style={{ maxWidth: 420 }} placeholder={tx('Título, autor, assunto, ISBN, cota ou código do exemplar')} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label={tx('Pesquisar no catálogo')} />
          <select className="form-select" style={{ maxWidth: 240 }} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} aria-label={tx('Tipo de obra')}>
            <option value="">{tx('Todos os tipos')}</option>
            {Object.entries(resumo.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {obras && (
            <Exportar
              className="ms-auto align-self-center"
              titulo={tx('Catálogo da biblioteca')}
              filtro={[f.tipo && resumo.tipos[f.tipo], f.q.trim() && tx('pesquisa: «{0}»', { 0: f.q.trim() })].filter(Boolean).join(' · ')}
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
                {obras.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">{f.q || f.tipo ? tx('Nada encontrado.') : tx('O catálogo está vazio. Registe a primeira obra.')}</td></tr>}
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
      {importar && <ImportarCatalogo fechar={() => setImportar(false)} feito={(t) => { setImportar(false); setAviso({ texto: t }); procurar(f); api('/biblioteca').then(setResumo).catch(() => {}) }} falhou={(e) => setAviso({ tipo: 'erro', texto: e.message })} />}
    </>
  )
}

const COLUNAS = {
  titulo: /^titulo|^title/, subtitulo: /subtitulo/, autores: /autor/, ano: /^ano|data de publica/, editora: /editora|editor$/, edicao: /edicao/,
  isbn: /isbn/, cota: /cota|cdu|classifica/, assuntos: /assunto|tema|palavras/, idioma: /idioma|lingua/, tipo: /^tipo/, exemplares: /exemplares|quantidade|qtd|n\.? de exemplares/,
  codigos: /tombo|codigo/, localizacao: /localiza|estante|prateleira/, resumo: /resumo|sinopse/,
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
      <input type="file" accept=".xlsx,.csv" className="form-control mb-2" onChange={(e) => escolher(e.target.files?.[0])} aria-label={tx('Folha (.xlsx ou .csv)')} />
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
