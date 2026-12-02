import { lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FaCheck, FaPaperPlane, FaPlus, FaSearch, FaUpload } from 'react-icons/fa'
import CabecalhoEditorial from '../../components/CabecalhoEditorial/CabecalhoEditorial'
import { pedirRevista } from '../../conteudo/revista'
import { t } from '../../i18n/linguas'
import ed from '../../styles/editorial.module.css'
import styles from './RevistaEnviar.module.css'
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

export function RevistaEnviar() {
  const [info, erroInfo] = useInfo()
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
  async function enviar(ev) {
    ev.preventDefault()
    if (!autores.length) { setErro(t('Acrescente pelo menos um autor à lista.')); return }
    if (f.tipo === 'artigo' && carResumo < 50) { setErro(t('O resumo do artigo deve ter pelo menos 50 caracteres.')); return }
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
        <section className={styles.caixa}>
          <div className={styles.sucesso} role="status">
            <span className={styles.sucessoIcone}><FaCheck /></span>
            <p>{t('O código do seu envio é')}</p>
            <div className={styles.codigo}>{feito.codigo}</div>
            <p>{t('Guarde-o: com ele e o seu e-mail acompanha o estado do texto. Enviámos-lhe também um e-mail de confirmação.')}</p>
            <Link to="/Revista/acompanhar" className={ed.botao}><FaSearch aria-hidden="true" /> {t('Acompanhar o envio')}</Link>
          </div>
        </section>
      </Moldura>
    )
  }
  const seccoes = (info?.seccoes ?? []).filter((s) => !s.tipos.length || s.tipos.includes(f.tipo))
  return (
    <Moldura titulo={t('Enviar um texto à Revista')} migalha={t('Enviar um texto')} entrada={t('Artigos, entrevistas, recensões e outras peças de instituições militares e civis, em português, russo, inglês, espanhol ou francês. Cada artigo é avaliado às cegas e decidido pela direcção da revista.')}>
      {erroInfo && <p className={styles.erro}>{erroInfo}</p>}
      <div className={styles.disposicao}>
        <form className={styles.formulario} onSubmit={enviar} noValidate={false}>
          <section className={styles.bloco}>
            <h2 className={styles.blocoTitulo}><span>1</span>{t('A instituição')}</h2>
            <label className={styles.campo} htmlFor="re-inst"><span>{t('Instituição que envia')} <em>({t('militar ou civil')})</em></span></label>
            <EscolhaInstituicao id="re-inst" valor={f.instituicao} aoMudar={(v) => setF({ ...f, instituicao: v })} obrigatorio />
          </section>

          <section className={styles.bloco}>
            <h2 className={styles.blocoTitulo}><span>2</span>{t('O texto')}</h2>
            <div className={styles.grelha}>
              <label className={`${styles.campo} ${styles.inteiro}`}><span>{t('Título')}</span><input required minLength={5} maxLength={300} {...campo('titulo')} /></label>
              <label className={styles.campo}><span>{t('Tipo de texto')}</span><select {...campo('tipo')}>{Object.entries(info?.tipos ?? { artigo: 'Artigo científico' }).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
              <label className={styles.campo}><span>{t('Secção')}</span><select {...campo('seccaoId')}><option value="">{t('— a revista escolhe —')}</option>{seccoes.map((s) => <option key={s.id} value={s.id}>{s.nome.pt}</option>)}</select></label>
              <label className={styles.campo}><span>{t('Língua do texto')}</span><select {...campo('lingua')}>{(info?.linguas ?? ['pt']).map((l) => <option key={l} value={l}>{LINGUAS[l] ?? l}</option>)}</select></label>
              <label className={styles.campo}><span>{t('Palavras-chave')} <em>({t('separadas por ponto e vírgula')})</em></span><input maxLength={300} {...campo('palavras')} /></label>
              <div className={`${styles.campo} ${styles.inteiro}`}><label htmlFor="re-resumo"><span>{t('Resumo')} <em>({t('nos artigos científicos, pelo menos 50 caracteres')})</em></span></label><Suspense fallback={<div className={styles.dica}>{t('A abrir o editor…')}</div>}><EditorResumo id="re-resumo" valor={f.resumo} aoMudar={(html, n) => { setF((x) => ({ ...x, resumo: html })); setCarResumo(n) }} placeholder={t('Escreva ou cole aqui o resumo (do Word, a formatação fica).')} /></Suspense></div>
            </div>
          </section>

          <section className={styles.bloco}>
            <h2 className={styles.blocoTitulo}><span>3</span>{t('Os autores')} {autores.length > 0 && <small>({autores.length})</small>}</h2>
            {autores.length > 0 ? (
              <ol className={styles.autoresLista}>
                {autores.map((a, i) => (
                  <li key={a.nome}>
                    <span className={styles.autorNumero}>{i + 1}</span>
                    <span className={styles.autorDados}><strong>{a.nome}</strong><small>{[a.instituicao, a.email, a.orcid && `ORCID ${a.orcid}`].filter(Boolean).join(' · ')}</small>{i === 0 && <em className={styles.autorPrincipal}>{t('autor principal')}</em>}</span>
                    <span className={styles.autorAccoes}>
                      <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={t('Subir')}>↑</button>
                      <button type="button" disabled={i === autores.length - 1} onClick={() => mover(i, 1)} aria-label={t('Descer')}>↓</button>
                      <button type="button" className={styles.autorTirar} onClick={() => setAutores(autores.filter((_, k) => k !== i))} aria-label={t('Tirar {n}', { n: a.nome })}>✕</button>
                    </span>
                  </li>
                ))}
              </ol>
            ) : <p className={styles.dica}>{t('Acrescente os autores um a um, pela ordem em que aparecem no texto. O primeiro é o autor principal.')}</p>}
            <div className={styles.novoAutor}>
              <div className={styles.grelha}>
                <label className={styles.campo}><span>{t('Nome completo')} <em>({t('com o posto, se for militar')})</em></span><input {...campoNovo('nome')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); juntarAutor() } }} /></label>
                <label className={styles.campo} htmlFor="re-ainst"><span>{t('Instituição')} <em>({t('se for outra')})</em></span><EscolhaInstituicao id="re-ainst" valor={novo.instituicao} aoMudar={(v) => setNovo({ ...novo, instituicao: v })} /></label>
                <label className={styles.campo}><span>{t('E-mail')}</span><input type="email" {...campoNovo('email')} aria-invalid={!emailOk(novo.email)} /></label>
                <label className={styles.campo}><span>ORCID <em>({t('opcional')})</em></span><input {...campoNovo('orcid')} placeholder="0000-0000-0000-0000" aria-invalid={!orcidOk(novo.orcid)} /></label>
              </div>
              <button type="button" className={styles.outro} disabled={!podeJuntar} onClick={juntarAutor}><FaPlus aria-hidden="true" /> {t('Acrescentar à lista')}</button>
            </div>
          </section>

          <section className={styles.bloco}>
            <h2 className={styles.blocoTitulo}><span>4</span>{t('O ficheiro e o contacto')}</h2>
            <div className={styles.grelha}>
              <label className={`${styles.campo} ${styles.inteiro}`}><span>{t('O texto (Word ou PDF)')}</span><input type="file" required accept=".doc,.docx,.pdf" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} /></label>
              <label className={styles.campo}><span>{t('Pessoa de contacto')} <em>({t('se não for o autor principal')})</em></span><input maxLength={150} {...campo('contactoNome')} /></label>
              <label className={styles.campo}><span>{t('E-mail para os avisos')}</span><input type="email" required {...campo('contactoEmail')} /></label>
            </div>
            {/* armadilha para robôs: as pessoas não vêem este campo */}
            <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.escondido} {...campo('site')} />
          </section>

          {erro && <p className={styles.erro} role="alert">{erro}</p>}
          <div className={styles.enviarLinha}>
            <label className={styles.consentimento}><input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} /> <span>{t('Declaro que o texto é original, não está classificado e que os autores concordam com o envio.')}</span></label>
            <button type="submit" className={ed.botao} disabled={!aceito || aEnviar || !autores.length}><FaPaperPlane aria-hidden="true" /> {aEnviar ? t('A enviar…') : t('Enviar à Revista')}</button>
          </div>
        </form>
        <aside className={styles.lado}>
          <h3>{t('Antes de enviar')}</h3>
          {info?.normas ? <p className={styles.normasTexto}>{info.normas}</p> : null}
          <ol className={styles.passos}>
            <li><b>{t('Recebido')}</b> — {t('recebe um código por e-mail')}</li>
            <li><b>{t('Avaliação às cegas')}</b> — {t('os avaliadores não vêem os autores')}</li>
            <li><b>{t('Decisão da direcção')}</b> — {t('aceite, correcções ou recusa')}</li>
            <li><b>{t('Publicação')}</b> — {t('num número da Revista, em várias línguas')}</li>
          </ol>
          <Link to="/Revista/acompanhar" className={styles.ladoLigacao}>{t('Já enviou? Acompanhe o envio')} →</Link>
        </aside>
      </div>
    </Moldura>
  )
}

