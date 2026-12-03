import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, obterFicheiro } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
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

// ficha de uma obra: os dados bibliográficos, a versão digital e os exemplares; registar e editar abrem em janela
function Obra() {
  const { id } = useParams()
  const nova = id === 'nova'
  const ir = useNavigate()
  // quem só consulta (o Comandante, o Director de Ensino) vê a ficha sem a poder alterar
  const gere = useSessao().pode('biblioteca.gerir')
  const [meta, setMeta] = useState(null)
  const [o, setO] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [editar, setEditar] = useState(false)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  useEffect(() => { api('/biblioteca').then(setMeta).catch((e) => setErro(e.message)) }, [])
  useEffect(() => { if (!nova) api(`/biblioteca/obras/${id}`).then(setO).catch((e) => setErro(e.message)) }, [id, nova])
  if (erro) return <Erro texto={erro} />
  // o endereço antigo de «Nova obra»: a janela, e ao fechar volta ao catálogo
  if (nova) return meta ? <JanelaObra meta={meta} fechar={() => ir('/biblioteca')} feito={(g) => ir(`/biblioteca/obras/${g.id}`, { replace: true })} falhou={(e) => setErro(e.message)} /> : <Carregando />
  if (!meta || !o) return <Carregando />

  async function apagar() {
    if (!(await confirmar(tx('Apagar "{0}" do catálogo, com os {1} exemplar(es) e o histórico de empréstimos?', { 0: o.titulo, 1: o.exemplares.length }), { titulo: tx('Apagar obra'), botao: tx('Apagar'), perigo: true }))) return
    await api(`/biblioteca/obras/${o.id}`, { metodo: 'DELETE' }).then(() => ir('/biblioteca')).catch(falhou)
  }

  return (
    <>
      <CabecalhoPagina titulo={o.titulo} subtitulo={meta.tipos[o.tipo]} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: o.titulo }]}>
        {gere && <div className="d-flex gap-2">
          <button type="button" className="btn btn-theme" onClick={() => setEditar(true)}><i className="fa fa-pen me-1" />{tx('Editar os dados')}</button>
          <button type="button" className="btn btn-white text-danger" onClick={apagar}><i className="fa fa-trash-alt me-1" />{tx('Apagar')}</button>
        </div>}
      </CabecalhoPagina>
      <EstadoPortal o={o} gere={gere} setO={setO} avisar={setAviso} falhou={falhou} />
      <div className="row">
        <div className="col-xl-7"><FichaObra o={o} meta={meta} falhou={falhou} /></div>
        <div className="col-xl-5"><Exemplares o={o} meta={meta} setO={setO} falhou={falhou} gere={gere} /></div>
      </div>
      {editar && <JanelaObra o={o} meta={meta} fechar={() => setEditar(false)} feito={(g) => { setO(g); setEditar(false); setAviso({ texto: tx('Obra guardada.') }) }} falhou={falhou} />}
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

