import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FaCheck, FaPaperPlane, FaPlus, FaSearch, FaUpload } from 'react-icons/fa'
import CabecalhoEditorial from '../../components/CabecalhoEditorial/CabecalhoEditorial'
import { pedirRevista } from '../../conteudo/revista'
import { t } from '../../i18n/linguas'
import ed from '../../styles/editorial.module.css'
import styles from './RevistaEnviar.module.css'

/*
  No site da Escola, as instituições militares e civis enviam os textos à Revista (o texto vai para o Sistema da
  Revista, onde é avaliado às cegas e decidido pela direcção) e acompanham o envio com o código e o e-mail; quando
  a direcção pede correcções, vêem os comentários e enviam aqui a versão corrigida.
*/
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

export function RevistaEnviar() {
  const [info, erroInfo] = useInfo()
  const [f, setF] = useState({ titulo: '', tipo: 'artigo', seccaoId: '', lingua: 'pt', resumo: '', palavras: '', contactoEmail: '', site: '' })
  const [autores, setAutores] = useState([{ ...VAZIO_AUTOR }])
  const [ficheiro, setFicheiro] = useState(null)
  const [aceito, setAceito] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState(null)
  const [aEnviar, setAEnviar] = useState(false)
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  const autor = (i, k) => ({ value: autores[i][k], onChange: (e) => setAutores(autores.map((a, j) => (j === i ? { ...a, [k]: e.target.value } : a))) })
  async function enviar(ev) {
    ev.preventDefault()
    setErro(''); setAEnviar(true)
    const fd = new FormData()
    for (const [k, v] of Object.entries(f)) if (v !== '' || k === 'site') fd.append(k, v)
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
      {info?.normas && <div className={styles.normas}><strong>{t('Normas')}:</strong> {info.normas}</div>}
      <form className={styles.caixa} onSubmit={enviar}>
        {erro && <p className={styles.erro} role="alert">{erro}</p>}
        <div className={styles.grelha}>
          <label className={`${styles.campo} ${styles.inteiro}`}><span>{t('Título')}</span><input required minLength={5} maxLength={300} {...campo('titulo')} /></label>
          <label className={styles.campo}><span>{t('Tipo de texto')}</span><select {...campo('tipo')}>{Object.entries(info?.tipos ?? { artigo: 'Artigo científico' }).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
          <label className={styles.campo}><span>{t('Secção')}</span><select {...campo('seccaoId')}><option value="">{t('— a revista escolhe —')}</option>{seccoes.map((s) => <option key={s.id} value={s.id}>{s.nome.pt}</option>)}</select></label>
          <label className={styles.campo}><span>{t('Língua do texto')}</span><select {...campo('lingua')}>{(info?.linguas ?? ['pt']).map((l) => <option key={l} value={l}>{LINGUAS[l] ?? l}</option>)}</select></label>
          <label className={styles.campo}><span>{t('Palavras-chave')} <em>({t('separadas por ponto e vírgula')})</em></span><input maxLength={300} {...campo('palavras')} /></label>
          <label className={`${styles.campo} ${styles.inteiro}`}><span>{t('Resumo')} <em>({t('nos artigos científicos, pelo menos 50 caracteres')})</em></span><textarea rows={5} maxLength={4000} required={f.tipo === 'artigo'} {...campo('resumo')} /></label>
        </div>
        <fieldset className={styles.autores}>
          <legend>{t('Autores')}</legend>
          {autores.map((a, i) => (
            <div key={i} className={styles.autor}>
              <label className={styles.campo}><span>{t('Nome completo')} <em>({t('com o posto, se for militar')})</em></span><input required minLength={3} {...autor(i, 'nome')} /></label>
              <label className={styles.campo}><span>{t('Instituição')}</span><input {...autor(i, 'instituicao')} /></label>
              <label className={styles.campo}><span>{t('E-mail')}</span><input type="email" {...autor(i, 'email')} /></label>
              <label className={styles.campo}><span>ORCID <em>({t('opcional')})</em></span><input {...autor(i, 'orcid')} placeholder="0000-0000-0000-0000" /></label>
              {autores.length > 1 && <button type="button" className={styles.tirar} onClick={() => setAutores(autores.filter((_, j) => j !== i))}>{t('Tirar este autor')}</button>}
            </div>
          ))}
          <button type="button" className={styles.outro} onClick={() => setAutores([...autores, { ...VAZIO_AUTOR }])}><FaPlus aria-hidden="true" /> {t('Outro autor')}</button>
        </fieldset>
        <div className={styles.grelha}>
          <label className={styles.campo}><span>{t('O seu e-mail (para os avisos)')}</span><input type="email" required {...campo('contactoEmail')} /></label>
          <label className={styles.campo}><span>{t('O texto (Word ou PDF)')}</span><input type="file" required accept=".doc,.docx,.pdf" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} /></label>
        </div>
        {/* armadilha para robôs: as pessoas não vêem este campo */}
        <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.escondido} {...campo('site')} />
        <div className={styles.enviarLinha}>
          <label className={styles.consentimento}><input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} /> <span>{t('Declaro que o texto é original, não está classificado e que os autores concordam com o envio.')}</span></label>
          <button type="submit" className={ed.botao} disabled={!aceito || aEnviar}><FaPaperPlane aria-hidden="true" /> {aEnviar ? t('A enviar…') : t('Enviar')}</button>
        </div>
      </form>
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
