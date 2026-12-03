import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FaCheck } from 'react-icons/fa'
import CabecalhoEditorial from '../../components/CabecalhoEditorial/CabecalhoEditorial'
import NaoSouRobo from '../../components/NaoSouRobo/NaoSouRobo'
import Capa from '../../portal/biblioteca/Capa'
import ed from '../../styles/editorial.module.css'
import formulario from '../Contactos/Contactos.module.css'
import s from './Biblioteca.module.css'
import { t, localAtual } from '../../i18n/linguas'
import { pedido } from '../../conteudo/api'
import { DIAS_SEMANA, periodos, textoEstado } from '../../utils/horarioBiblioteca'

const api = (caminho, opcoes) => pedido(`/api/publico/biblioteca${caminho}`, opcoes)
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dataLonga = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(localAtual(), { weekday: 'long', day: 'numeric', month: 'long' })
const SEPARADORES = [['catalogo', t('Catálogo')], ['visita', t('Marcar visita')], ['pedido', t('O meu pedido')], ['horario', t('Horário e salas')]]

/*
  A biblioteca no site. Catálogo como nas grandes bibliotecas: explorar por área (as classes da CDU, com a Arte e
  Ciência Militares em destaque), pesquisa com filtros à esquerda (área, tipo, idioma, década, disponível agora),
  livros em grelha com a capa, a ficha de cada um e «consultar na visita». Marcar uma visita em quatro passos (os
  livros, o dia e a hora no calendário, os dados, confirmar); a biblioteca verifica os livros e o Comandante defere.
*/
export default function Biblioteca() {
  const [params, setParams] = useSearchParams()
  const separador = SEPARADORES.some(([k]) => k === params.get('ver')) ? params.get('ver') : (params.get('codigo') ? 'pedido' : 'catalogo')
  const ir = (k) => setParams(k === 'catalogo' ? {} : { ver: k }, { replace: true })
  const [espaco, setEspaco] = useState(null)
  const [escolhidos, setEscolhidos] = useState([]) // os livros para consultar na visita
  useEffect(() => { api('/espaco').then(setEspaco).catch(() => {}) }, [])
  const alternar = (o) => setEscolhidos((l) => (l.some((x) => x.id === o.id) ? l.filter((x) => x.id !== o.id) : l.length >= 10 ? l : [...l, o]))

  return (
    <main className={ed.pagina}>
      <CabecalhoEditorial migalhas={[{ label: t('Biblioteca') }]} sobretitulo={t('Biblioteca')} titulo={t('Biblioteca da Escola Superior de Guerra')}
        entrada={t('Estratégia, arte militar, relações internacionais e o saber produzido na Escola. Pesquise o catálogo, escolha os livros e marque a sua visita.')} />
      <div className={`contentor ${s.corpo}`}>
        <div className={s.barra}>
          {espaco && <button type="button" className={`${s.estado} ${espaco.estado.aberto ? s.aberta : ''}`} onClick={() => ir('horario')}><span className={s.ponto} />{textoEstado(espaco.estado)}</button>}
          {espaco?.salas.filter((x) => x.estado.aberto).map((x) => <span key={x.id} className={s.estado}>{x.nome}: {t('{0} lugar(es) livre(s)', { 0: x.livres })}</span>)}
        </div>
        <nav className={s.separadores} aria-label={t('Biblioteca')}>
          {SEPARADORES.map(([k, v]) => (
            <button key={k} type="button" className={`${s.separador} ${separador === k ? s.ativo : ''}`} onClick={() => ir(k)} aria-current={separador === k ? 'page' : undefined}>
              {v}{k === 'visita' && escolhidos.length > 0 && <span className={s.contador}>{escolhidos.length}</span>}
            </button>
          ))}
        </nav>
        {separador === 'catalogo' && <Catalogo escolhidos={escolhidos} alternar={alternar} marcar={() => ir('visita')} />}
        {separador === 'visita' && <MarcarVisita escolhidos={escolhidos} setEscolhidos={setEscolhidos} irCatalogo={() => ir('catalogo')} verPedido={(c) => setParams({ ver: 'pedido', codigo: c }, { replace: true })} />}
        {separador === 'pedido' && <MeuPedido codigoInicial={params.get('codigo') ?? ''} />}
        {separador === 'horario' && espaco && <Horario espaco={espaco} />}
      </div>
    </main>
  )
}