// os dados da obra, para ler (editar abre a janela)
function FichaObra({ o, meta, falhou }) {
  const linha = (r, v) => (v ? <><dt className="col-sm-4 text-muted fw-normal">{r}</dt><dd className="col-sm-8">{v}</dd></> : null)
  return (
    <Painel titulo={tx('Dados da obra')}>
      <div className="d-flex gap-3 align-items-start">
        <div style={{ width: 110, flex: '0 0 110px' }}><Capa o={o} /></div>
        <div className="flex-grow-1 min-w-0">
          <h4 className="mb-1" translate="no">{o.titulo}{o.subtitulo && <span className="text-muted fw-normal">: {o.subtitulo}</span>}</h4>
          <div className="mb-2 text-muted" translate="no">{o.autores.join('; ') || tx('Autor desconhecido')}</div>
          <dl className="row mb-0 small">
            {linha(tx('Tipo'), meta.tipos[o.tipo])}
            {linha(tx('Editora'), [o.editora, o.edicao && tx('{0} edição', { 0: o.edicao }), o.ano].filter(Boolean).join(' · '))}
            {linha('ISBN', o.isbn)}
            {linha(tx('Cota'), o.cota)}
            {linha(tx('Idioma'), meta.idiomas[o.idioma] ?? o.idioma)}
            {linha(tx('Como entrou'), meta.aquisicoes?.[o.aquisicao])}
            {linha(tx('Assuntos'), o.assuntos.join('; '))}
            {linha(tx('Versão digital'), o.ficheiro ? <button type="button" className="btn btn-link btn-sm p-0" onClick={() => obterFicheiro(`/biblioteca/obras/${o.id}/digital?ver=1`, o.ficheiro.nome, { abrir: true }).catch(falhou)}><i className="fa fa-file-pdf text-danger me-1" />{o.ficheiro.nome}</button> : tx('não tem (só na estante)'))}
          </dl>
          {o.resumo && <p className="mt-2 mb-0 small" style={{ whiteSpace: 'pre-line' }}>{o.resumo}</p>}
        </div>
      </div>
    </Painel>
  )
}

