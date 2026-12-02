import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import Documento from '../academico/documentos/Documento'
import { dataPt } from '../academico/documentos/csv'
import { imprimirEtiquetas, lerTabela } from './comum'
import { useAssinantesBiblioteca } from './assinantes'
import { t as tx } from '../../../i18n/linguas'

/*
  Ofertas de acervo à Escola: regista-se quem oferece (instituição ou particular), a data e o ofício; depois
  cataloga-se automaticamente — lêem-se os ISBN com o leitor de códigos de barras (um por linha; o mesmo lido duas
  vezes são dois exemplares), escrevem-se linhas «Título; Autor; Ano; Editora» (os livros sem ISBN, só de estante)
  ou abre-se a lista em Excel. Primeiro vê-se o que vai acontecer (obras novas, exemplares a juntar às que já
  existem, erros), depois grava-se. No fim, o termo de aceitação para o Comandante aprovar.
*/
const hoje = () => new Date().toISOString().slice(0, 10)
const VAZIA = { doador: '', tipoDoador: 'instituicao', contacto: '', data: hoje(), documento: '', observacoes: '' }

export function OfertasBiblioteca() {
  const gere = useSessao().pode('biblioteca.gerir')
  const ir = useNavigate()
  const [l, setL] = useState(null)
  const [erro, setErro] = useState('')
  const [nova, setNova] = useState(false)
  const [aviso, setAviso] = useState(null)
  useEffect(() => { api('/biblioteca/doacoes').then(setL).catch((e) => setErro(e.message)) }, [])
  if (erro) return <Erro texto={erro} />
  if (!l) return <Carregando />
  return (
    <>
      <CabecalhoPagina titulo={tx('Ofertas de acervo')} subtitulo={tx('livros oferecidos à Escola: registar e catalogar automaticamente')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Ofertas de acervo') }]}>
        {gere && <button type="button" className="btn btn-theme" onClick={() => setNova(true)}><i className="fa fa-plus me-1" />{tx('Registar oferta')}</button>}
      </CabecalhoPagina>
      <Painel titulo={tx('Ofertas recebidas ({0})', { 0: l.length })} corpo={false}>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead><tr><th>{tx('Data')}</th><th>{tx('Quem ofereceu')}</th><th>{tx('Documento')}</th><th className="text-center">{tx('Obras')}</th><th className="text-center">{tx('Exemplares')}</th><th /></tr></thead>
            <tbody>
              {l.length === 0 && <tr><td colSpan={6} className="text-center text-muted py-4">{tx('Ainda não há ofertas registadas.')}</td></tr>}
              {l.map((d) => (
                <tr key={d.id}>
                  <td className="text-nowrap">{dataPt(d.data)}</td>
                  <td><Link to={`/biblioteca/ofertas/${d.id}`} className="fw-bold text-body">{d.doador}</Link><div className="small text-muted">{d.tipoDoador === 'particular' ? tx('Particular') : tx('Instituição')}{d.contacto && ` · ${d.contacto}`}</div></td>
                  <td className="small">{d.documento || '—'}</td>
                  <td className="text-center"><Link to={`/biblioteca?doacaoId=${d.id}`}>{d.obras}</Link></td>
                  <td className="text-center">{d.exemplares}</td>
                  <td className="text-end text-nowrap">
                    <Link to={`/biblioteca/ofertas/${d.id}`} className="btn btn-sm btn-white me-1"><i className="fa fa-magic me-1" />{tx('Catalogar')}</Link>
                    <Link to={`/biblioteca/ofertas/${d.id}/termo`} className="btn btn-sm btn-white"><i className="fa fa-file-signature me-1" />{tx('Termo')}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Painel>
      {nova && <FormOferta d={VAZIA} fechar={() => setNova(false)} feito={(g) => ir(`/biblioteca/ofertas/${g.id}`)} falhou={(e) => setAviso({ tipo: 'erro', texto: e.message })} />}
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

function FormOferta({ d, fechar, feito, falhou }) {
  const [f, setF] = useState({ ...VAZIA, ...d })
  const [aGuardar, setAGuardar] = useState(false)
  const campo = (k) => ({ id: `of-${k}`, value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  async function guardar() {
    setAGuardar(true)
    try {
      const corpo = { doador: f.doador, tipoDoador: f.tipoDoador, contacto: f.contacto, data: f.data, documento: f.documento, observacoes: f.observacoes }
      feito(await api(d.id ? `/biblioteca/doacoes/${d.id}` : '/biblioteca/doacoes', { metodo: d.id ? 'PUT' : 'POST', corpo }))
    } catch (e) { falhou(e) } finally { setAGuardar(false) }
  }
  return (
    <Janela titulo={d.id ? tx('Dados da oferta') : tx('Registar oferta de acervo')} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={aGuardar || f.doador.trim().length < 3} onClick={guardar}>{tx('Guardar')}</button></>}>
      <div className="row g-2">
        <div className="col-12"><label className="form-label fw-bold" htmlFor="of-doador">{tx('Quem oferece')}</label><input className="form-control" {...campo('doador')} placeholder={tx('Embaixada, instituição, editora ou o nome da pessoa')} /></div>
        <div className="col-md-6"><label className="form-label" htmlFor="of-tipoDoador">{tx('É')}</label><select className="form-select" {...campo('tipoDoador')}><option value="instituicao">{tx('Instituição')}</option><option value="particular">{tx('Particular')}</option></select></div>
        <div className="col-md-6"><label className="form-label" htmlFor="of-data">{tx('Data da entrega')}</label><input type="date" className="form-control" {...campo('data')} /></div>
        <div className="col-md-6"><label className="form-label" htmlFor="of-documento">{tx('Ofício / guia')}</label><input className="form-control" {...campo('documento')} placeholder={tx('Ofício n.º …')} /></div>
        <div className="col-md-6"><label className="form-label" htmlFor="of-contacto">{tx('Contacto')}</label><input className="form-control" {...campo('contacto')} /></div>
        <div className="col-12"><label className="form-label" htmlFor="of-observacoes">{tx('Observações')}</label><textarea className="form-control" rows={2} {...campo('observacoes')} /></div>
      </div>
    </Janela>
  )
}

// uma linha escrita: só o ISBN (leitor de códigos de barras) ou «Título; Autor(es); Ano; Editora; Quantidade»
const pareceIsbn = (t) => /^[\d\s-]{9,17}[\dXx]$/.test(t)
function lerLinhas(texto) {
  return texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    if (pareceIsbn(l)) return { isbn: l.replace(/[\s-]/g, '') }
    const [titulo, autores, ano, editora, quantidade] = l.split(/\t|;/).map((x) => x.trim())
    return { titulo, autores: autores ?? '', ano: /^\d{4}$/.test(ano ?? '') ? ano : '', editora: editora ?? '', quantidade: Number(quantidade) || 1 }
  })
}
const COLUNAS = { titulo: /^titulo|^title/, autores: /autor/, ano: /^ano|data de publica/, editora: /editora|editor$/, isbn: /isbn/, quantidade: /exemplares|quantidade|qtd/, assuntos: /assunto|tema/ }
const ACOES = { nova: ['bg-success', tx('obra nova')], exemplares: ['bg-info', tx('mais exemplares')], erro: ['bg-danger', tx('erro')] }

export function OfertaBiblioteca() {
  const { id } = useParams()
  const gere = useSessao().pode('biblioteca.gerir')
  const [d, setD] = useState(null)
  const [estantes, setEstantes] = useState([])
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [editar, setEditar] = useState(false)
  const [texto, setTexto] = useState('')
  const [lugar, setLugar] = useState({ estanteId: '', prateleira: '' })
  const [sim, setSim] = useState(null)
  const [aEnviar, setAEnviar] = useState(false)
  const carregar = useCallback(() => api(`/biblioteca/doacoes/${id}`).then(setD).catch((e) => setErro(e.message)), [id])
  useEffect(() => { carregar(); api('/biblioteca/estantes').then(setEstantes).catch(() => {}) }, [carregar])
  const falhou = (e) => setAviso({ tipo: 'erro', texto: e.message })
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  const estante = estantes.find((e) => String(e.id) === String(lugar.estanteId))
  const pedir = (entradas, simular) => api(`/biblioteca/doacoes/${id}/catalogar`, { metodo: 'POST', corpo: { entradas, simular, estanteId: lugar.estanteId ? Number(lugar.estanteId) : null, prateleira: lugar.prateleira } })
  async function simular(entradas) {
    if (!entradas.length) return
    setAEnviar(true)
    try { setSim({ entradas, r: await pedir(entradas, true) }) } catch (e) { falhou(e) } finally { setAEnviar(false) }
  }
  async function gravar() {
    setAEnviar(true)
    try {
      const r = await pedir(sim.entradas, false)
      setAviso({ texto: tx('Catalogado: {0} obra(s) nova(s), {1} com mais exemplares, {2} exemplar(es) no total.', { 0: r.novas, 1: r.acrescentadas, 2: r.exemplares }) + (r.porCompletar ? ' ' + tx('{0} obra(s) sem dados do ISBN ficaram «por completar».', { 0: r.porCompletar }) : '') })
      setSim(null)
      setTexto('')
      carregar()
    } catch (e) { falhou(e) } finally { setAEnviar(false) }
  }
  async function excel(ficheiro) {
    if (!ficheiro) return
    try {
      const t = await lerTabela(ficheiro, COLUNAS)
      if (!t.colunas.includes('titulo') && !t.colunas.includes('isbn')) throw new Error(tx('A folha tem de ter a coluna «Título» ou «ISBN».'))
      await simular(t.linhas)
    } catch (e) { falhou(e) }
  }
  const exemplares = d.obras.flatMap((o) => o.exemplares.map((x) => ({ codigo: x.codigo, cota: o.cota, titulo: o.titulo })))
  return (
    <>
      <CabecalhoPagina titulo={d.doador} subtitulo={tx('oferta de {0}', { 0: dataPt(d.data) })} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Ofertas de acervo'), para: '/biblioteca/ofertas' }, { rotulo: d.doador }]}>
        <div className="d-flex gap-2">
          {gere && <button type="button" className="btn btn-white" onClick={() => setEditar(true)}><i className="fa fa-pen me-1" />{tx('Dados')}</button>}
          {exemplares.length > 0 && <button type="button" className="btn btn-white" onClick={() => imprimirEtiquetas(exemplares, { titulo: `etiquetas-oferta-${d.id}` }).catch(falhou)}><i className="fa fa-qrcode me-1" />{tx('Etiquetas')}</button>}
          <Link to={`/biblioteca/ofertas/${d.id}/termo`} className="btn btn-theme"><i className="fa fa-file-signature me-1" />{tx('Termo de aceitação')}</Link>
        </div>
      </CabecalhoPagina>
      <div className="row">
        {gere && (
          <div className="col-xl-6">
            <Painel titulo={<><i className="fa fa-magic me-2" />{tx('Catalogar automaticamente')}</>}>
              <p className="small text-muted">{tx('Leia os códigos de barras (ISBN) com o leitor, um por linha — os dados vêm do catálogo internacional; o mesmo ISBN duas vezes são dois exemplares. Os livros sem ISBN (só de estante): uma linha «Título; Autor; Ano; Editora; Quantidade». Ou abra a lista em Excel (colunas Título, Autor, Ano, Editora, ISBN, Exemplares). As obras que já existem recebem só os exemplares novos.')}</p>
              <textarea className="form-control font-monospace mb-2" rows={8} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={'9789724046781\n9789724046781\nA Arte da Guerra; Sun Tzu; 2010; Sílabo; 3'} aria-label={tx('ISBN ou linhas dos livros')} />
              <div className="row g-2 mb-2">
                <div className="col-md-7"><label className="form-label small mb-0" htmlFor="of-estante">{tx('Arrumar na estante (opcional)')}</label><select id="of-estante" className="form-select form-select-sm" value={lugar.estanteId} onChange={(e) => setLugar({ estanteId: e.target.value, prateleira: '' })}><option value="">{tx('— ainda sem lugar —')}</option>{estantes.map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nome}</option>)}</select></div>
                <div className="col-md-5"><label className="form-label small mb-0" htmlFor="of-prat">{tx('Prateleira')}</label><select id="of-prat" className="form-select form-select-sm" value={lugar.prateleira} disabled={!estante} onChange={(e) => setLugar({ ...lugar, prateleira: e.target.value })}><option value="">—</option>{Array.from({ length: Number(estante?.prateleiras) || 0 }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}</select></div>
              </div>
              <div className="d-flex flex-wrap gap-2">
                <button type="button" className="btn btn-theme" disabled={!texto.trim() || aEnviar} onClick={() => simular(lerLinhas(texto))}>{aEnviar ? <i className="fa fa-spinner fa-spin me-1" /> : <i className="fa fa-search me-1" />}{tx('Ver o que vai entrar')}</button>
                <label className="btn btn-white mb-0"><i className="fa fa-file-excel me-1 text-success" />{tx('Lista em Excel')}<input type="file" accept=".xlsx,.csv" hidden onChange={(e) => { excel(e.target.files?.[0]); e.target.value = '' }} /></label>
              </div>
            </Painel>
          </div>
        )}
        <div className={gere ? 'col-xl-6' : 'col-12'}>
          <Painel titulo={tx('Obras desta oferta ({0})', { 0: d.obras.length })} corpo={false} acoes={d.obras.length > 0 && <Link to={`/biblioteca?doacaoId=${d.id}`} className="btn btn-xs btn-white">{tx('Abrir no catálogo')}</Link>}>
            <div className="table-responsive" style={{ maxHeight: 480 }}>
              <table className="table table-sm table-hover mb-0">
                <thead><tr><th>{tx('Obra')}</th><th className="text-center">{tx('Exemplares')}</th></tr></thead>
                <tbody>
                  {d.obras.length === 0 && <tr><td colSpan={2} className="text-center text-muted py-4">{tx('Ainda não se catalogou nada desta oferta.')}</td></tr>}
                  {d.obras.map((o) => (
                    <tr key={o.id}><td><Link to={`/biblioteca/obras/${o.id}`} className="text-body fw-bold">{o.titulo}</Link><div className="small text-muted">{[o.autores.join('; '), o.ano].filter(Boolean).join(' · ')}</div></td><td className="text-center">{o.exemplares.length}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Painel>
        </div>
      </div>
      {sim && (
        <Janela larga titulo={tx('O que vai entrar no catálogo')} onFechar={() => setSim(null)}
          rodape={<><button type="button" className="btn btn-white" onClick={() => setSim(null)}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={aEnviar || !sim.r.exemplares} onClick={gravar}>{aEnviar ? tx('A catalogar…') : tx('Catalogar {0} exemplar(es)', { 0: sim.r.exemplares })}</button></>}>
          <p>{tx('{0} obra(s) nova(s) · {1} obra(s) que já existem recebem exemplares · {2} exemplar(es) · {3} erro(s)', { 0: sim.r.novas, 1: sim.r.acrescentadas, 2: sim.r.exemplares, 3: sim.r.erros })}</p>
          <div className="table-responsive" style={{ maxHeight: 420 }}>
            <table className="table table-sm mb-0">
              <thead><tr><th>ISBN</th><th>{tx('Título')}</th><th>{tx('Autores')}</th><th className="text-center">{tx('Qt.')}</th><th /></tr></thead>
              <tbody>
                {sim.r.linhas.map((x, i) => (
                  <tr key={i}>
                    <td className="small text-nowrap">{x.isbn || '—'}</td>
                    <td>{x.titulo || '—'}{x.porCompletar && <div className="small text-warning">{tx('sem dados do ISBN: entra para completar à mão')}</div>}{x.erro && <div className="small text-danger">{x.erro}</div>}</td>
                    <td className="small">{(x.autores ?? []).join?.('; ') ?? x.autores}</td>
                    <td className="text-center">{x.quantidade}</td>
                    <td><span className={`badge ${ACOES[x.acao][0]}`}>{ACOES[x.acao][1]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Janela>
      )}
      {editar && <FormOferta d={d} fechar={() => setEditar(false)} feito={(g) => { setEditar(false); setD(g) }} falhou={falhou} />}
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const porExtenso = (iso) => { const [a, m, dd] = iso.split('-').map(Number); return `${dd} de ${MESES[m - 1]} de ${a}` }

// o termo de aceitação da oferta, para o Comandante aprovar e o Chefe da Biblioteca assinar
export function TermoOferta() {
  const { id } = useParams()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const quem = useAssinantesBiblioteca()
  useEffect(() => { api(`/biblioteca/doacoes/${id}`).then(setD).catch((e) => setErro(e.message)) }, [id])
  if (erro) return <Erro texto={erro} />
  if (!d || !quem) return <Carregando />
  const total = d.obras.reduce((s, o) => s + o.exemplares.length, 0)
  return (
    <Documento titulo="Termo de Aceitação de Oferta" subtitulo={`Acervo oferecido à Biblioteca da Escola Superior de Guerra`} voltar={`/biblioteca/ofertas/${d.id}`} orgao="Biblioteca da Escola Superior de Guerra"
      aprovado={quem.comandante} assinaturas={[{ cargo: 'Entregou', nome: d.tipoDoador === 'particular' ? d.doador : '', posto: d.tipoDoador === 'particular' ? '' : d.doador }, quem.chefe]}>
      <p style={{ textAlign: 'justify' }}>
        Aos {porExtenso(d.data)}, a Biblioteca da Escola Superior de Guerra recebeu {d.tipoDoador === 'particular' ? 'de' : 'da instituição'} <b>{d.doador}</b>{d.documento ? `, conforme ${d.documento},` : ''} a oferta de <b>{d.obras.length}</b> obra(s), num total de <b>{total}</b> exemplar(es), constantes da relação abaixo, que passam a fazer parte do acervo da Escola e ficam registados no catálogo da Biblioteca com os números de tombo indicados.
      </p>
      <table>
        <thead><tr><th>N.º</th><th>Título</th><th>Autor(es)</th><th>Ano</th><th>ISBN</th><th>Ex.</th><th>N.º de tombo</th></tr></thead>
        <tbody>
          {d.obras.map((o, i) => (
            <tr key={o.id}><td>{i + 1}</td><td>{o.subtitulo ? `${o.titulo}: ${o.subtitulo}` : o.titulo}</td><td>{o.autores.join('; ')}</td><td>{o.ano ?? ''}</td><td>{o.isbn ?? ''}</td><td style={{ textAlign: 'center' }}>{o.exemplares.length}</td><td>{o.exemplares.map((x) => x.codigo).join(', ')}</td></tr>
          ))}
          {d.obras.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center' }}>Ainda sem obras catalogadas.</td></tr>}
        </tbody>
      </table>
      {d.observacoes && <p className="mt-2"><b>Observações:</b> {d.observacoes}</p>}
    </Documento>
  )
}
