import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FaCheck, FaPaperPlane, FaPlus, FaSearch, FaUpload } from 'react-icons/fa'
import CabecalhoEditorial from '../../components/CabecalhoEditorial/CabecalhoEditorial'
import { pedirRevista } from '../../conteudo/revista'
import { linguaAtual, localAtual, t } from '../../i18n/linguas'
import ed from '../../styles/editorial.module.css'
import styles from './RevistaEnviar.module.css'
import b from '../Biblioteca/Biblioteca.module.css'
import formulario from '../Contactos/Contactos.module.css'
import { INSTITUICOES } from '../../data/instituicoes'

/*
  No site da Escola, as instituições militares e civis enviam os textos à Revista (o texto vai para o Sistema da
  Revista, onde é avaliado às cegas e decidido pela direcção) e acompanham o envio com o código e o e-mail; quando
  a direcção pede correcções, vêem os comentários e enviam aqui a versão corrigida.
*/
// o editor do resumo (como no Word) só se carrega nesta página
const EditorResumo = lazy(() => import('./EditorResumo'))
const LINGUAS = { pt: 'Português', ru: 'Русский', en: 'English', es: 'Español', fr: 'Français' }
const VAZIO_AUTOR = { nome: '', instituicao: '', email: '', orcid: '' }

function useInfo() {
  const [info, setInfo] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { pedirRevista('/info').then(setInfo).catch(() => setErro(t('A página de envio está indisponível de momento. Tente mais tarde.'))) }, [])
  return [info, erro]
}

function Moldura({ titulo, entrada, migalha, children }) {
  return (
    <main className={ed.pagina}>
      <CabecalhoEditorial migalhas={[{ label: t('Revista'), to: '/Revista' }, { label: migalha }]} sobretitulo={t('Revista da Escola Superior de Guerra')} titulo={titulo} entrada={entrada} />
      <div className={`contentor ${styles.corpo}`}>
        <nav className={styles.separadores} aria-label={t('Revista')}>
          <Link to="/Revista/enviar">{t('Enviar um texto')}</Link>
          <Link to="/Revista/acompanhar">{t('Acompanhar um envio')}</Link>
          <Link to="/Revista">{t('Ler a revista')}</Link>
        </nav>
        {children}
      </div>
    </main>
  )
}