/*
  Registar ou editar uma obra, numa janela. Um livro físico regista-se com os exemplares (quantos, a estante e a
  prateleira, o número de tombo) sem pedir o PDF; a versão digital só aparece quando se marca «tem versão digital».
*/
export function JanelaObra({ o = null, meta, fechar, feito, falhou }) {
  const nova = !o
  const base = o ?? VAZIA
  const [f, setF] = useState(() => ({ ...base, autores: base.autores.join('\n'), assuntos: base.assuntos.join('; '), ano: base.ano ?? '', isbn: base.isbn ?? '' }))
  const [comDigital, setComDigital] = useState(Boolean(o?.ficheiro))
  const [pdf, setPdf] = useState(null)
  const [remover, setRemover] = useState(false)
  const [ex, setEx] = useState({ quantidade: 1, estanteId: '', prateleira: '', localizacao: '', codigo: '' })
  const [estantes, setEstantes] = useState([])
  const [aGuardar, setAGuardar] = useState(false)
  useEffect(() => { if (nova) api('/biblioteca/estantes').then(setEstantes).catch(() => {}) }, [nova])
  const prateleiras = Array.from({ length: estantes.find((e) => String(e.id) === String(ex.estanteId))?.prateleiras ?? 0 }, (_, i) => String(i + 1))
  const campo = (k) => ({ id: `o-${k}`, value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  async function guardar(e) {
    e.preventDefault()
    setAGuardar(true)
    try {
      const fd = new FormData()
      for (const k of ['capa', 'tipo', 'titulo', 'subtitulo', 'autores', 'ano', 'editora', 'edicao', 'isbn', 'cota', 'assuntos', 'idioma', 'resumo', 'acesso', 'aquisicao']) fd.append(k, f[k] ?? '')
      if (comDigital && pdf) fd.append('ficheiro', pdf)
      else if (!nova && o.ficheiro && (remover || !comDigital)) fd.append('removerDigital', 'true')
      let g = await api(nova ? '/biblioteca/obras' : `/biblioteca/obras/${o.id}`, { metodo: nova ? 'POST' : 'PUT', formulario: fd })
      const n = Number(ex.quantidade) || 0
      if (nova && n > 0) {
        g = await api(`/biblioteca/obras/${g.id}/exemplares`, { metodo: 'POST', corpo: { quantidade: n, localizacao: ex.localizacao, ...(ex.estanteId ? { estanteId: Number(ex.estanteId), prateleira: ex.prateleira } : {}), ...(ex.codigo && n === 1 ? { codigo: ex.codigo } : {}) } })
      }
      feito(g)
    } catch (falha) {
      falhou(falha)
    } finally {
      setAGuardar(false)
    }
  }
  return (
    <Janela larga titulo={nova ? <><i className="fa fa-book me-2" />{tx('Registar uma obra')}</> : tx('Editar «{0}»', { 0: o.titulo })} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="submit" form="form-obra" className="btn btn-theme" disabled={aGuardar}>{aGuardar ? tx('A guardar…') : nova ? tx('Registar') : tx('Guardar')}</button></>}>
      <form id="form-obra" onSubmit={guardar}>
        <div className="row g-2">
          <div className="col-md-6"><label className="form-label" htmlFor="o-isbn">ISBN <span className="text-muted small">{tx('(preenche o resto)')}</span></label>
            <div className="input-group">
              <input className="form-control" {...campo('isbn')} placeholder="978-…" />
              <button type="button" className="btn btn-white" disabled={!String(f.isbn ?? '').trim()} onClick={() => api(`/biblioteca/isbn/${encodeURIComponent(String(f.isbn).trim())}`).then((d) => setF((x) => ({ ...x, isbn: d.isbn, titulo: x.titulo || d.titulo, subtitulo: x.subtitulo || d.subtitulo, autores: x.autores || d.autores.join('\n'), editora: x.editora || d.editora, ano: x.ano || d.ano || '', assuntos: x.assuntos || d.assuntos.join('; ') }))).catch(falhou)} title={tx('Preencher o título, os autores, a editora e o ano a partir do ISBN')}><i className="fa fa-magic me-1" />{tx('Preencher')}</button>
            </div>
          </div>
          <div className="col-md-6"><label className="form-label" htmlFor="o-tipo">{tx('Tipo')}</label><select className="form-select" {...campo('tipo')}>{Object.entries(meta.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-md-8"><label className="form-label fw-bold" htmlFor="o-titulo">{tx('Título')}</label><input className="form-control" {...campo('titulo')} required /></div>
          <div className="col-md-4"><label className="form-label" htmlFor="o-subtitulo">{tx('Subtítulo')}</label><input className="form-control" {...campo('subtitulo')} /></div>
          <div className="col-md-6"><label className="form-label" htmlFor="o-autores">{tx('Autores')} <span className="text-muted small">{tx('(um por linha)')}</span></label><textarea className="form-control" rows={2} {...campo('autores')} /></div>
          <div className="col-md-6"><label className="form-label" htmlFor="o-assuntos">{tx('Assuntos')} <span className="text-muted small">{tx('(separados por ;)')}</span></label><textarea className="form-control" rows={2} {...campo('assuntos')} /></div>
          <div className="col-md-5"><label className="form-label" htmlFor="o-editora">{tx('Editora')}</label><input className="form-control" {...campo('editora')} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="o-ano">{tx('Ano')}</label><input className="form-control" inputMode="numeric" {...campo('ano')} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="o-edicao">{tx('Edição')}</label><input className="form-control" {...campo('edicao')} placeholder={tx('2.ª')} /></div>
          <div className="col-md-3"><label className="form-label" htmlFor="o-idioma">{tx('Idioma')}</label><select className="form-select" {...campo('idioma')}>{Object.entries(meta.idiomas).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-md-4"><label className="form-label" htmlFor="o-cota">{tx('Cota')} <span className="text-muted small">{tx('(CDU)')}</span></label><input className="form-control" {...campo('cota')} placeholder={tx('355.01 CLA')} /></div>
          <div className="col-md-4"><label className="form-label" htmlFor="o-aquisicao">{tx('Como entrou')}</label><select className="form-select" {...campo('aquisicao')}><option value="">—</option>{Object.entries(meta.aquisicoes ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="col-md-4"><label className="form-label" htmlFor="o-capa">{tx('Capa')} <span className="text-muted small">{tx('(opcional)')}</span></label><CampoFicheiro id="o-capa" tipo="imagem" valor={f.capa} onChange={(capa) => setF({ ...f, capa })} recomendado={TAMANHOS.livro} /></div>
          <div className="col-12"><label className="form-label" htmlFor="o-resumo">{tx('Resumo')} <span className="text-muted small">{tx('(opcional)')}</span></label><textarea className="form-control" rows={2} {...campo('resumo')} /></div>
        </div>
        {nova && (
          <fieldset className="border rounded p-2 mt-3">
            <legend className="fs-13px fw-bold float-none w-auto px-1 mb-0"><i className="fa fa-book me-1" />{tx('Exemplares na estante (livro físico)')}</legend>
            <div className="row g-2 align-items-end">
              <div className="col-md-2"><label className="form-label small" htmlFor="o-qtd">{tx('Quantos')}</label><input id="o-qtd" type="number" min={0} max={50} className="form-control" value={ex.quantidade} onChange={(e) => setEx({ ...ex, quantidade: e.target.value })} /></div>
              {estantes.length > 0 ? <>
                <div className="col-md-4"><label className="form-label small" htmlFor="o-est">{tx('Estante')}</label><select id="o-est" className="form-select" value={ex.estanteId} onChange={(e) => setEx({ ...ex, estanteId: e.target.value, prateleira: '' })}><option value="">—</option>{estantes.map((e) => <option key={e.id} value={e.id}>{e.codigo}{e.nome ? ` · ${e.nome}` : ''}</option>)}</select></div>
                <div className="col-md-2"><label className="form-label small" htmlFor="o-prat">{tx('Prateleira')}</label><select id="o-prat" className="form-select" value={ex.prateleira} onChange={(e) => setEx({ ...ex, prateleira: e.target.value })} disabled={!ex.estanteId}><option value="">—</option>{prateleiras.map((x) => <option key={x}>{x}</option>)}</select></div>
              </> : <div className="col-md-6"><label className="form-label small" htmlFor="o-loc">{tx('Localização')}</label><input id="o-loc" className="form-control" value={ex.localizacao} onChange={(e) => setEx({ ...ex, localizacao: e.target.value })} placeholder={tx('Sala 1, estante 3')} /></div>}
              <div className="col-md-4"><label className="form-label small" htmlFor="o-tombo">{tx('N.º de tombo')} <span className="text-muted">{tx('(um exemplar)')}</span></label><input id="o-tombo" className="form-control" value={ex.codigo} onChange={(e) => setEx({ ...ex, codigo: e.target.value })} placeholder={tx('automático')} disabled={Number(ex.quantidade) !== 1} /></div>
            </div>
            <div className="small text-muted mt-1">{tx('Cada exemplar recebe um código (com etiqueta QR). Ponha 0 se a obra for só digital.')}</div>
          </fieldset>
        )}
        <div className="form-check mt-3">
          <input id="o-comdig" type="checkbox" className="form-check-input" checked={comDigital} onChange={(e) => setComDigital(e.target.checked)} />
          <label className="form-check-label" htmlFor="o-comdig">{tx('Tem versão digital (PDF) para ler no portal')}</label>
        </div>
        {comDigital && (
          <fieldset className="border rounded p-2 mt-2">
            <legend className="fs-13px fw-bold float-none w-auto px-1 mb-0">{tx('Versão digital (PDF)')}</legend>
            {o?.ficheiro && !remover && (
              <div className="d-flex align-items-center gap-2 mb-2">
                <i className="fa fa-file-pdf text-danger" /><span>{o.ficheiro.nome}</span>
                <button type="button" className="btn btn-xs btn-white text-danger ms-auto" onClick={() => setRemover(true)}>{tx('Retirar')}</button>
              </div>
            )}
            {remover && <div className="small text-danger mb-2">{tx('A versão digital será retirada ao guardar.')} <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setRemover(false)}>{tx('Desfazer')}</button></div>}
            <div className="row g-2">
              <div className="col-md-7"><input type="file" accept="application/pdf" className="form-control" onChange={(e) => setPdf(e.target.files[0] || null)} aria-label={tx('Ficheiro PDF')} /></div>
              <div className="col-md-5"><select className="form-select" {...campo('acesso')} aria-label={tx('Quem pode ler')}>{Object.entries(meta.acessos).map(([k, v]) => <option key={k} value={k}>{tx('Lêem:')} {v}</option>)}</select></div>
            </div>
          </fieldset>
        )}
      </form>
    </Janela>
  )
}

function Exemplares({ o, meta, setO, falhou, gere }) {
  const [novos, setNovos] = useState(false)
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
      setNovos(false)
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
    <Painel titulo={tx('Exemplares ({0})', { 0: o.exemplares.length })} corpo={false} acoes={<>
      {gere && <button type="button" className="btn btn-xs btn-theme me-1" onClick={() => setNovos(true)}><i className="fa fa-plus me-1" />{tx('Acrescentar exemplares')}</button>}
      {o.exemplares.length > 0 && <button type="button" className="btn btn-xs btn-white" onClick={() => imprimirEtiquetas(o.exemplares.map((x) => ({ codigo: x.codigo, cota: o.cota, titulo: o.titulo })), { titulo: `etiquetas-${o.id}` }).catch(falhou)}><i className="fa fa-qrcode me-1" />{tx('Etiquetas')}</button>}
    </>}>
      <fieldset disabled={!gere}>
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
      </fieldset>
      {novos && (
      <Janela titulo={<><i className="fa fa-plus me-2" />{tx('Acrescentar exemplares de «{0}»', { 0: o.titulo })}</>} onFechar={() => setNovos(false)}
        rodape={<><button type="button" className="btn btn-white" onClick={() => setNovos(false)}>{tx('Cancelar')}</button><button type="submit" form="form-exemplares" className="btn btn-theme" disabled={aCriar}>{aCriar ? tx('A registar…') : tx('Registar exemplar(es)')}</button></>}>
      <form id="form-exemplares" onSubmit={adicionar}>
        <div className="row g-2 align-items-end">
          <div className="col-3"><label className="form-label small" htmlFor="x-qtd">{tx('Quantos')}</label><input id="x-qtd" type="number" min={1} max={50} className="form-control form-control-sm" value={n.quantidade} onChange={(e) => setN({ ...n, quantidade: e.target.value, codigo: '' })} /></div>
          {estantes.length > 0 ? <>
            <div className="col-3"><label className="form-label small" htmlFor="x-est">{tx('Estante')}</label><select id="x-est" className="form-select form-select-sm" value={n.estanteId} onChange={(e) => setN({ ...n, estanteId: e.target.value, prateleira: '' })}><option value="">—</option>{estantes.map((e) => <option key={e.id} value={e.id}>{e.codigo}{e.nome ? ` · ${e.nome}` : ''}</option>)}</select></div>
            <div className="col-2"><label className="form-label small" htmlFor="x-prat">{tx('Prateleira')}</label><select id="x-prat" className="form-select form-select-sm" value={n.prateleira} onChange={(e) => setN({ ...n, prateleira: e.target.value })} disabled={!n.estanteId}><option value="">—</option>{prateleiras(n.estanteId).map((p) => <option key={p}>{p}</option>)}</select></div>
          </> : <div className="col-5"><label className="form-label small" htmlFor="x-loc">{tx('Localização')}</label><input id="x-loc" className="form-control form-control-sm" value={n.localizacao} onChange={(e) => setN({ ...n, localizacao: e.target.value })} placeholder={tx('Sala 1, estante 3')} /></div>}
          <div className="col-4"><label className="form-label small" htmlFor="x-cod">{tx('Código')}</label><input id="x-cod" className="form-control form-control-sm" value={n.codigo} onChange={(e) => setN({ ...n, codigo: e.target.value, quantidade: 1 })} placeholder={tx('automático')} /></div>
        </div>
      </form>
      </Janela>
      )}
    </Painel>
  )
}

export default Obra
