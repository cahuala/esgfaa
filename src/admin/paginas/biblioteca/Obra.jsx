import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, obterFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Painel } from '../../componentes/Ui'
import { imprimirEtiquetas } from './comum'
import { confirmar } from '../../../portal/dialogos'
import Capa from '../../../portal/biblioteca/Capa'
import { CampoFicheiro } from '../../componentes/Campo'
import { TAMANHOS } from '../../imagens'
import { t as tx, localAtual } from '../../../i18n/linguas'

const VAZIA = { capa: '', tipo: 'livro', titulo: '', subtitulo: '', autores: [], ano: '', editora: '', edicao: '', isbn: '', cota: '', assuntos: [], idioma: 'pt', resumo: '', acesso: 'todos', aquisicao: 'compra' }
const dia = (iso) => new Date(iso).toLocaleDateString(localAtual())

/*
  A obra no portal (online): só com a autorização do Comandante. Na biblioteca está sempre; para aparecer no portal
  (pesquisa, reservas, leitura da versão digital), o bibliotecário pede e o Comandante aprova em «Por aprovar».
*/
function EstadoPortal({ o, gere, setO, avisar, falhou }) {
  const pedir = () => api(`/biblioteca/obras/${o.id}/portal`, { metodo: 'POST' }).then((g) => { setO(g); avisar({ texto: tx('Pedido enviado ao Comandante.') }) }).catch(falhou)
  const retirar = () => api(`/biblioteca/obras/${o.id}/portal`, { metodo: 'DELETE' }).then((g) => { setO(g); avisar({ texto: tx('A obra saiu do portal (continua na biblioteca).') }) }).catch(falhou)
  const [cor, icone, texto] = o.portal === 'aprovado'
    ? ['alert-success', 'fa-globe', tx('Publicada no portal: os estudantes e docentes encontram-na, reservam-na e lêem a versão digital.')]
    : o.portal === 'pedido'
      ? ['alert-warning', 'fa-hourglass-half', tx('À espera da autorização do Comandante para aparecer no portal (pedido por {0}).', { 0: o.portalPedidoPor || '—' })]
      : ['alert-secondary', 'fa-building', tx('Só na biblioteca: não aparece no portal.')]
  return (
    <div className={`alert ${cor} d-flex flex-wrap align-items-center gap-2`}>
      <i className={`fa ${icone} fa-lg`} />
      <span className="flex-grow-1">{texto}{o.portal === 'local' && o.portalMotivo && <span className="d-block small">{tx('O Comandante recusou: {0}', { 0: o.portalMotivo })}</span>}</span>
      {gere && o.portal === 'local' && <button type="button" className="btn btn-sm btn-theme" onClick={pedir}><i className="fa fa-paper-plane me-1" />{tx('Pedir para publicar no portal')}</button>}
      {gere && o.portal !== 'local' && <button type="button" className="btn btn-sm btn-white" onClick={retirar}>{o.portal === 'pedido' ? tx('Cancelar o pedido') : tx('Retirar do portal')}</button>}
    </div>
  )
}