// ---------- catálogo ----------

function Catalogo({ escolhidos, alternar, marcar }) {
  const [f, setF] = useState({ q: '', classe: '', tipo: '', idioma: '', decada: '', disponivel: false, ordem: 'titulo', pagina: 1 })
  const [d, setD] = useState(null)
  const [ficha, setFicha] = useState(null)
  const [erro, setErro] = useState('')
  const procurar = useCallback(() => {
    const q = new URLSearchParams(Object.entries({ ...f, disponivel: f.disponivel ? '1' : '' }).filter(([, v]) => v !== '' && v !== false).map(([k, v]) => [k, String(v)]))
    api(`/catalogo?${q}`).then((r) => { setErro(''); setD(r) }).catch((e) => setErro(e.message))
  }, [f])
  useEffect(() => { const x = setTimeout(procurar, 250); return () => clearTimeout(x) }, [procurar])
  const mudar = (m) => setF({ ...f, ...m, pagina: m.pagina ?? 1 })
  const abrir = (o) => api(`/catalogo/${o.id}`).then(setFicha).catch(() => setFicha(o))
  if (erro) return <div className={s.vazio}>{t(erro)}</div>
  if (!d) return <div className={s.vazio}>{t('A abrir o catálogo…')}</div>
  const nomes = d.nomes
  const areas = ['militar', '0', '1', '2', '3', '5', '6', '7', '8', '9'].filter((k) => d.filtros.classe[k] || k === 'militar')
  return (
    <>
      <div className={s.areas}>
        {areas.map((k) => (
          <button key={k} type="button" className={`${s.area} ${k === 'militar' ? s.destaque : ''} ${f.classe === k ? s.ativa : ''}`} onClick={() => mudar({ classe: f.classe === k ? '' : k })}>
            <b>{t(nomes.classes[k])}</b><span>{t('{0} obra(s)', { 0: d.filtros.classe[k] ?? 0 })}</span>
          </button>
        ))}
      </div>
      <div className={s.catalogo}>
        <aside className={s.facetas} aria-label={t('Filtros')}>
          <div className={s.faceta}>
            <h4>{t('Disponibilidade')}</h4>
            <button type="button" className={f.disponivel ? s.ativo : ''} onClick={() => mudar({ disponivel: !f.disponivel })}><span>{t('Na estante agora')}</span></button>
          </div>
          <Faceta f={f} mudar={mudar} titulo={t('Tipo')} campo="tipo" valores={d.filtros.tipo} nome={(k) => t(nomes.tipos[k] ?? k)} />
          <Faceta f={f} mudar={mudar} titulo={t('Idioma')} campo="idioma" valores={d.filtros.idioma} nome={(k) => t(nomes.idiomas[k] ?? k)} />
          <Faceta f={f} mudar={mudar} titulo={t('Década')} campo="decada" valores={d.filtros.decada} nome={(k) => `${k}–${Number(k) + 9}`} />
          {escolhidos.length > 0 && <button type="button" className={ed.botao} onClick={marcar}>{t('Marcar visita com {0} livro(s)', { 0: escolhidos.length })}</button>}
        </aside>
        <section>
          <div className={s.procura}>
            <input type="search" value={f.q} onChange={(e) => mudar({ q: e.target.value })} placeholder={t('Título, autor, assunto, ISBN ou cota')} aria-label={t('Pesquisar no catálogo')} />
            <select value={f.ordem} onChange={(e) => mudar({ ordem: e.target.value })} aria-label={t('Ordenar')}>
              <option value="titulo">{t('Título (A–Z)')}</option><option value="autor">{t('Autor (A–Z)')}</option><option value="ano">{t('Mais recentes (ano)')}</option><option value="novidades">{t('Chegados há pouco')}</option>
            </select>
          </div>
          <div className={s.resumo}>{t('{0} obra(s) de {1} no catálogo', { 0: d.total, 1: d.acervo.obras })}</div>
          {d.obras.length === 0 ? <div className={s.vazio}>{d.acervo.obras ? t('Nenhuma obra com estes filtros.') : t('O catálogo ainda está a ser preparado.')}</div> : (
            <div className={s.grelha}>
              {d.obras.map((o) => (
                <button key={o.id} type="button" className={s.livro} onClick={() => abrir(o)}>
                  <div className={s.capa}><Capa o={o} /></div>
                  <b>{o.titulo}</b>
                  <small>{o.autores.slice(0, 2).join('; ')}{o.ano ? ` · ${o.ano}` : ''}</small>
                  <span className={`${s.selo} ${o.disponiveis ? s.livre : s.ocupado}`}>{o.disponiveis ? t('{0} na estante', { 0: o.disponiveis }) : o.exemplares ? t('emprestado') : t('só digital')}</span>
                </button>
              ))}
            </div>
          )}
          {d.paginas > 1 && (
            <div className={s.paginas}>
              {Array.from({ length: d.paginas }, (_, i) => i + 1).filter((p) => Math.abs(p - d.pagina) < 4 || p === 1 || p === d.paginas).map((p) => (
                <button key={p} type="button" className={p === d.pagina ? s.ativo : ''} onClick={() => mudar({ pagina: p })}>{p}</button>
              ))}
            </div>
          )}
        </section>
      </div>
      {ficha && <Ficha o={ficha} nomes={nomes} escolhido={escolhidos.some((x) => x.id === ficha.id)} alternar={() => alternar(ficha)} fechar={() => setFicha(null)} />}
    </>
  )
}