export function RevistaAcompanhar() {
  const [f, setF] = useState({ codigo: '', email: '' })
  const [e, setE] = useState(null)
  const [erro, setErro] = useState('')
  const [ficheiro, setFicheiro] = useState(null)
  const [nota, setNota] = useState('')
  const [aviso, setAviso] = useState('')
  const ver = (ev) => { ev?.preventDefault(); setErro(''); setAviso(''); pedirRevista('/estado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }).then(setE).catch((x) => { setE(null); setErro(x.message) }) }
  async function corrigir() {
    const fd = new FormData()
    fd.append('codigo', f.codigo); fd.append('email', f.email); fd.append('nota', nota)
    if (ficheiro) fd.append('ficheiro', ficheiro)
    try { setE(await pedirRevista('/corrigir', { method: 'POST', body: fd })); setFicheiro(null); setNota(''); setAviso(t('Versão corrigida recebida: vai de novo à decisão da direcção.')) } catch (x) { setErro(x.message) }
  }
  return (
    <Moldura titulo={t('Acompanhar um envio')} migalha={t('Acompanhar um envio')} entrada={t('Com o código que recebeu e o e-mail usado no envio, veja em que estado está o seu texto e, se a direcção pedir correcções, envie aqui a versão corrigida.')}>
      <form className={styles.caixa} onSubmit={ver}>
        <div className={styles.grelha}>
          <label className={styles.campo}><span>{t('Código do envio')}</span><input className={styles.maiusculas} placeholder="RV-2027-XXXXXX" required value={f.codigo} onChange={(x) => setF({ ...f, codigo: x.target.value })} /></label>
          <label className={styles.campo}><span>{t('O e-mail usado no envio')}</span><input type="email" required value={f.email} onChange={(x) => setF({ ...f, email: x.target.value })} /></label>
        </div>
        <div className={styles.enviarLinha}><span /><button type="submit" className={ed.botao}><FaSearch aria-hidden="true" /> {t('Ver o estado')}</button></div>
      </form>
      {erro && <p className={styles.erro} role="alert">{erro}</p>}
      {aviso && <p className={styles.ok} role="status">{aviso}</p>}
      {e && (
        <section className={styles.caixa}>
          <div className={styles.codigoPequeno}>{e.codigo}</div>
          <h2 className={styles.tituloTexto}>{e.titulo}</h2>
          <p><strong>{t('Estado')}:</strong> <span className={styles.estado}>{t(e.estadoNome)}</span>{e.ronda > 1 && <span className={styles.fraco}> · {t('versão {n}', { n: e.ronda })}</span>}</p>
          {e.motivos.length > 0 && <div className={styles.normas}>{e.motivos.map((m, i) => <p key={i}><strong>{t('Direcção da revista')}:</strong> {m}</p>)}</div>}
          {e.comentarios.length > 0 && <div className={styles.comentarios}>{e.comentarios.map((c, i) => <p key={i}><strong>{c.de}:</strong> {c.texto}</p>)}</div>}
          {e.podeCorrigir && (
            <div className={styles.corrigir}>
              <h3>{t('Enviar a versão corrigida')}</h3>
              <label className={styles.campo}><span>{t('O texto corrigido (Word ou PDF)')}</span><input type="file" accept=".doc,.docx,.pdf" onChange={(x) => setFicheiro(x.target.files?.[0] ?? null)} /></label>
              <label className={styles.campo}><span>{t('O que mudou')} <em>({t('opcional')})</em></span><textarea rows={3} value={nota} onChange={(x) => setNota(x.target.value)} /></label>
              <button type="button" className={ed.botao} disabled={!ficheiro} onClick={corrigir}><FaUpload aria-hidden="true" /> {t('Enviar a versão corrigida')}</button>
            </div>
          )}
        </section>
      )}
    </Moldura>
  )
}