// uma escolha onde também se escreve (a instituição): a lista filtra ao escrever; o que se escreve também vale
const sem = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
function EscolhaInstituicao({ id, valor, aoMudar, obrigatorio = false }) {
  const [aberto, setAberto] = useState(false)
  const termos = sem(valor).split(/\s+/).filter(Boolean)
  const grupos = INSTITUICOES.map((g) => ({ ...g, nomes: g.nomes.filter((n) => termos.every((x) => sem(n).includes(x))) })).filter((g) => g.nomes.length)
  return (
    <div className={styles.escolha} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAberto(false) }}>
      <input id={id} required={obrigatorio} autoComplete="off" value={valor} placeholder={t('Escolha da lista ou escreva o nome')} onFocus={() => setAberto(true)} onChange={(e) => { aoMudar(e.target.value); setAberto(true) }} onKeyDown={(e) => { if (e.key === 'Escape') setAberto(false) }} />
      {aberto && grupos.length > 0 && (
        <div className={styles.lista} role="listbox">
          {grupos.map((g) => (
            <div key={g.grupo}>
              <div className={styles.listaGrupo}>{t(g.grupo)}</div>
              {g.nomes.map((n) => <button key={n} type="button" role="option" aria-selected={n === valor} className={styles.listaItem} onMouseDown={(e) => e.preventDefault()} onClick={() => { aoMudar(n); setAberto(false) }}>{n}</button>)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const PASSOS = [t('O texto'), t('Os autores'), t('O resumo'), t('Ficheiro e contacto'), t('Confirmar')]

export function RevistaEnviar() {
  const [info, erroInfo] = useInfo()
  const [passo, setPasso] = useState(0)
  const [f, setF] = useState({ titulo: '', tipo: 'artigo', seccaoId: '', lingua: 'pt', resumo: '', palavras: '', instituicao: '', contactoNome: '', contactoEmail: '', site: '' })
  const [autores, setAutores] = useState([])
  const [novo, setNovo] = useState(VAZIO_AUTOR)
  const [carResumo, setCarResumo] = useState(0)
  const [ficheiro, setFicheiro] = useState(null)
  const [aceito, setAceito] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState(null)
  const [aEnviar, setAEnviar] = useState(false)
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  const campoNovo = (k) => ({ value: novo[k], onChange: (e) => setNovo({ ...novo, [k]: e.target.value }) })
  const emailOk = (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
  const orcidOk = (v) => !v || /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(v)
  const podeJuntar = novo.nome.trim().length >= 5 && emailOk(novo.email) && orcidOk(novo.orcid)
  const juntarAutor = () => {
    if (!podeJuntar) return
    if (autores.some((a) => sem(a.nome) === sem(novo.nome))) { setErro(t('Esse autor já está na lista.')); return }
    setErro('')
    setAutores([...autores, { ...novo, nome: novo.nome.trim(), instituicao: (novo.instituicao || f.instituicao).trim() }])
    setNovo({ ...VAZIO_AUTOR, instituicao: novo.instituicao })
  }
  const mover = (i, d) => setAutores((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n })
  // o que cada passo precisa para continuar
  const pode = [
    f.instituicao.trim().length >= 3 && f.titulo.trim().length >= 5,
    autores.length > 0,
    f.tipo !== 'artigo' || carResumo >= 50,
    Boolean(ficheiro) && emailOk(f.contactoEmail) && f.contactoEmail.includes('@'),
    aceito,
  ]
  async function enviar() {
    setErro(''); setAEnviar(true)
    const fd = new FormData()
    for (const [k, v] of Object.entries(f)) if (v !== '' || k === 'site') fd.append(k, v)
    if (!f.contactoNome) fd.set('contactoNome', autores[0].nome)
    fd.append('autores', JSON.stringify(autores))
    if (ficheiro) fd.append('ficheiro', ficheiro)
    try { setFeito(await pedirRevista('/enviar', { method: 'POST', body: fd })); window.scrollTo({ top: 0, behavior: 'smooth' }) } catch (e) { setErro(e.message) } finally { setAEnviar(false) }
  }
  if (feito) {
    return (
      <Moldura titulo={t('Texto recebido')} migalha={t('Enviar um texto')}>
        <div className={b.cartao} style={{ textAlign: 'center', maxWidth: 640, margin: '0 auto' }} role="status">
          <span className={styles.sucessoIcone} style={{ margin: '0 auto 10px' }}><FaCheck /></span>
          <h3>{t('Recebemos o seu texto')}</h3>
          <p className={b.ajuda}>{t('O código do envio é:')}</p>
          <div className={b.codigo}>{feito.codigo}</div>
          <p className={b.ajuda}>{t('Guarde-o: com ele e o seu e-mail acompanha o estado do texto. Enviámos-lhe também um e-mail de confirmação.')}</p>
          <Link to={`/Revista/acompanhar?codigo=${encodeURIComponent(feito.codigo)}`} className={ed.botao}><FaSearch aria-hidden="true" /> {t('Acompanhar o envio')}</Link>
        </div>
      </Moldura>
    )
  }
  const seccoes = (info?.seccoes ?? []).filter((x) => !x.tipos.length || x.tipos.includes(f.tipo))
  return (
    <Moldura titulo={t('Enviar um texto à Revista')} migalha={t('Enviar um texto')} entrada={t('Artigos, entrevistas, recensões e outras peças de instituições militares e civis, em português, russo, inglês, espanhol ou francês. Cada artigo é avaliado às cegas e decidido pela direcção da revista.')}>
      {erroInfo && <p className={formulario.erro}>{erroInfo}</p>}
      <div className={b.passos} role="list">
        {PASSOS.map((p, i) => (
          <button key={p} type="button" role="listitem" className={`${b.passo} ${i < passo ? b.feito : ''} ${i === passo ? b.atual : ''}`} style={{ width: `${100 / PASSOS.length}%` }} onClick={() => (i <= passo || pode.slice(0, i).every(Boolean) ? setPasso(i) : null)} aria-current={i === passo ? 'step' : undefined}>
            <i>{i < passo ? <FaCheck /> : i + 1}</i>{p}
          </button>
        ))}
      </div>
      <div className={b.cartao}>
        {passo === 0 && (
          <>
            <h3>{t('O texto e a instituição')}</h3>
            <p className={b.ajuda}>{t('A instituição que envia (escolha da lista ou escreva o nome), o título e o tipo de texto.')}</p>
            <div className={formulario.campos}>
              <div className={`${formulario.campo} ${styles.inteiro}`}><label htmlFor="re-inst"><span>{t('Instituição que envia')}</span></label><EscolhaInstituicao id="re-inst" valor={f.instituicao} aoMudar={(v) => setF({ ...f, instituicao: v })} obrigatorio /></div>
              <label className={`${formulario.campo} ${styles.inteiro}`}><span>{t('Título')}</span><input minLength={5} maxLength={300} {...campo('titulo')} /></label>
              <label className={formulario.campo}><span>{t('Tipo de texto')}</span><select {...campo('tipo')}>{Object.entries(info?.tipos ?? { artigo: 'Artigo científico' }).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
              <label className={formulario.campo}><span>{t('Secção')}</span><select {...campo('seccaoId')}><option value="">{t('— a revista escolhe —')}</option>{seccoes.map((x) => <option key={x.id} value={x.id}>{x.nome.pt}</option>)}</select></label>
              <label className={formulario.campo}><span>{t('Língua do texto')}</span><select {...campo('lingua')}>{(info?.linguas ?? ['pt']).map((l) => <option key={l} value={l}>{LINGUAS[l] ?? l}</option>)}</select></label>
              <label className={formulario.campo}><span>{t('Palavras-chave')} <em>({t('separadas por ponto e vírgula')})</em></span><input maxLength={300} {...campo('palavras')} /></label>
            </div>
          </>
        )}
        {passo === 1 && (
          <>
            <h3>{t('Os autores')}</h3>
            <p className={b.ajuda}>{t('Acrescente os autores um a um, pela ordem em que aparecem no texto. O primeiro é o autor principal.')}</p>
            {autores.map((a, i) => (
              <div key={a.nome} className={b.escolhido}>
                <span className={styles.autorNumero}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}><b>{a.nome}</b>{i === 0 && <em className={styles.autorPrincipal}> · {t('autor principal')}</em>}<br /><small>{[a.instituicao, a.email, a.orcid && `ORCID ${a.orcid}`].filter(Boolean).join(' · ')}</small></div>
                <span className={styles.autorAccoes}>
                  <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={t('Subir')}>↑</button>
                  <button type="button" disabled={i === autores.length - 1} onClick={() => mover(i, 1)} aria-label={t('Descer')}>↓</button>
                </span>
                <button type="button" onClick={() => setAutores(autores.filter((_, k) => k !== i))} aria-label={t('Tirar {n}', { n: a.nome })}>×</button>
              </div>
            ))}
            <div className={formulario.campos} style={{ marginTop: 14 }}>
              <label className={formulario.campo}><span>{t('Nome completo')} <em>({t('com o posto, se for militar')})</em></span><input {...campoNovo('nome')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); juntarAutor() } }} /></label>
              <div className={formulario.campo}><label htmlFor="re-ainst"><span>{t('Instituição')} <em>({t('se for outra')})</em></span></label><EscolhaInstituicao id="re-ainst" valor={novo.instituicao} aoMudar={(v) => setNovo({ ...novo, instituicao: v })} /></div>
              <label className={formulario.campo}><span>{t('E-mail')}</span><input type="email" {...campoNovo('email')} aria-invalid={!emailOk(novo.email)} /></label>
              <label className={formulario.campo}><span>ORCID <em>({t('opcional')})</em></span><input {...campoNovo('orcid')} placeholder="0000-0000-0000-0000" aria-invalid={!orcidOk(novo.orcid)} /></label>
            </div>
            <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} style={{ marginTop: 12 }} disabled={!podeJuntar} onClick={juntarAutor}><FaPlus aria-hidden="true" /> {t('Acrescentar à lista')}</button>
            {erro && <p className={formulario.erro} role="alert">{erro}</p>}
          </>
        )}
        {passo === 2 && (
          <>
            <h3>{t('O resumo')}</h3>
            <p className={b.ajuda}>{f.tipo === 'artigo' ? t('Nos artigos científicos, pelo menos 50 caracteres. Pode colar do Word: a formatação fica.') : t('Uma apresentação curta do texto. Pode colar do Word: a formatação fica.')}</p>
            <Suspense fallback={<p className={b.ajuda}>{t('A abrir o editor…')}</p>}><EditorResumo id="re-resumo" valor={f.resumo} aoMudar={(html, n) => { setF((x) => ({ ...x, resumo: html })); setCarResumo(n) }} placeholder={t('Escreva ou cole aqui o resumo.')} /></Suspense>
          </>
        )}
        {passo === 3 && (
          <>
            <h3>{t('O ficheiro e o contacto')}</h3>
            <p className={b.ajuda}>{t('O texto completo em Word ou PDF, e o e-mail para onde vão os avisos (o código, as decisões, os pedidos de correcção).')}</p>
            <div className={formulario.campos}>
              <label className={`${formulario.campo} ${styles.inteiro}`}><span>{t('O texto (Word ou PDF)')}</span><input type="file" accept=".doc,.docx,.pdf" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} /></label>
              <label className={formulario.campo}><span>{t('Pessoa de contacto')} <em>({t('se não for o autor principal')})</em></span><input maxLength={150} {...campo('contactoNome')} /></label>
              <label className={formulario.campo}><span>{t('E-mail para os avisos')}</span><input type="email" {...campo('contactoEmail')} /></label>
            </div>
            {ficheiro && <p className={b.ajuda} style={{ marginTop: 10 }}>{t('Ficheiro escolhido')}: <b>{ficheiro.name}</b></p>}
            <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className={formulario.escondido} {...campo('site')} />
          </>
        )}
        {passo === 4 && (
          <>
            <h3>{t('Confirmar o envio')}</h3>
            <dl className={b.resumoVisita}>
              <dt>{t('Instituição')}</dt><dd>{f.instituicao}</dd>
              <dt>{t('Título')}</dt><dd>{f.titulo}</dd>
              <dt>{t('Tipo')}</dt><dd>{t(info?.tipos?.[f.tipo] ?? f.tipo)} · {LINGUAS[f.lingua]}</dd>
              <dt>{t('Autores')}</dt><dd>{autores.map((a) => a.nome).join('; ')}</dd>
              <dt>{t('Resumo')}</dt><dd>{t('{n} caracteres', { n: carResumo })}</dd>
              <dt>{t('Ficheiro')}</dt><dd>{ficheiro?.name}</dd>
              <dt>{t('Avisos para')}</dt><dd>{f.contactoEmail}</dd>
            </dl>
            <label className={formulario.consentimento}><input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} /> <span>{t('Declaro que o texto é original, não está classificado e que os autores concordam com o envio.')}</span></label>
            {erro && <p className={formulario.erro} role="alert">{erro}</p>}
          </>
        )}
        <div className={b.navegar}>
          {passo > 0 ? <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} onClick={() => { setErro(''); setPasso(passo - 1) }}>{t('Voltar')}</button> : <span />}
          {passo < PASSOS.length - 1
            ? <button type="button" className={ed.botao} disabled={!pode[passo]} onClick={() => { setErro(''); setPasso(passo + 1) }}>{t('Continuar')}</button>
            : <button type="button" className={ed.botao} disabled={!aceito || aEnviar} onClick={enviar}><FaPaperPlane aria-hidden="true" /> {aEnviar ? t('A enviar…') : t('Enviar à Revista')}</button>}
        </div>
      </div>
      {info?.normas && <p className={b.ajuda} style={{ maxWidth: 760, margin: '18px auto 0', whiteSpace: 'pre-line' }}><b>{t('Normas')}:</b> {info.normas}</p>}
    </Moldura>
  )
}