// um filtro do catálogo (com o número de obras de cada valor); clicar outra vez tira-o
function Faceta({ f, mudar, titulo, campo, valores, nome }) {
  if (!Object.keys(valores).length) return null
  return (
    <div className={s.faceta}>
      <h4>{titulo}</h4>
      {Object.entries(valores).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
        <button key={k} type="button" className={f[campo] === k ? s.ativo : ''} onClick={() => mudar({ [campo]: f[campo] === k ? '' : k })}><span>{nome(k)}</span><small>{n}</small></button>
      ))}
    </div>
  )
}

function Ficha({ o, nomes, escolhido, alternar, fechar }) {
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') fechar() }; document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc) }, [fechar])
  return (
    <div className={s.fundo} onMouseDown={(e) => { if (e.target === e.currentTarget) fechar() }} role="dialog" aria-modal="true" aria-label={o.titulo}>
      <div className={s.janela}>
        <button type="button" className={s.fechar} onClick={fechar} aria-label={t('Fechar')}>×</button>
        <div><div className={s.capa} style={{ aspectRatio: '2 / 3', borderRadius: 6, overflow: 'hidden', boxShadow: '0 12px 28px rgba(0,0,0,.2)' }}><Capa o={o} /></div></div>
        <div>
          <span className={ed.rotulo}>{t(nomes.classes[o.classe] ?? '')}</span>
          <h3>{o.titulo}</h3>
          {o.subtitulo && <p>{o.subtitulo}</p>}
          <p><b>{o.autores.join('; ')}</b></p>
          <dl className={s.dados}>
            {o.editora && <><dt>{t('Editora')}</dt><dd>{o.editora}{o.ano ? `, ${o.ano}` : ''}{o.edicao ? ` · ${o.edicao}` : ''}</dd></>}
            {o.cota && <><dt>{t('Cota')}</dt><dd>{o.cota}</dd></>}
            {o.isbn && <><dt>ISBN</dt><dd>{o.isbn}</dd></>}
            <dt>{t('Tipo')}</dt><dd>{t(nomes.tipos[o.tipo] ?? o.tipo)} · {t(nomes.idiomas[o.idioma] ?? o.idioma)}</dd>
            <dt>{t('Exemplares')}</dt><dd>{o.disponiveis ? t('{0} de {1} na estante', { 0: o.disponiveis, 1: o.exemplares }) : o.exemplares ? t('todos emprestados') : t('só versão digital (para estudantes e docentes no portal)')}</dd>
            {o.localizacoes?.length > 0 && <><dt>{t('Onde está')}</dt><dd>{o.localizacoes.join('; ')}</dd></>}
            {o.assuntos?.length > 0 && <><dt>{t('Assuntos')}</dt><dd>{o.assuntos.join(' · ')}</dd></>}
          </dl>
          {o.resumo && <p style={{ whiteSpace: 'pre-wrap' }}>{o.resumo}</p>}
          <button type="button" className={`${ed.botao} ${escolhido ? ed.botaoContorno : ''}`} onClick={alternar}>{escolhido ? <><FaCheck /> {t('Na lista da visita')}</> : t('Consultar na minha visita')}</button>
        </div>
      </div>
    </div>
  )
}