// ficha de uma obra: dados bibliográficos, versão digital e exemplares
function Obra() {
  const { id } = useParams()
  const nova = id === 'nova'
  const ir = useNavigate()
  // quem só consulta (o Comandante, o Director de Ensino) vê a ficha sem a poder alterar
  const gere = useSessao().pode('biblioteca.gerir')
  const [meta, setMeta] = useState(null)
  const [o, setO] = useState(nova ? VAZIA : null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  useEffect(() => { api('/biblioteca').then(setMeta).catch((e) => setErro(e.message)) }, [])
  useEffect(() => { if (!nova) api(`/biblioteca/obras/${id}`).then(setO).catch((e) => setErro(e.message)) }, [id, nova])
  if (erro) return <Erro texto={erro} />
  if (!meta || !o) return <Carregando />

  async function apagar() {
    if (!(await confirmar(tx('Apagar "{0}" do catálogo, com os {1} exemplar(es) e o histórico de empréstimos?', { 0: o.titulo, 1: o.exemplares.length }), { titulo: tx('Apagar obra'), botao: tx('Apagar'), perigo: true }))) return
    await api(`/biblioteca/obras/${o.id}`, { metodo: 'DELETE' }).then(() => ir('/biblioteca')).catch(falhou)
  }

  return (
    <>
      <CabecalhoPagina titulo={nova ? tx('Nova obra') : o.titulo} subtitulo={nova ? '' : meta.tipos[o.tipo]} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: nova ? tx('Nova obra') : o.titulo }]}>
        {!nova && gere && <button type="button" className="btn btn-white text-danger" onClick={apagar}><i className="fa fa-trash-alt me-1" />{tx('Apagar')}</button>}
      </CabecalhoPagina>
      {!nova && <EstadoPortal o={o} gere={gere} setO={setO} avisar={setAviso} falhou={falhou} />}
      <fieldset disabled={!gere} className="row">
        <div className={nova ? 'col-xl-9' : 'col-xl-7'}>
          <Formulario o={o} meta={meta} nova={nova} feito={(g) => { setAviso({ texto: tx('Obra guardada.') }); if (nova) ir(`/biblioteca/obras/${g.id}`, { replace: true }); else setO(g) }} falhou={falhou} />
        </div>
        {!nova && <div className="col-xl-5"><Exemplares o={o} meta={meta} setO={setO} falhou={falhou} /></div>}
      </fieldset>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

