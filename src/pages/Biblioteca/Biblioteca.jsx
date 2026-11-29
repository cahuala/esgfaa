import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FaCheck } from 'react-icons/fa'
import CabecalhoEditorial from '../../components/CabecalhoEditorial/CabecalhoEditorial'
import NaoSouRobo from '../../components/NaoSouRobo/NaoSouRobo'
import ed from '../../styles/editorial.module.css'
import styles from '../Contactos/Contactos.module.css'
import { t } from '../../i18n/linguas'
import { pedido } from '../../conteudo/api'
import { DIAS_SEMANA, periodos, textoEstado } from '../../utils/horarioBiblioteca'

const api = (caminho, opcoes) => pedido(`/api/publico/biblioteca${caminho}`, opcoes)
const VAZIO = { nome: '', documento: '', instituicao: '', email: '', contacto: '', pessoas: 1, motivo: '', website: '' }
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/*
  A biblioteca no site: o horário (e se está aberta agora), as salas de leitura e a marcação de visitas sem conta —
  escolhe-se o dia e uma das horas livres, preenche-se o pedido e recebe-se um código para o consultar ou cancelar.
  A biblioteca confirma ou recusa (por e-mail, se o deixar, ou aqui com o código).
*/
export default function Biblioteca() {
  const [params, setParams] = useSearchParams()
  const [espaco, setEspaco] = useState(null)
  const [data, setData] = useState('')
  const [disp, setDisp] = useState(null)
  const [hora, setHora] = useState('')
  const [form, setForm] = useState(VAZIO)
  const [prova, setProva] = useState(null)
  const [tentativas, setTentativas] = useState(0)
  const [aEnviar, setAEnviar] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState(null)
  const [codigo, setCodigo] = useState(params.get('codigo') ?? '')
  const [consulta, setConsulta] = useState(null)
  useEffect(() => { api('/espaco').then(setEspaco).catch(() => {}) }, [])
  useEffect(() => {
    if (data) api(`/disponibilidade?data=${data}`).then(setDisp).catch((e) => setErro(e.message))
  }, [data])
  const escolherDia = (v) => { setData(v); setHora(''); setDisp(null) }
  useEffect(() => { if (params.get('codigo')) consultar(params.get('codigo')) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const mudar = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  async function enviar(e) {
    e.preventDefault()
    setErro('')
    setAEnviar(true)
    try {
      setFeito(await api('/agendamentos', { method: 'POST', body: JSON.stringify({ ...form, pessoas: Number(form.pessoas), data, hora, prova }) }))
    } catch (falha) {
      setErro(falha.estado ? t(falha.message) : t('Não foi possível enviar agora. Tente de novo.'))
      setTentativas((n) => n + 1)
    } finally { setAEnviar(false) }
  }
  async function consultar(c = codigo) {
    setConsulta(null)
    try { setConsulta(await api(`/agendamentos/${encodeURIComponent(String(c).trim())}`)) } catch (e) { setConsulta({ erro: e.message }) }
  }
  async function cancelar() {
    try { setConsulta(await api(`/agendamentos/${encodeURIComponent(consulta.codigo)}/cancelar`, { method: 'POST' })) } catch (e) { setConsulta({ ...consulta, erro: e.message }) }
  }

  const hoje = new Date()
  const limite = new Date(hoje.getTime() + 60 * 86_400_000)
  return (
    <main className={ed.pagina}>
      <CabecalhoEditorial migalhas={[{ label: t('Biblioteca') }]} sobretitulo={t('Biblioteca')} titulo={t('Visite a nossa biblioteca')}
        entrada={t('Salas de leitura, acervo de estratégia, arte militar e relações internacionais. Marque a sua visita: escolha o dia e a hora e a biblioteca confirma.')} />

      {espaco && (
        <dl className={ed.factos}>
          <div><dt>{t('Agora')}</dt><dd><span className={styles.factoLinha}>{textoEstado(espaco.estado)}</span></dd></div>
          <div><dt>{t('Horário')}</dt><dd>{DIAS_SEMANA.map(([d, nome]) => <span key={d} className={styles.factoLinha}>{nome} <small>{periodos(espaco.horario.semana?.[d])}</small></span>)}</dd></div>
          <div><dt>{t('Salas de leitura')}</dt><dd>{espaco.salas.length ? espaco.salas.map((s) => <span key={s.id} className={styles.factoLinha}>{s.nome} <small>{t('{0} lugares', { 0: s.lugares })}{s.estado.aberto ? ` · ${t('{0} livre(s) agora', { 0: s.livres })}` : ''}</small></span>) : '—'}</dd></div>
          {espaco.horario.nota && <div><dt>{t('Nota')}</dt><dd><span className={styles.factoLinha}>{espaco.horario.nota}</span></dd></div>}
        </dl>
      )}

      <div className={`contentor ${styles.grelha}`}>
        <section id="marcar" className={styles.formularioCaixa}>
          <div className={ed.tituloSeccao}><span className={ed.rotulo}>{t('Visitas')}</span><h2>{t('Marcar uma visita')}</h2></div>
          {feito ? (
            <div className={styles.sucesso} role="status">
              <span className={styles.sucessoIcone}><FaCheck /></span>
              <h3>{t('Pedido enviado')}</h3>
              {feito.codigo ? <>
                <p>{t('A biblioteca vai confirmar a sua visita de {0} às {1}. Guarde o código do pedido:', { 0: new Date(`${feito.data}T12:00:00`).toLocaleDateString(), 1: feito.hora })}</p>
                <p style={{ fontSize: 28, fontWeight: 800, letterSpacing: 4 }}>{feito.codigo}</p>
                <p>{t('Com ele consulta a resposta ou cancela, aqui em baixo. Se deixou o e-mail, recebe também a resposta por e-mail.')}</p>
              </> : <p>{t('Obrigado.')}</p>}
              <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} onClick={() => { setFeito(null); setForm(VAZIO); escolherDia('') }}>{t('Marcar outra visita')}</button>
            </div>
          ) : (
            <form className={styles.formulario} onSubmit={enviar}>
              <div className={styles.campos}>
                <label className={styles.campo}><span>{t('Dia')}</span><input type="date" value={data} min={iso(hoje)} max={iso(limite)} onChange={(e) => escolherDia(e.target.value)} required /></label>
                <label className={styles.campo}><span>{t('Quantas pessoas')}</span><input type="number" name="pessoas" min={1} max={30} value={form.pessoas} onChange={mudar} required /></label>
              </div>
              {data && !disp && <p>{t('A ver as horas livres…')}</p>}
              {disp?.fechado && <p className={styles.erro}>{t(disp.motivo)}</p>}
              {disp && !disp.fechado && (
                <fieldset className={styles.assuntos}>
                  <legend>{t('Hora')} — {t(disp.dia)}</legend>
                  <div>
                    {disp.horas.length === 0 && <span>{t('Já não há horas neste dia. Escolha outro dia.')}</span>}
                    {disp.horas.map((h) => (
                      <label key={h.hora} className={hora === h.hora ? styles.assuntoAtivo : ''} style={h.livres < Number(form.pessoas) ? { opacity: 0.45 } : undefined} title={t('{0} lugar(es) livre(s)', { 0: h.livres })}>
                        <input type="radio" name="hora" value={h.hora} checked={hora === h.hora} onChange={() => setHora(h.hora)} disabled={h.livres < Number(form.pessoas)} required />
                        {h.hora}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className={styles.campos}>
                <label className={styles.campo}><span>{t('Nome completo')}</span><input name="nome" value={form.nome} onChange={mudar} autoComplete="name" required minLength={3} /></label>
                <label className={styles.campo}><span>{t('BI ou passaporte')}</span><input name="documento" value={form.documento} onChange={mudar} required minLength={5} /></label>
                <label className={styles.campo}><span>{t('Telefone')}</span><input type="tel" name="contacto" value={form.contacto} onChange={mudar} autoComplete="tel" required minLength={9} /></label>
                <label className={styles.campo}><span>{t('E-mail')} <em>({t('opcional')})</em></span><input type="email" name="email" value={form.email} onChange={mudar} autoComplete="email" /></label>
                <label className={styles.campo}><span>{t('Instituição')} <em>({t('opcional')})</em></span><input name="instituicao" value={form.instituicao} onChange={mudar} /></label>
              </div>
              <label className={`${styles.campo} ${styles.campoMensagem}`}><span>{t('Motivo da visita')}</span><textarea name="motivo" rows={3} value={form.motivo} onChange={mudar} required minLength={3} placeholder={t('Ex.: pesquisa para a tese sobre segurança marítima')} /></label>
              <input type="text" name="website" value={form.website} onChange={mudar} tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.escondido} />
              <NaoSouRobo api={(c) => api(c)} aoMudar={setProva} renovar={tentativas} />
              {erro && <p className={styles.erro} role="alert">{erro}</p>}
              <div className={styles.enviarLinha}>
                <span>{t('Os seus dados servem só para esta visita (Lei n.º 22/11).')}</span>
                <button type="submit" className={ed.botao} disabled={aEnviar || !hora || prova === null}>{aEnviar ? t('A enviar…') : t('Pedir a visita')}</button>
              </div>
            </form>
          )}
        </section>

        <section className={styles.formularioCaixa}>
          <div className={ed.tituloSeccao}><span className={ed.rotulo}>{t('Já marcou?')}</span><h2>{t('O meu pedido')}</h2></div>
          <form className={styles.formulario} onSubmit={(e) => { e.preventDefault(); setParams(codigo ? { codigo } : {}, { replace: true }); consultar() }}>
            <label className={styles.campo}><span>{t('Código do pedido')}</span><input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} maxLength={8} required style={{ letterSpacing: 3, fontWeight: 700 }} /></label>
            <div className={styles.enviarLinha}><span /><button type="submit" className={`${ed.botao} ${ed.botaoContorno}`}>{t('Consultar')}</button></div>
          </form>
          {consulta?.erro && <p className={styles.erro} role="alert">{t(consulta.erro)}</p>}
          {consulta?.codigo && (
            <div>
              <p><b>{consulta.nome}</b> · {new Date(`${consulta.data}T12:00:00`).toLocaleDateString()} {t('às')} {consulta.hora} · {t('{0} pessoa(s)', { 0: consulta.pessoas })}</p>
              <p><b>{t(consulta.estadoTexto)}</b>{consulta.resposta && ` — ${consulta.resposta}`}</p>
              {['pendente', 'confirmado'].includes(consulta.estado) && <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} onClick={cancelar}>{t('Cancelar a visita')}</button>}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