// ---------- marcar visita (quatro passos) ----------

const PASSOS = [t('Livros'), t('Dia e hora'), t('Os seus dados'), t('Confirmar')]
const VAZIO = { tipo: '', nome: '', documento: '', instituicao: '', email: '', contacto: '', pessoas: 1, motivo: '', website: '' }
const TIPOS = [['estudante', t('Estudante')], ['docente', t('Docente ou formador')], ['investigador', t('Investigador')], ['outro', t('Outro')]]

function MarcarVisita({ escolhidos, setEscolhidos, irCatalogo, verPedido }) {
  const [passo, setPasso] = useState(0)
  const [outros, setOutros] = useState([]) // títulos escritos (livros que não estão no catálogo)
  const [novoTitulo, setNovoTitulo] = useState('')
  const [data, setData] = useState('')
  const [hora, setHora] = useState('')
  const [form, setForm] = useState(VAZIO)
  const [prova, setProva] = useState(null)
  const [tentativas, setTentativas] = useState(0)
  const [erro, setErro] = useState('')
  const [aEnviar, setAEnviar] = useState(false)
  const [feito, setFeito] = useState(null)
  const [credencial, setCredencial] = useState(null)
  const [achado, setAchado] = useState(null) // a última visita com este BI (o telefone e o e-mail escondidos)
  const mudar = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  // com o BI escrito, procura a última visita e preenche o nome, a instituição e quem é (se ainda estão vazios)
  useEffect(() => {
    const doc = form.documento.trim()
    if (doc.length < 6) return undefined
    const tm = setTimeout(() => {
      api(`/visitante?documento=${encodeURIComponent(doc)}`).then((v) => {
        setAchado(v.encontrado ? { ...v, doc } : null)
        if (v.encontrado) setForm((f) => ({ ...f, nome: f.nome || v.nome, instituicao: f.instituicao || v.instituicao, tipo: f.tipo || v.tipo }))
      }).catch(() => setAchado(null))
    }, 500)
    return () => clearTimeout(tm)
  }, [form.documento])
  const conhecido = achado && achado.doc === form.documento.trim() ? achado : null
  const credencialOk = form.tipo !== 'estudante' || Boolean(credencial)
  const dadosOk = Boolean(form.tipo) && credencialOk && form.nome.trim().length >= 3 && form.documento.trim().length >= 5 && form.contacto.trim().length >= 9 && form.motivo.trim().length >= 3
  const pode = [true, Boolean(data && hora), dadosOk, true]

  async function enviar() {
    setErro('')
    setAEnviar(true)
    try {
      const livros = [...escolhidos.map((o) => ({ obraId: o.id })), ...outros.map((titulo) => ({ titulo }))]
      const corpo = { ...form, pessoas: Number(form.pessoas), data, hora, livros, prova }
      let body
      if (credencial) {
        // com a credencial, vai em formulário: os livros e a prova seguem em texto JSON
        body = new FormData()
        for (const [k, v] of Object.entries(corpo)) body.append(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? ''))
        body.append('ficheiro', credencial)
      } else body = JSON.stringify(corpo)
      setFeito(await api('/agendamentos', { method: 'POST', body }))
      setEscolhidos([])
    } catch (falha) {
      setErro(falha.estado ? t(falha.message) : t('Não foi possível enviar agora. Tente de novo.'))
      setTentativas((n) => n + 1)
    } finally { setAEnviar(false) }
  }

  if (feito) {
    return (
      <div className={s.cartao} style={{ textAlign: 'center', maxWidth: 640, margin: '0 auto' }} role="status">
        <span className={formulario.sucessoIcone}><FaCheck /></span>
        <h3>{t('Pedido enviado')}</h3>
        {feito.codigo ? <>
          <p className={s.ajuda}>{t('A biblioteca verifica os livros e o Comandante da Escola decide. Guarde o código do pedido:')}</p>
          <div className={s.codigo}>{feito.codigo}</div>
          <p className={s.ajuda}>{dataLonga(feito.data)} · {feito.hora} · {t('{0} pessoa(s)', { 0: feito.pessoas })}</p>
          <button type="button" className={ed.botao} onClick={() => verPedido(feito.codigo)}>{t('Acompanhar o pedido')}</button>
        </> : <p>{t('Obrigado.')}</p>}
      </div>
    )
  }
  return (
    <>
      <div className={s.passos} role="list">
        {PASSOS.map((p, i) => (
          <button key={p} type="button" role="listitem" className={`${s.passo} ${i < passo ? s.feito : ''} ${i === passo ? s.atual : ''}`} onClick={() => i <= passo || pode.slice(0, i).every(Boolean) ? setPasso(i) : null} aria-current={i === passo ? 'step' : undefined}>
            <i>{i < passo ? <FaCheck /> : i + 1}</i>{p}
          </button>
        ))}
      </div>
      <div className={s.cartao}>
        {passo === 0 && (
          <>
            <h3>{t('Que livros quer consultar?')}</h3>
            <p className={s.ajuda}>{t('Escolha no catálogo («Consultar na minha visita») ou escreva o título. A biblioteca verifica se os tem. Pode também visitar sem livros.')}</p>
            {escolhidos.map((o) => <div key={o.id} className={s.escolhido}><div className={s.mini}><Capa o={o} /></div><div><b>{o.titulo}</b><br /><small>{o.autores.slice(0, 2).join('; ')}</small></div><button type="button" onClick={() => setEscolhidos((l) => l.filter((x) => x.id !== o.id))} aria-label={t('Tirar')}>×</button></div>)}
            {outros.map((x) => <div key={x} className={s.escolhido}><div><b>{x}</b><br /><small>{t('escrito por si')}</small></div><button type="button" onClick={() => setOutros((l) => l.filter((y) => y !== x))} aria-label={t('Tirar')}>×</button></div>)}
            <div className={s.procura} style={{ marginTop: 12 }}>
              <input value={novoTitulo} onChange={(e) => setNovoTitulo(e.target.value)} placeholder={t('Título de um livro que não encontrou no catálogo')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (novoTitulo.trim().length > 1 && escolhidos.length + outros.length < 10) { setOutros([...outros, novoTitulo.trim()]); setNovoTitulo('') } } }} />
              <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} disabled={novoTitulo.trim().length < 2 || escolhidos.length + outros.length >= 10} onClick={() => { setOutros([...outros, novoTitulo.trim()]); setNovoTitulo('') }}>{t('Juntar')}</button>
              <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} onClick={irCatalogo}>{t('Procurar no catálogo')}</button>
            </div>
          </>
        )}
        {passo === 1 && <DiaHora data={data} hora={hora} pessoas={Number(form.pessoas) || 1} escolher={(d2, h) => { setData(d2); setHora(h) }} mudarPessoas={(n) => setForm({ ...form, pessoas: n })} />}
        {passo === 2 && (
          <>
            <h3>{t('Os seus dados')}</h3>
            <p className={s.ajuda}>{t('Servem só para esta visita (Lei n.º 22/11). Traga o documento no dia. Se já nos visitou, escreva o BI: preenchemos o resto.')}</p>
            <div className={formulario.campos}>
              <label className={formulario.campo}><span>{t('BI ou passaporte')}</span><input name="documento" value={form.documento} onChange={mudar} autoComplete="off" /></label>
              <label className={formulario.campo}><span>{t('Quem é')}</span><select name="tipo" value={form.tipo} onChange={mudar}><option value="">{t('— escolha —')}</option>{TIPOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              {conhecido && <p className={`${s.ajuda} ${s.conhecido}`} role="status">{t('Já nos visitou: preenchemos o nome e a instituição.')}{conhecido.contacto && ` ${t('Telefone da última visita: {0}', { 0: conhecido.contacto })}`}{conhecido.email && ` · ${conhecido.email}`}</p>}
              <label className={formulario.campo}><span>{t('Nome completo')}</span><input name="nome" value={form.nome} onChange={mudar} autoComplete="name" /></label>
              <label className={formulario.campo}><span>{t('Telefone')}</span><input type="tel" name="contacto" value={form.contacto} onChange={mudar} autoComplete="tel" /></label>
              <label className={formulario.campo}><span>{t('E-mail')} <em>({t('opcional')})</em></span><input type="email" name="email" value={form.email} onChange={mudar} autoComplete="email" /></label>
              <label className={formulario.campo}><span>{t('Instituição')} {form.tipo === 'estudante' ? '' : <em>({t('opcional')})</em>}</span><input name="instituicao" value={form.instituicao} onChange={mudar} /></label>
              {form.tipo === 'estudante' && (
                <label className={formulario.campo}><span>{t('Credencial da instituição')} <em>({t('PDF ou fotografia, até 8 MB')})</em></span><input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={(e) => setCredencial(e.target.files?.[0] ?? null)} /></label>
              )}
            </div>
            {form.tipo === 'estudante' && <p className={s.ajuda}>{t('Os estudantes enviam a credencial (ou guia) da sua instituição: a biblioteca envia-a ao Comandante com o pedido.')}{credencial && <> · <b>{credencial.name}</b></>}</p>}
            <label className={`${formulario.campo} ${formulario.campoMensagem}`}><span>{t('Motivo da visita')}</span><textarea name="motivo" rows={3} value={form.motivo} onChange={mudar} placeholder={t('Ex.: pesquisa para a tese sobre segurança marítima')} /></label>
            <input type="text" name="website" value={form.website} onChange={mudar} tabIndex={-1} autoComplete="off" aria-hidden="true" className={formulario.escondido} />
          </>
        )}
        {passo === 3 && (
          <>
            <h3>{t('Confirmar o pedido')}</h3>
            <dl className={s.resumoVisita}>
              <dt>{t('Quando')}</dt><dd>{dataLonga(data)} · {hora}</dd>
              <dt>{t('Pessoas')}</dt><dd>{form.pessoas}</dd>
              <dt>{t('Quem')}</dt><dd>{form.nome} · {form.documento}{form.instituicao && ` · ${form.instituicao}`} · {TIPOS.find(([k]) => k === form.tipo)?.[1]}</dd>
              {credencial && <><dt>{t('Credencial')}</dt><dd>{credencial.name}</dd></>}
              <dt>{t('Contacto')}</dt><dd>{form.contacto}{form.email && ` · ${form.email}`}</dd>
              <dt>{t('Livros')}</dt><dd>{[...escolhidos.map((o) => o.titulo), ...outros].join('; ') || t('nenhum (visita à sala de leitura)')}</dd>
              <dt>{t('Motivo')}</dt><dd>{form.motivo}</dd>
            </dl>
            <NaoSouRobo api={(c) => api(c)} aoMudar={setProva} renovar={tentativas} />
            {erro && <p className={formulario.erro} role="alert">{erro}</p>}
          </>
        )}
        <div className={s.navegar}>
          {passo > 0 ? <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} onClick={() => setPasso(passo - 1)}>{t('Voltar')}</button> : <span />}
          {passo < 3
            ? <button type="button" className={ed.botao} disabled={!pode[passo]} onClick={() => setPasso(passo + 1)}>{t('Continuar')}</button>
            : <button type="button" className={ed.botao} disabled={aEnviar || prova === null} onClick={enviar}>{aEnviar ? t('A enviar…') : t('Pedir a visita')}</button>}
        </div>
      </div>
    </>
  )
}