const dataLonga = (v) => (v ? new Date(v).toLocaleDateString(localAtual(), { day: 'numeric', month: 'long', year: 'numeric' }) : '')
const CARTA = {
  aceite: ['tem o prazer de lhe comunicar que o texto foi aceite para publicação na Revista.', 'Seguir-se-ão a revisão editorial, a tradução e a paginação; será contactado(a) para as provas.'],
  correcoes: ['comunica que o texto poderá ser aceite depois das correcções indicadas abaixo.', 'Envie a versão corrigida nesta página, com uma nota sobre o que mudou.'],
  recusada: ['lamenta comunicar que o texto não foi aceite para publicação.', 'Agradecemos o interesse e esperamos novos contributos da sua instituição.'],
}

/*
  A área do autor (sem conta: com o código do envio e o e-mail): o percurso do texto com as datas (recebido,
  avaliação às cegas, decisão dos directores, decisão final), os dados do envio, os pedidos de correcção com os
  comentários dos avaliadores (sem os nomes) e o envio da versão corrigida, as versões enviadas, o histórico das
  rondas e a carta da decisão para imprimir ou guardar em PDF. O código e o e-mail ficam nesta sessão do navegador.
*/
export function RevistaAcompanhar() {
  const guardado = (() => { try { return JSON.parse(sessionStorage.getItem('revista-envio') || 'null') } catch { return null } })()
  const daUrl = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('codigo') ?? ''
  const [f, setF] = useState({ codigo: daUrl || guardado?.codigo || '', email: guardado?.email || '' })
  const [e, setE] = useState(null)
  const [erro, setErro] = useState('')
  const [aConsultar, setAConsultar] = useState(false)
  const [ficheiro, setFicheiro] = useState(null)
  const [nota, setNota] = useState('')
  const [aviso, setAviso] = useState('')
  const [aEnviar, setAEnviar] = useState(false)
  const ver = useCallback((ev, dados) => {
    ev?.preventDefault()
    const d = dados ?? f
    setErro(''); setAviso(''); setAConsultar(true)
    pedirRevista('/estado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then((r) => { setE(r); try { sessionStorage.setItem('revista-envio', JSON.stringify(d)) } catch { /* sem armazenamento */ } })
      .catch((x) => { setE(null); setErro(x.message) }).finally(() => setAConsultar(false))
  }, [f])
  // voltou à página na mesma sessão: abre logo o envio
  useEffect(() => {
    if (!(guardado?.codigo && guardado?.email && (!daUrl || daUrl === guardado.codigo))) return
    pedirRevista('/estado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(guardado) }).then(setE).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // a carta imprime-se sozinha (o resto da página fica de fora)
  useEffect(() => { document.body.classList.add('rv-autor'); return () => document.body.classList.remove('rv-autor') }, [])
  async function corrigir() {
    setAEnviar(true)
    const fd = new FormData()
    fd.append('codigo', f.codigo); fd.append('email', f.email); fd.append('nota', nota)
    if (ficheiro) fd.append('ficheiro', ficheiro)
    try { setE(await pedirRevista('/corrigir', { method: 'POST', body: fd })); setFicheiro(null); setNota(''); setAviso(t('Versão corrigida recebida: vai de novo à decisão da direcção.')) } catch (x) { setErro(x.message) } finally { setAEnviar(false) }
  }
  const sair = () => { setE(null); setF({ codigo: '', email: '' }); try { sessionStorage.removeItem('revista-envio') } catch { /* sem armazenamento */ } }
  return (
    <Moldura titulo={t('Acompanhar um envio')} migalha={t('Acompanhar um envio')} entrada={t('Com o código que recebeu e o e-mail usado no envio, veja em que estado está o seu texto e, se a direcção pedir correcções, envie aqui a versão corrigida.')}>
      {!e && (
        <form className={styles.caixa} onSubmit={ver}>
          <div className={styles.grelha}>
            <label className={styles.campo}><span>{t('Código do envio')}</span><input className={styles.maiusculas} placeholder="RV-2027-XXXXXX" required value={f.codigo} onChange={(x) => setF({ ...f, codigo: x.target.value })} /></label>
            <label className={styles.campo}><span>{t('O e-mail usado no envio')}</span><input type="email" required value={f.email} onChange={(x) => setF({ ...f, email: x.target.value })} /></label>
          </div>
          <div className={styles.enviarLinha}><span /><button type="submit" className={ed.botao} disabled={aConsultar}><FaSearch aria-hidden="true" /> {aConsultar ? t('A procurar…') : t('Ver o estado')}</button></div>
        </form>
      )}
      {erro && <p className={styles.erro} role="alert">{erro}</p>}
      {aviso && <p className={styles.ok} role="status">{aviso}</p>}
      {e && (
        <div className={styles.autorArea}>
          <section className={styles.autorCabeca}>
            <div>
              <div className={styles.codigoPequeno}>{e.codigo}</div>
              <h2 className={styles.tituloTexto}>{e.titulo}</h2>
              <p className={styles.fraco}>{[e.tipo, e.seccao?.[linguaAtual()] ?? e.seccao?.pt, LINGUAS[e.lingua], e.instituicao].filter(Boolean).join(' · ')}</p>
              {e.autores?.length > 0 && <p className={styles.autoresLinha}>{e.autores.map((a) => a.nome).join(' · ')}</p>}
            </div>
            <div className={styles.autorEstado}>
              <span className={`${styles.estado} ${styles[`estado_${e.estado}`] ?? ''}`}>{t(e.estadoNome)}</span>
              <span className={styles.fraco}>{t('Recebido a {0}', { 0: dataLonga(e.recebidoEm) })}{e.ronda > 1 && ` · ${t('versão {n}', { n: e.ronda })}`}</span>
              <button type="button" className={styles.outro} onClick={sair}>{t('Ver outro envio')}</button>
            </div>
          </section>

          <ol className={styles.percurso} aria-label={t('O percurso do texto')}>
            {(e.passos ?? []).map((p) => (
              <li key={p.chave} className={styles[`passo_${p.estado}`]}>
                <i>{p.estado === 'feito' ? <FaCheck /> : null}</i>
                <strong>{t(p.nome)}</strong>
                <span>{p.em ? dataLonga(p.em) : p.estado === 'atual' ? t('em curso') : '—'}</span>
                {p.nota && <small>{t(p.nota)}</small>}
              </li>
            ))}
          </ol>

          {e.podeCorrigir && (
            <section className={`${styles.caixa} ${styles.pedido}`}>
              <h3>{t('A direcção pediu correcções')}</h3>
              {e.motivos.length > 0 && <div className={styles.normas}>{e.motivos.map((m, i) => <p key={i}><strong>{t('Direcção da revista')}:</strong> {m}</p>)}</div>}
              {e.comentarios.length > 0 && <div className={styles.comentarios}>{e.comentarios.map((c, i) => <p key={i}><strong>{t(c.de.replace(/\d+$/, '{n}'), { n: i + 1 })}:</strong> {c.texto}</p>)}</div>}
              <div className={styles.corrigir}>
                <h3>{t('Enviar a versão corrigida')}</h3>
                <label className={styles.campo}><span>{t('O texto corrigido (Word ou PDF)')}</span><input type="file" accept=".doc,.docx,.pdf" onChange={(x) => setFicheiro(x.target.files?.[0] ?? null)} /></label>
                <label className={styles.campo}><span>{t('O que mudou')} <em>({t('opcional')})</em></span><textarea rows={4} value={nota} onChange={(x) => setNota(x.target.value)} placeholder={t('Ex.: Revi a secção 2 como pediu o avaliador 1 e acrescentei as fontes.')} /></label>
                <button type="button" className={ed.botao} disabled={!ficheiro || aEnviar} onClick={corrigir}><FaUpload aria-hidden="true" /> {aEnviar ? t('A enviar…') : t('Enviar a versão corrigida')}</button>
              </div>
            </section>
          )}

          {e.carta && (
            <section className={`${styles.caixa} ${styles.carta}`} aria-label={t('Carta da decisão')}>
              <div className={styles.cartaAcoes}><h3>{t('Carta da decisão')}</h3><button type="button" className={styles.outro} onClick={() => window.print()}>{t('Imprimir / guardar em PDF')}</button></div>
              <div className={styles.cartaFolha}>
                <div className={styles.cartaCabeca}><b>{t('Revista da Escola Superior de Guerra')}</b><span>{t('Edição Angola — Rússia')}</span></div>
                <p className={styles.cartaPara}>{t('Ex.mo(a) Senhor(a)')}<br /><b>{e.contactoNome}</b><br />{e.instituicao}</p>
                <p><b>{t('Assunto')}:</b> «{e.titulo}» ({e.codigo})</p>
                <p>{t('A Direcção da Revista da Escola Superior de Guerra')} {t(CARTA[e.carta.decisao]?.[0] ?? '')}</p>
                {e.carta.observacoes.length > 0 && <><h4>{t('Observações da Direcção')}</h4><ul>{e.carta.observacoes.map((m, i) => <li key={i}>{m}</li>)}</ul></>}
                {e.carta.comentarios.length > 0 && <><h4>{t('Comentários dos avaliadores (anónimos)')}</h4>{e.carta.comentarios.map((c, i) => <p key={i}><b>{t('Avaliador {n}', { n: i + 1 })}:</b> {c.texto}</p>)}</>}
                <p>{t(CARTA[e.carta.decisao]?.[1] ?? '')}</p>
                <p>{t('Com os melhores cumprimentos,')}</p>
                <p className={styles.cartaAssina}>{t('A Direcção da Revista')}<br /><span>{dataLonga(e.carta.em)}</span></p>
              </div>
            </section>
          )}

          <div className={styles.autorDuas}>
            <section className={styles.caixa}>
              <h3>{t('As versões que enviou')}</h3>
              <ol className={styles.versoes}>
                {(e.versoes ?? []).map((v) => <li key={v.versao}><b>{t('Versão {n}', { n: v.versao })}</b><span>{v.nome}</span><small>{dataLonga(v.em)}{!v.porAutor && ` · ${t('registada pela secretaria')}`}</small></li>)}
              </ol>
            </section>
            <section className={styles.caixa}>
              <h3>{t('Pareceres e decisões')}</h3>
              {!(e.rondas ?? []).length && <p className={styles.fraco}>{t('Ainda sem decisão: o texto está no circuito de avaliação.')}</p>}
              {(e.rondas ?? []).map((r) => (
                <details key={r.ronda} className={styles.ronda} open={r.ronda === (e.rondas ?? []).length}>
                  <summary><b>{t('Ronda {n}', { n: r.ronda })}</b> · {t(r.resultadoNome)}{r.em && ` · ${dataLonga(r.em)}`}</summary>
                  {r.observacoes.map((m, i) => <p key={`o${i}`}><strong>{t('Direcção da revista')}:</strong> {m}</p>)}
                  {r.comentarios.map((c, i) => <p key={`c${i}`}><strong>{t('Avaliador {n}', { n: i + 1 })}:</strong> {c.texto}</p>)}
                  {!r.observacoes.length && !r.comentarios.length && <p className={styles.fraco}>{t('Sem comentários.')}</p>}
                </details>
              ))}
            </section>
          </div>
        </div>
      )}
    </Moldura>
  )
}