function Formulario({ o, meta, nova, feito, falhou }) {
  const [f, setF] = useState(() => ({ ...o, autores: o.autores.join('\n'), assuntos: o.assuntos.join('; '), ano: o.ano ?? '', isbn: o.isbn ?? '' }))
  const [pdf, setPdf] = useState(null)
  const [remover, setRemover] = useState(false)
  const [aGuardar, setAGuardar] = useState(false)
  const campo = (k) => ({ id: `o-${k}`, value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  async function guardar(e) {
    e.preventDefault()
    setAGuardar(true)
    try {
      const fd = new FormData()
      for (const k of ['capa', 'tipo', 'titulo', 'subtitulo', 'autores', 'ano', 'editora', 'edicao', 'isbn', 'cota', 'assuntos', 'idioma', 'resumo', 'acesso', 'aquisicao']) fd.append(k, f[k] ?? '')
      if (pdf) fd.append('ficheiro', pdf)
      else if (remover) fd.append('removerDigital', 'true')
      const g = await api(nova ? '/biblioteca/obras' : `/biblioteca/obras/${o.id}`, { metodo: nova ? 'POST' : 'PUT', formulario: fd })
      setPdf(null)
      setRemover(false)
      feito(g)
    } catch (falha) {
      falhou(falha)
    } finally {
      setAGuardar(false)
    }
  }
  return (
    <Painel titulo={tx('Dados da obra')}>
      <form onSubmit={guardar}>
        <div className="row g-2">
          <div className="col-md-4"><label className="form-label" htmlFor="o-tipo">{tx('Tipo')}</label><select className="form-select" {...campo('tipo')}>{Object.entries(meta.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-md-8"><label className="form-label fw-bold" htmlFor="o-titulo">{tx('Título')}</label><input className="form-control" {...campo('titulo')} required /></div>
          <div className="col-12"><label className="form-label" htmlFor="o-subtitulo">{tx('Subtítulo')}</label><input className="form-control" {...campo('subtitulo')} /></div>
          <div className="col-md-6"><label className="form-label" htmlFor="o-autores">{tx('Autores')} <span className="text-muted small">{tx('(um por linha)')}</span></label><textarea className="form-control" rows={3} {...campo('autores')} /></div>
          <div className="col-md-6"><label className="form-label" htmlFor="o-assuntos">{tx('Assuntos')} <span className="text-muted small">{tx('(separados por ;)')}</span></label><textarea className="form-control" rows={3} {...campo('assuntos')} /></div>
          <div className="col-md-5"><label className="form-label" htmlFor="o-editora">{tx('Editora')}</label><input className="form-control" {...campo('editora')} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="o-ano">{tx('Ano')}</label><input className="form-control" inputMode="numeric" {...campo('ano')} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="o-edicao">{tx('Edição')}</label><input className="form-control" {...campo('edicao')} placeholder={tx('2.ª')} /></div>
          <div className="col-md-3"><label className="form-label" htmlFor="o-idioma">{tx('Idioma')}</label><select className="form-select" {...campo('idioma')}>{Object.entries(meta.idiomas).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-md-6"><label className="form-label" htmlFor="o-isbn">{tx('ISBN')}</label>
            <div className="input-group">
              <input className="form-control" {...campo('isbn')} placeholder="978-…" />
              <button type="button" className="btn btn-white" disabled={!String(f.isbn ?? '').trim()} onClick={() => api(`/biblioteca/isbn/${encodeURIComponent(String(f.isbn).trim())}`).then((d) => setF((x) => ({ ...x, isbn: d.isbn, titulo: x.titulo || d.titulo, subtitulo: x.subtitulo || d.subtitulo, autores: x.autores || d.autores.join('\n'), editora: x.editora || d.editora, ano: x.ano || d.ano || '', assuntos: x.assuntos || d.assuntos.join('; ') }))).catch(falhou)} title={tx('Preencher o título, os autores, a editora e o ano a partir do ISBN')}><i className="fa fa-magic me-1" />{tx('Preencher')}</button>
            </div>
          </div>
          <div className="col-md-3"><label className="form-label" htmlFor="o-cota">{tx('Cota')} <span className="text-muted small">{tx('(CDU e lugar na estante)')}</span></label><input className="form-control" {...campo('cota')} placeholder={tx('355.01 CLA')} /></div>
          <div className="col-md-3"><label className="form-label" htmlFor="o-aquisicao">{tx('Como entrou')}</label><select className="form-select" {...campo('aquisicao')}><option value="">—</option>{Object.entries(meta.aquisicoes ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-12"><label className="form-label" htmlFor="o-resumo">{tx('Resumo')}</label><textarea className="form-control" rows={4} {...campo('resumo')} /></div>
        </div>
        <fieldset className="border rounded p-2 mt-3">
          <legend className="fs-13px fw-bold float-none w-auto px-1 mb-0">{tx('Capa')}</legend>
          <div className="d-flex gap-3 align-items-start">
            <div style={{ width: 96, flex: '0 0 96px' }}><Capa o={{ ...f, id: o.id ?? 0, autores: f.autores.split('\n').filter(Boolean), titulo: f.titulo || tx('Título') }} /></div>
            <div className="flex-grow-1">
              <CampoFicheiro id="o-capa" tipo="imagem" valor={f.capa} onChange={(capa) => setF({ ...f, capa })} recomendado={TAMANHOS.livro} />
              <div className="small text-muted mt-1">{tx('Fotografia ou digitalização da capa (JPG, PNG ou WebP, vertical). Sem imagem, o portal desenha uma capa com o título e o autor.')}</div>
            </div>
          </div>
        </fieldset>
        <fieldset className="border rounded p-2 mt-3">
          <legend className="fs-13px fw-bold float-none w-auto px-1 mb-0">{tx('Versão digital (PDF)')}</legend>
          {o.ficheiro && !remover && (
            <div className="d-flex align-items-center gap-2 mb-2">
              <i className="fa fa-file-pdf text-danger" />
              <button type="button" className="btn btn-link p-0" onClick={() => obterFicheiro(`/biblioteca/obras/${o.id}/digital?ver=1`, o.ficheiro.nome, { abrir: true }).catch(falhou)}>{o.ficheiro.nome}</button>
              <span className="small text-muted">{Math.round(o.ficheiro.tamanho / 1024)} {tx('KB')}</span>
              <button type="button" className="btn btn-xs btn-white text-danger ms-auto" onClick={() => setRemover(true)}>{tx('Retirar')}</button>
            </div>
          )}
          {remover && <div className="small text-danger mb-2">{tx('A versão digital será retirada ao guardar.')} <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setRemover(false)}>{tx('Desfazer')}</button></div>}
          <div className="row g-2">
            <div className="col-md-7"><input type="file" accept="application/pdf" className="form-control" onChange={(e) => setPdf(e.target.files[0] || null)} aria-label={tx('Ficheiro PDF')} /></div>
            <div className="col-md-5"><select className="form-select" {...campo('acesso')} aria-label={tx('Quem pode ler')}>{Object.entries(meta.acessos).map(([k, v]) => <option key={k} value={k}>{tx('Lêem:')} {v}</option>)}</select></div>
          </div>
        </fieldset>
        <div className="mt-3 d-flex gap-2">
          <button type="submit" className="btn btn-theme" disabled={aGuardar}>{aGuardar ? tx('A guardar…') : tx('Guardar')}</button>
          {nova && <Link to="/biblioteca" className="btn btn-white">{tx('Cancelar')}</Link>}
        </div>
      </form>
    </Painel>
  )
}

function Exemplares({ o, meta, setO, falhou }) {
  const [n, setN] = useState({ quantidade: 1, localizacao: '', codigo: '', estanteId: '', prateleira: '' })
  // a planta: as estantes (para dizer onde está cada exemplar)
  const [estantes, setEstantes] = useState([])
  useEffect(() => { api('/biblioteca/estantes').then(setEstantes).catch(() => {}) }, [])
  const prateleiras = (id) => Array.from({ length: estantes.find((e) => String(e.id) === String(id))?.prateleiras ?? 0 }, (_, i) => String(i + 1))
  const [aCriar, setACriar] = useState(false)
  async function adicionar(e) {
    e.preventDefault()
    setACriar(true)
    try {
      setO(await api(`/biblioteca/obras/${o.id}/exemplares`, { metodo: 'POST', corpo: { quantidade: Number(n.quantidade), localizacao: n.localizacao, ...(n.estanteId ? { estanteId: Number(n.estanteId), prateleira: n.prateleira } : {}), ...(n.codigo ? { codigo: n.codigo } : {}) } }))
      setN({ ...n, codigo: '' })
    } catch (falha) {
      falhou(falha)
    } finally {
      setACriar(false)
    }
  }
  const mudar = (x, corpo) => api(`/biblioteca/exemplares/${x.id}`, { metodo: 'PUT', corpo }).then(setO).catch(falhou)
  async function apagar(x) {
    if (!(await confirmar(tx('Apagar o exemplar {0}? Para um livro que saiu do acervo, prefira o estado "Abatido".', { 0: x.codigo }), { titulo: tx('Apagar exemplar'), botao: tx('Apagar'), perigo: true }))) return
    await api(`/biblioteca/exemplares/${x.id}`, { metodo: 'DELETE' }).then(setO).catch(falhou)
  }
  return (
    <Painel titulo={tx('Exemplares ({0})', { 0: o.exemplares.length })} corpo={false} acoes={o.exemplares.length > 0 && <button type="button" className="btn btn-xs btn-white" onClick={() => imprimirEtiquetas(o.exemplares.map((x) => ({ codigo: x.codigo, cota: o.cota, titulo: o.titulo })), { titulo: `etiquetas-${o.id}` }).catch(falhou)}><i className="fa fa-qrcode me-1" />{tx('Etiquetas')}</button>}>
      <div className="list-group list-group-flush">
        {o.exemplares.length === 0 && <div className="list-group-item text-muted small">{tx('Sem exemplares físicos')}{o.ficheiro ? tx(' (só digital)') : ''}.</div>}
        {o.exemplares.map((x) => (
          <div key={x.id} className="list-group-item">
            <div className="d-flex align-items-center gap-2">
              <b className="font-monospace">{x.codigo}</b>
              <select className="form-select form-select-sm w-auto" value={x.estado} onChange={(e) => mudar(x, { estado: e.target.value })} aria-label={tx('Estado de {0}', { 0: x.codigo })}>{Object.entries(meta.estados).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <span className="ms-auto">
                {x.emprestimo
                  ? <span className={`badge ${new Date(x.emprestimo.prazo) < new Date() ? 'bg-danger' : 'bg-info'}`}>{tx('Emprestado até')} {dia(x.emprestimo.prazo)}</span>
                  : x.emConsulta ? <span className="badge bg-purple">{tx('Numa sala de leitura')}</span> : <span className="badge bg-success">{tx('Na estante')}</span>}
              </span>
              <button type="button" className="btn btn-xs btn-white text-danger" onClick={() => apagar(x)} aria-label={tx('Apagar {0}', { 0: x.codigo })}><i className="fa fa-trash-alt" /></button>
            </div>
            {estantes.length > 0 && (
              <div className="d-flex gap-1 mt-1">
                <select className="form-select form-select-sm w-auto" value={x.estanteId ?? ''} onChange={(e) => mudar(x, { estanteId: e.target.value ? Number(e.target.value) : null, prateleira: '' })} aria-label={tx('Estante de {0}', { 0: x.codigo })}><option value="">{tx('Estante…')}</option>{estantes.map((e) => <option key={e.id} value={e.id}>{e.codigo}{e.nome ? ` · ${e.nome}` : ''}</option>)}</select>
                {x.estanteId && <select className="form-select form-select-sm w-auto" value={x.prateleira ?? ''} onChange={(e) => mudar(x, { prateleira: e.target.value })} aria-label={tx('Prateleira de {0}', { 0: x.codigo })}><option value="">{tx('Prateleira…')}</option>{prateleiras(x.estanteId).map((p) => <option key={p}>{p}</option>)}</select>}
              </div>
            )}
            <div className="small text-muted mt-1">
              {x.estante ? [x.estante.local, `${tx('Estante')} ${x.estante.codigo}`, x.prateleira && `${tx('Prateleira')} ${x.prateleira}`].filter(Boolean).join(' · ') : x.localizacao || tx('Sem localização')}
              {x.emprestimo && <> {tx('· com')} <b>{x.emprestimo.leitor.nome}</b> ({x.emprestimo.leitor.numero})</>}
            </div>
          </div>
        ))}
      </div>
      <form className="panel-body border-top" onSubmit={adicionar}>
        <div className="row g-2 align-items-end">
          <div className="col-3"><label className="form-label small" htmlFor="x-qtd">{tx('Quantos')}</label><input id="x-qtd" type="number" min={1} max={50} className="form-control form-control-sm" value={n.quantidade} onChange={(e) => setN({ ...n, quantidade: e.target.value, codigo: '' })} /></div>
          {estantes.length > 0 ? <>
            <div className="col-3"><label className="form-label small" htmlFor="x-est">{tx('Estante')}</label><select id="x-est" className="form-select form-select-sm" value={n.estanteId} onChange={(e) => setN({ ...n, estanteId: e.target.value, prateleira: '' })}><option value="">—</option>{estantes.map((e) => <option key={e.id} value={e.id}>{e.codigo}{e.nome ? ` · ${e.nome}` : ''}</option>)}</select></div>
            <div className="col-2"><label className="form-label small" htmlFor="x-prat">{tx('Prateleira')}</label><select id="x-prat" className="form-select form-select-sm" value={n.prateleira} onChange={(e) => setN({ ...n, prateleira: e.target.value })} disabled={!n.estanteId}><option value="">—</option>{prateleiras(n.estanteId).map((p) => <option key={p}>{p}</option>)}</select></div>
          </> : <div className="col-5"><label className="form-label small" htmlFor="x-loc">{tx('Localização')}</label><input id="x-loc" className="form-control form-control-sm" value={n.localizacao} onChange={(e) => setN({ ...n, localizacao: e.target.value })} placeholder={tx('Sala 1, estante 3')} /></div>}
          <div className="col-4"><label className="form-label small" htmlFor="x-cod">{tx('Código')}</label><input id="x-cod" className="form-control form-control-sm" value={n.codigo} onChange={(e) => setN({ ...n, codigo: e.target.value, quantidade: 1 })} placeholder={tx('automático')} /></div>
        </div>
        <button type="submit" className="btn btn-sm btn-theme mt-2" disabled={aCriar}><i className="fa fa-plus me-1" />{aCriar ? tx('A registar…') : tx('Registar exemplar(es)')}</button>
      </form>
    </Painel>
  )
}

export default Obra