// o calendário do mês (dias com lugares) e as horas em cartões, com os lugares livres
function DiaHora({ data, hora, pessoas, escolher, mudarPessoas }) {
  const hoje = new Date()
  const [mes, setMes] = useState(() => (data ? data.slice(0, 7) : iso(hoje).slice(0, 7)))
  const [dias, setDias] = useState(null)
  const [disp, setDisp] = useState(null)
  // o mês corrente sem dias livres (fim do mês): passa sozinho para o seguinte, uma vez
  const [saltou, setSaltou] = useState(false)
  useEffect(() => {
    api(`/mes?mes=${mes}`).then((r) => {
      setDias(r)
      if (!saltou && !data && r.dias.every((x) => x.fechado || !x.horas)) {
        setSaltou(true)
        const [a2, m2] = mes.split('-').map(Number)
        setMes(iso(new Date(a2, m2, 1)).slice(0, 7))
      }
    }).catch(() => setDias({ dias: [] }))
  }, [mes]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data) api(`/disponibilidade?data=${data}`).then(setDisp).catch(() => {}) }, [data])
  const [a, m] = mes.split('-').map(Number)
  const primeiro = (new Date(a, m - 1, 1).getDay() + 6) % 7 // segunda = 0
  const mover = (n) => { const d = new Date(a, m - 1 + n, 1); setMes(iso(d).slice(0, 7)) }
  const nomeMes = new Date(a, m - 1, 1).toLocaleDateString(localAtual(), { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase())
  return (
    <>
      <h3>{t('Escolha o dia e a hora')}</h3>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '6px 0 14px' }}>
        <label htmlFor="v-pessoas" style={{ fontWeight: 600 }}>{t('Quantas pessoas')}</label>
        <input id="v-pessoas" type="number" min={1} max={30} value={pessoas} onChange={(e) => mudarPessoas(e.target.value)} style={{ width: 80, padding: 8, border: '1px solid #d9d1c5', borderRadius: 8 }} />
      </div>
      <div className={s.mes}>
        <button type="button" onClick={() => mover(-1)} disabled={mes <= iso(hoje).slice(0, 7)} aria-label={t('Mês anterior')}>‹</button>
        <b>{nomeMes}</b>
        <button type="button" onClick={() => mover(1)} aria-label={t('Mês seguinte')}>›</button>
      </div>
      <div className={s.calendario}>
        {DIAS_SEMANA.map(([, n]) => <div key={n} className={s.semana}>{n.slice(0, 3)}</div>)}
        {Array.from({ length: primeiro }, (_, i) => <span key={`v${i}`} />)}
        {(dias?.dias ?? []).map((x) => {
          const fechado = x.fechado || !x.horas
          return (
            <button key={x.data} type="button" disabled={fechado} title={fechado ? t(x.motivo || 'Fechada') : t('{0} lugares livres no dia', { 0: x.livres })}
              className={`${s.dia} ${x.data === data ? s.escolhido : ''} ${!fechado && x.livres < x.lotacao * x.horas * 0.3 ? s.poucos : ''}`} onClick={() => escolher(x.data, '')}>
              {Number(x.data.slice(8))}<small>{fechado ? '—' : t('livre')}</small>
            </button>
          )
        })}
      </div>
      {data && (
        <>
          <p className={s.ajuda} style={{ marginTop: 18 }}><b>{dataLonga(data)}</b>{disp?.nota && ` · ${disp.nota}`}</p>
          {!disp ? <p className={s.ajuda}>{t('A ver as horas…')}</p> : disp.fechado ? <p className={formulario.erro}>{t(disp.motivo)}</p> : disp.horas.length === 0 ? <p className={s.ajuda}>{t('Já não há horas neste dia.')}</p> : (
            <div className={s.horas}>
              {disp.horas.map((h) => (
                <button key={h.hora} type="button" className={`${s.hora} ${hora === h.hora ? s.escolhida : ''}`} disabled={h.livres < pessoas} onClick={() => escolher(data, h.hora)}>
                  <span className={s.marca}>{hora === h.hora ? '✓' : ''}</span>
                  <span>{t('Hora')}</span>
                  <b>{h.hora}</b>
                  <span>{h.livres ? t('{0} de {1} lugares livres', { 0: h.livres, 1: disp.lotacao }) : t('esgotada')}</span>
                  <div className={s.lotacao}><i style={{ width: `${(h.livres / disp.lotacao) * 100}%` }} /></div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  )
}

// ---------- o meu pedido ----------

function MeuPedido({ codigoInicial }) {
  const [codigo, setCodigo] = useState(codigoInicial)
  const [c, setC] = useState(null)
  const consultar = useCallback((x) => api(`/agendamentos/${encodeURIComponent(String(x).trim())}`).then(setC).catch((e) => setC({ erro: e.message })), [])
  useEffect(() => { if (codigoInicial) consultar(codigoInicial) }, [codigoInicial, consultar])
  const cancelar = () => api(`/agendamentos/${encodeURIComponent(c.codigo)}/cancelar`, { method: 'POST' }).then(setC).catch((e) => setC({ ...c, erro: e.message }))
  return (
    <div className={s.cartao} style={{ maxWidth: 640, margin: '0 auto' }}>
      <h3>{t('Acompanhar o pedido')}</h3>
      <form className={s.procura} onSubmit={(e) => { e.preventDefault(); consultar(codigo) }}>
        <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} maxLength={8} placeholder={t('Código do pedido')} style={{ letterSpacing: 4, fontWeight: 700 }} aria-label={t('Código do pedido')} />
        <button type="submit" className={ed.botao}>{t('Consultar')}</button>
      </form>
      {c?.erro && <p className={formulario.erro} role="alert">{t(c.erro)}</p>}
      {c?.codigo && (
        <dl className={s.resumoVisita}>
          <dt>{t('Estado')}</dt><dd>{t(c.estadoTexto)}</dd>
          <dt>{t('Quando')}</dt><dd>{dataLonga(c.data)} · {c.hora} · {t('{0} pessoa(s)', { 0: c.pessoas })}</dd>
          {c.livros?.length > 0 && <><dt>{t('Livros')}</dt><dd>{c.livros.join('; ')}</dd></>}
          {c.resposta && <><dt>{t('Resposta')}</dt><dd>{c.resposta}</dd></>}
        </dl>
      )}
      {c?.codigo && ['pendente', 'encaminhado', 'confirmado'].includes(c.estado) && <button type="button" className={`${ed.botao} ${ed.botaoContorno}`} onClick={cancelar}>{t('Cancelar a visita')}</button>}
    </div>
  )
}

function Horario({ espaco }) {
  return (
    <div className={s.catalogo} style={{ gridTemplateColumns: '1fr 1fr' }}>
      <div className={s.cartao}>
        <h3>{t('Horário')}</h3>
        <p className={s.ajuda}>{textoEstado(espaco.estado)}</p>
        <table className={s.semanaHorario}><tbody>{DIAS_SEMANA.map(([d, n]) => <tr key={d}><th>{n}</th><td>{periodos(espaco.horario.semana?.[d])}</td></tr>)}</tbody></table>
        {espaco.horario.nota && <p className={s.ajuda} style={{ marginTop: 12 }}>{espaco.horario.nota}</p>}
      </div>
      <div className={s.cartao}>
        <h3>{t('Salas de leitura')}</h3>
        {espaco.salas.length === 0 ? <p className={s.ajuda}>—</p> : espaco.salas.map((x) => (
          <div key={x.id} className={s.escolhido}><div><b>{x.nome}</b><br /><small>{t('{0} lugares', { 0: x.lugares })} · {textoEstado(x.estado)}</small></div>{x.estado.aberto && <span className={`${s.selo} ${x.livres ? s.livre : s.ocupado}`} style={{ marginLeft: 'auto' }}>{t('{0} livre(s)', { 0: x.livres })}</span>}</div>
        ))}
      </div>
    </div>
  )
}
