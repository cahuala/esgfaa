import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { useSessao } from './sessaoContexto'
import { COLECOES, PAGINAS } from './esquemas'
import Brasao from '../assets/Logo-ecra.webp'
import Sede from '../assets/Escola De Guerra-ecra.webp'
import { outraLingua, t as tx } from '../i18n/linguas'
import SeletorLinguaPainel from '../i18n/SeletorLinguaPainel'
import { api, comSessao, fila } from './api'
import EstadoLigacao from '../components/EstadoLigacao/EstadoLigacao'
import { API_URL } from '../conteudo/api'
import { ouvirTempoReal } from '../utils/tempoReal'
import AvatarConta from './componentes/AvatarConta'
import JanelaAvisosAparelho from './componentes/AvisosAparelho'
import AvisoPrivacidade from '../components/AvisoPrivacidade'
import { useAnoTrabalho } from './anoTrabalho'
import { nomeDoSistema, useSistema } from './sistema'
import { daEquipa } from './paginas/revista/comum'
import PesquisaGlobal from './componentes/PesquisaGlobal'

const SITE = import.meta.env.BASE_URL

// o Color Admin destaca o item ativo pela classe "active" no menu-item
function ItemMenu({ para, icone, texto, fim, contador = 0 }) {
  const ativo = useMatch({ path: para, end: Boolean(fim) })
  return (
    <div className={`menu-item ${ativo ? 'active' : ''}`}>
      <NavLink to={para} end={fim} className="menu-link">
        <div className="menu-icon"><i className={`fa ${icone}`} /></div>
        <div className="menu-text">{texto}</div>
        {contador > 0 && <div className="menu-badge"><span className="badge bg-danger">{contador}</span></div>}
      </NavLink>
    </div>
  )
}

// um grupo do menu, como no Color Admin («has-sub»): abre e fecha ao clicar e fica aberto quando se está numa das
// suas páginas; mostra a soma dos contadores. itens: [{ para, icone, texto, fim, contador, ver, itens }] (os que
// têm ver === false não aparecem; um item com «itens» é um subgrupo). Sem itens visíveis, o grupo não aparece.
const dentro = (pathname, i) => (i.itens ? i.itens.some((x) => dentro(pathname, x)) : i.fim ? pathname === i.para : pathname === i.para || pathname.startsWith(`${i.para}/`))
const visiveis = (itens) => itens.filter((i) => i.ver !== false && (!i.itens || visiveis(i.itens).length))
const somaContadores = (itens) => itens.reduce((s, i) => s + (i.itens ? somaContadores(visiveis(i.itens)) : i.contador || 0), 0)
// o que cada função mais usa: aparece em «A minha função», no cimo do menu
const ATALHOS = {
  secretaria: [
    { para: '/academico/matriculas', icone: 'fa-user-plus', texto: 'Matrículas', ver: 'academico.ver' },
    { para: '/academico/turmas', icone: 'fa-users', texto: 'Turmas', ver: 'academico.ver' },
    { para: '/academico/pautas', icone: 'fa-table', texto: 'Pautas', ver: 'academico.ver' },
    { para: '/academico/documentos', icone: 'fa-print', texto: 'Emitir documentos', ver: 'academico.ver' },
    { para: '/academico/pedidos', icone: 'fa-file-signature', texto: 'Pedidos de documentos', ver: 'academico.ver' },
  ],
  director_ensino: [
    { para: '/academico/alocacao', icone: 'fa-chalkboard-teacher', texto: 'Docentes nas cadeiras', ver: 'academico.ver' },
    { para: '/academico/pautas', icone: 'fa-table', texto: 'Pautas', ver: 'academico.ver' },
    { para: '/academico/indicadores', icone: 'fa-chart-pie', texto: 'Indicadores académicos', ver: 'academico.ver' },
    { para: '/academico/calendario', icone: 'fa-calendar-alt', texto: 'Calendário académico', ver: 'academico.ver' },
  ],
  gabinete_ensino: [
    { para: '/academico/turmas', icone: 'fa-users', texto: 'Turmas', ver: 'academico.ver' },
    { para: '/academico/alocacao', icone: 'fa-chalkboard-teacher', texto: 'Docentes nas cadeiras', ver: 'academico.ver' },
    { para: '/academico/calendario', icone: 'fa-calendar-alt', texto: 'Calendário académico', ver: 'academico.ver' },
    { para: '/academico/pautas', icone: 'fa-table', texto: 'Pautas', ver: 'academico.ver' },
  ],
  area_cientifica: [
    { para: '/academico/pautas', icone: 'fa-table', texto: 'Pautas', ver: 'academico.ver' },
    { para: '/academico/indicadores', icone: 'fa-chart-pie', texto: 'Indicadores académicos', ver: 'academico.ver' },
  ],
  director_curso: [
    { para: '/academico/turmas', icone: 'fa-users', texto: 'Turmas', ver: 'academico.ver' },
    { para: '/academico/pautas', icone: 'fa-table', texto: 'Pautas', ver: 'academico.ver' },
    { para: '/academico/indicadores', icone: 'fa-chart-pie', texto: 'Indicadores académicos', ver: 'academico.ver' },
  ],
  bibliotecario: [
    { para: '/biblioteca/emprestimos', icone: 'fa-hand-holding', texto: 'Empréstimos', ver: 'biblioteca.ver' },
    { para: '/biblioteca', icone: 'fa-book', texto: 'Catálogo', ver: 'biblioteca.ver' },
    { para: '/biblioteca/visitas', icone: 'fa-calendar-check', texto: 'Visitas marcadas', ver: 'biblioteca.ver' },
    { para: '/biblioteca/salas', icone: 'fa-book-reader', texto: 'Salas de leitura', ver: 'biblioteca.ver' },
    { para: '/biblioteca/leitores', icone: 'fa-id-card', texto: 'Leitores', ver: 'biblioteca.ver' },
  ],
  editor_chefe: [
    { para: '/colecao/noticias', icone: 'fa-newspaper', texto: 'Notícias', ver: 'noticias.ver' },
    { para: '/colecao/eventos', icone: 'fa-calendar', texto: 'Eventos', ver: 'eventos.ver' },
    { para: '/comentarios', icone: 'fa-comments', texto: 'Comentários', ver: 'comentarios.ver' },
    { para: '/mensagens-site', icone: 'fa-envelope-open-text', texto: 'Mensagens do site', ver: 'contactos.ver' },
  ],
  redator: [
    { para: '/colecao/noticias', icone: 'fa-newspaper', texto: 'Notícias', ver: 'noticias.ver' },
    { para: '/colecao/eventos', icone: 'fa-calendar', texto: 'Eventos', ver: 'eventos.ver' },
  ],
  administrador: [
    { para: '/utilizadores', icone: 'fa-users-cog', texto: 'Utilizadores', ver: 'utilizadores.ver' },
    { para: '/monitorizacao', icone: 'fa-heart-pulse', texto: 'Monitorização', ver: 'seguranca.ver' },
    { para: '/copias-seguranca', icone: 'fa-database', texto: 'Cópias de segurança', ver: 'seguranca.gerir' },
    { para: '/correio', icone: 'fa-envelope', texto: 'Correio', ver: 'seguranca.gerir' },
    { para: '/atividades', icone: 'fa-shield-alt', texto: 'Registo de actividades', ver: 'atividades.ver' },
  ],
}

function GrupoMenu({ icone, texto, itens, aoAbrir }) {
  const { pathname } = useLocation()
  const lista = visiveis(itens)
  const ativo = lista.some((i) => dentro(pathname, i))
  const [aberto, setAberto] = useState(ativo)
  const [vistoEm, setVistoEm] = useState(pathname)
  // ao chegar a uma página do grupo (por um atalho ou pela pesquisa), o grupo abre-se
  if (vistoEm !== pathname) { setVistoEm(pathname); if (ativo && !aberto) setAberto(true) }
  if (!lista.length) return null
  const total = somaContadores(lista)
  return (
    <div className={`menu-item has-sub ${aberto ? 'expand' : ''} ${ativo ? 'active' : ''}`}>
      <button type="button" className="menu-link w-100 border-0 bg-transparent text-start" aria-expanded={aberto} onClick={() => { setAberto(!aberto); aoAbrir?.() }}>
        {icone && <div className="menu-icon"><i className={`fa ${icone}`} /></div>}
        <div className="menu-text">{texto}</div>
        {total > 0 && !aberto && <div className="menu-badge"><span className="badge bg-danger">{total}</span></div>}
        <div className="menu-caret" />
      </button>
      <div className="menu-submenu" style={{ display: aberto ? 'block' : 'none' }}>
        {lista.map((i) => (i.itens
          ? <GrupoMenu key={i.texto} texto={i.texto} itens={i.itens} />
          : <ItemMenu key={i.para + i.texto} para={i.para} icone={i.icone} texto={i.texto} fim={i.fim} contador={i.contador} />))}
      </div>
    </div>
  )
}

// o ano lectivo em que se está a trabalhar (todas as páginas da Administração Escolar seguem-no)
// o ano lectivo com que se trabalha (da conta; por omissão o actual): escolhe-se aqui, no menu, qualquer um dos anos
// configurados; fica guardado na conta (vale em qualquer computador) e todas as páginas o seguem
function SeletorAnoTrabalho() {
  const { ano, anos, actual, mudar } = useAnoTrabalho()
  const [aMudar, setAMudarLocal] = useState(false)
  const navegar = useNavigate()
  const { pathname } = useLocation()
  // numa turma, cadeira ou documento de um ano, ao mudar de ano vai-se para a lista dessa secção no ano escolhido
  const listaDaSeccao = () => {
    if (/^\/academico\/cadeiras\/\d+/.test(pathname)) return '/academico/lancar-notas'
    if (/^\/academico\/turmas\/\d+/.test(pathname)) return /pauta/.test(pathname) ? '/academico/pautas' : '/academico/turmas'
    if (/^\/academico\/documentos\/(turma|cadeira|estudante|conta)\//.test(pathname)) return '/academico/documentos'
    return null
  }
  // o ecrã «A carregar o ano lectivo…» cobre a página enquanto se muda (o Layout ouve este aviso)
  const setAMudar = (v, novo) => { setAMudarLocal(v); window.dispatchEvent(new CustomEvent('esg-ano-a-mudar', { detail: v ? novo : null })) }
  if (!anos.length) return null
  return (
    <div className="menu-item px-3 pb-2 small text-white-50">
      <label htmlFor="ano-trabalho" className="d-block mb-1"><i className="fa fa-calendar-alt me-1" />{tx('Ano lectivo')}</label>
      <select id="ano-trabalho" className="form-select form-select-sm" value={ano} disabled={aMudar}
        onChange={async (e) => { const novo = e.target.value; setAMudar(true, novo); try { await mudar(novo); const ir = listaDaSeccao(); if (ir) navegar(ir); await new Promise((r) => setTimeout(r, 350)) } finally { setAMudar(false) } }}>
        {[...anos].sort((a, b) => b.id.localeCompare(a.id)).map((a) => <option key={a.id} value={a.id}>{a.id}{a.id === actual ? ` (${tx('actual')})` : ''}{a.fechado ? ` — ${tx('fechado')}` : ''}</option>)}
      </select>
    </div>
  )
}

// aviso de privacidade na primeira entrada no painel
const obterPrivacidade = () => api('/eu/privacidade')
const aceitarPrivacidade = () => api('/eu/privacidade', { metodo: 'POST' })

function Layout({ children }) {
  const { utilizador, pode, sair } = useSessao()
  const sistema = useSistema(utilizador?.sistema ?? '')
  // ao mudar o ano lectivo: o ecrã de processamento e, no fim, a página refeita (todos os dados do ano escolhido)
  const { ano: anoTrabalho, anos: anosLetivosLista } = useAnoTrabalho()
  // num ano lectivo fechado (os anteriores ao actual): só se consultam os dados e se imprimem documentos
  const anoFechado = anosLetivosLista.find((a) => a.id === anoTrabalho)?.fechado
  const [anoAMudar, setAnoAMudar] = useState(null)
  useEffect(() => {
    const ouvir = (e) => setAnoAMudar(e.detail)
    window.addEventListener('esg-ano-a-mudar', ouvir)
    return () => window.removeEventListener('esg-ano-a-mudar', ouvir)
  }, [])
  const { pathname } = useLocation()
  // os menus guardam o endereço em que foram abertos: ao mudar de página ficam fechados
  const [menuMovelEm, setMenuMovelEm] = useState(null)
  const [menuUtilizadorEm, setMenuUtilizadorEm] = useState(null)
  const menuMovel = menuMovelEm === pathname
  const menuUtilizador = menuUtilizadorEm === pathname
  const setMenuMovel = (aberto) => setMenuMovelEm(aberto ? pathname : null)
  const setMenuUtilizador = (aberto) => setMenuUtilizadorEm(aberto ? pathname : null)
  const [minimizado, setMinimizado] = useState(false)
  const menuRef = useRef(null)

  // fecha o menu do utilizador ao clicar fora ou com Esc
  useEffect(() => {
    if (!menuUtilizador) return
    const fora = (e) => { if (!menuRef.current?.contains(e.target)) setMenuUtilizadorEm(null) }
    const esc = (e) => { if (e.key === 'Escape') setMenuUtilizadorEm(null) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [menuUtilizador])
  // mensagens novas do formulário de contacto (contador no menu)
  const [contactosNovos, setContactosNovos] = useState(0)
  const verContactos = pode('contactos.ver')
  useEffect(() => {
    if (!verContactos) return undefined
    const contar = () => api('/contactos/novas').then((r) => setContactosNovos(r.novas)).catch(() => {})
    contar()
    const id = setInterval(contar, 120_000)
    window.addEventListener('esg-contactos', contar)
    return () => { clearInterval(id); window.removeEventListener('esg-contactos', contar) }
  }, [verContactos])
  // o que espera por decisão na gestão académica (provas por imprimir, alterações de notas, docentes por verificar)
  const [pendentes, setPendentes] = useState({})
  const verAcademico = pode('academico.ver')
  useEffect(() => {
    if (!verAcademico) return undefined
    const contar = () => api('/academico/pendentes').then(setPendentes).catch(() => {})
    contar()
    const id = setInterval(contar, 120_000)
    window.addEventListener('esg-pendentes', contar)
    return () => { clearInterval(id); window.removeEventListener('esg-pendentes', contar) }
  }, [verAcademico])
  // publicações à espera do Comandante (contador no menu)
  const [porAprovar, setPorAprovar] = useState(0)
  const aprova = pode('publicacoes.aprovar') || pode('utilizadores.aprovar') || pode('academico.conselho') || utilizador.delegacoes?.length > 0
  useEffect(() => {
    if (!aprova) return undefined
    const contar = () => api('/publicacoes/contagem').then((r) => setPorAprovar(r.pendentes)).catch(() => {})
    contar()
    const id = setInterval(contar, 120_000)
    window.addEventListener('esg-publicacoes', contar)
    return () => { clearInterval(id); window.removeEventListener('esg-publicacoes', contar) }
  }, [aprova])
  // comentários à espera da equipa de comunicação (1.º passo, antes do Comandante)
  const [comentariosPorRever, setComentariosPorRever] = useState(0)
  const revComentarios = pode('comentarios.aprovar')
  useEffect(() => {
    if (!revComentarios) return undefined
    const contar = () => api('/comentarios/contagem').then((r) => setComentariosPorRever(r.porRever)).catch(() => {})
    contar()
    const id = setInterval(contar, 120_000)
    window.addEventListener('esg-comentarios', contar)
    return () => { clearInterval(id); window.removeEventListener('esg-comentarios', contar) }
  }, [revComentarios])
  // pedidos de visita à biblioteca à espera de verificação (contador em «Visitas marcadas»)
  const [avisosAparelho, setAvisosAparelho] = useState(false)
  const [visitasPorVerificar, setVisitasPorVerificar] = useState(0)
  const verBiblioteca = pode('biblioteca.ver')
  useEffect(() => {
    if (!verBiblioteca) return undefined
    const contar = () => api('/biblioteca/agendamentos/contagem').then((r) => setVisitasPorVerificar(r.porVerificar)).catch(() => {})
    contar()
    const id = setInterval(contar, 120_000)
    window.addEventListener('esg-tempo-real', contar)
    return () => { clearInterval(id); window.removeEventListener('esg-tempo-real', contar) }
  }, [verBiblioteca])
  // avisos instantâneos: quando algo muda, os contadores e a página aberta voltam a pedir os dados
  useEffect(() => ouvirTempoReal(`${API_URL}/api/admin/eventos`, () => comSessao(), () => {
    for (const e of ['esg-contactos', 'esg-pendentes', 'esg-publicacoes', 'esg-comentarios', 'esg-tempo-real']) window.dispatchEvent(new Event(e))
  }), [])
  // os atalhos da função (o que cada papel mais usa no dia-a-dia), só os que a conta pode abrir
  const atalhos = (ATALHOS[utilizador.papel] ?? []).filter((a) => !a.ver || pode(a.ver)).map((a) => ({ ...a, contador: a.para === '/biblioteca/visitas' ? visitasPorVerificar : a.para === '/academico/pedidos' ? pendentes.pedidosDocumentos ?? 0 : undefined }))
  // com o menu minimizado, abrir um grupo volta a mostrar o menu inteiro (os submenus não cabem na barra estreita)
  const abrirMenu = () => { if (minimizado) setMinimizado(false) }


  return (
    <div
      id="app"
      style={{ '--esg-sede': `url("${Sede}")` }}
      className={`app app-header-fixed app-sidebar-fixed ${menuMovel ? 'app-sidebar-mobile-toggled' : ''} ${minimizado ? 'app-sidebar-minified' : ''}`}
    >
      {avisosAparelho && <JanelaAvisosAparelho api={api} onFechar={() => setAvisosAparelho(false)} />}
      {/* Cabeçalho */}
      <div id="header" className="app-header">
        <div className="navbar-header">
          <Link to="/" className="navbar-brand">
            <img src={Brasao} alt="" className="admin-brasao" />
            <span className="esg-cabecalho-titulo">
              <b>{tx(nomeDoSistema(sistema))}</b>
              <small>{sistema === 'revista' ? <>{tx('Edição Angola — Rússia')} · <span lang={outraLingua('', '').lang}>{outraLingua('Angola — Rússia', 'Ангола — Россия').texto}</span></> : tx('Escola Superior de Guerra')}</small>
            </span>
          </Link>
          <button type="button" className="navbar-mobile-toggler" onClick={() => setMenuMovel(!menuMovel)} aria-label={tx('Abrir menu')}>
            <span className="icon-bar" /><span className="icon-bar" /><span className="icon-bar" />
          </button>
        </div>

        <div className="navbar-nav">
          <PesquisaGlobal />
          <div className="navbar-item">
            <a href={SITE} target="_blank" rel="noreferrer" className="navbar-link icon" title={tx('Ver o site')}>
              <i className="fa fa-external-link-alt" />
            </a>
          </div>
          <SeletorLinguaPainel />
          <div ref={menuRef} className={`navbar-item navbar-user dropdown esg-menu-utilizador ${menuUtilizador ? 'show' : ''}`}>
            <button type="button" className="navbar-link dropdown-toggle d-flex align-items-center" aria-expanded={menuUtilizador} onClick={() => setMenuUtilizador(!menuUtilizador)}>
              <AvatarConta utilizador={utilizador} />
              <span>
                <span className="d-none d-md-inline fw-bold">{utilizador.nome}</span>
                <b className="caret" />
              </span>
            </button>
            {menuUtilizador && (
              <div className="dropdown-menu dropdown-menu-end show esg-menu-lista" data-bs-popper="static">
                <div className="esg-menu-cabecalho">
                  <AvatarConta utilizador={utilizador} className="admin-avatar admin-avatar-grande" />
                  <div>
                    <strong>{utilizador.nome}</strong>
                    <small>{utilizador.email}</small>
                    <span className="esg-menu-papel">{tx(utilizador.nomePapel)}</span>
                  </div>
                </div>
                <Link to="/perfil" className="dropdown-item"><i className="fa fa-user-circle fa-fw me-2" />{tx('O meu perfil')}</Link>
                <Link to="/perfil" className="dropdown-item"><i className="fa fa-key fa-fw me-2" />{tx('Alterar palavra-passe')}</Link>
                <button type="button" className="dropdown-item" onClick={() => { setMenuUtilizador(false); setAvisosAparelho(true) }}><i className="fa fa-bell fa-fw me-2" />{tx('Avisos neste aparelho')}</button>
                <a href={SITE} target="_blank" rel="noreferrer" className="dropdown-item"><i className="fa fa-globe fa-fw me-2" />{tx('Ver o site')}</a>
                {/* o painel usa o manual do Portal Académico (tem as partes da administração, da redação e da biblioteca) */}
                <a href={`${SITE}portal/manual/index.html`} target="_blank" rel="noreferrer" className="dropdown-item"><i className="fa fa-book fa-fw me-2" />{tx('Manual de utilização')}</a>
                <div className="dropdown-divider" />
                <button type="button" className="dropdown-item text-danger" onClick={sair}><i className="fa fa-sign-out-alt fa-fw me-2" />{tx('Sair')}</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Barra lateral */}
      <div id="sidebar" className="app-sidebar" data-bs-theme="dark">
        <div className="app-sidebar-content admin-sidebar-rolavel">
          <div className="menu">
            <div className="esg-marca">
              <img src={Brasao} alt={tx('Brasão da Escola Superior de Guerra')} className="esg-marca-brasao" />
              <div className="esg-marca-nome">{sistema === 'revista' ? tx('Revista da Escola Superior de Guerra') : tx('Escola Superior de Guerra')}</div>
              <div className="esg-marca-sub">{sistema === 'revista' ? tx('Redacção · Angola — Rússia') : tx('Forças Armadas Angolanas')}</div>
              <Link to="/perfil" className="esg-marca-utilizador">
                <AvatarConta utilizador={utilizador} className="admin-avatar admin-avatar-grande" />
                <span>
                  <strong>{utilizador.nome}</strong>
                  <small>{tx(utilizador.nomePapel)}</small>
                </span>
              </Link>
            </div>

            {/* no Sistema da Revista, o menu é só o da revista (a página inicial é o painel da revista) */}
            {/* no Sistema do Comandante: o que espera por ele em todos os sistemas e as ligações */}
            {sistema === 'comandante' && <>
              <div className="menu-header">{tx('Comandante')}</div>
              <ItemMenu para="/" fim icone="fa-chart-pie" texto={tx('Visão geral da Escola')} />
              <ItemMenu para="/decidir" icone="fa-stamp" texto={tx('Por decidir')} />
              <ItemMenu para="/estudantes" icone="fa-user-graduate" texto={tx('Estudantes')} />
              <ItemMenu para="/contas" icone="fa-users-cog" texto={tx('Utilizadores')} />
              <ItemMenu para="/actividade" icone="fa-history" texto={tx('Actividade')} />
              <div className="menu-header">{tx('Configuração')}</div>
              <ItemMenu para="/delegacoes" icone="fa-user-tie" texto={tx('O que decido e o que delego')} />
              <ItemMenu para="/ligacoes" icone="fa-plug" texto={tx('Ligações aos sistemas')} />
            </>}
            {sistema !== 'revista' && sistema !== 'comandante' && <>
              <div className="menu-header">{tx('Geral')}</div>
              <ItemMenu para="/" fim icone="fa-th-large" texto={tx('Painel')} />
              {aprova && <ItemMenu para="/publicacoes" icone="fa-stamp" texto={tx('Por aprovar')} contador={porAprovar} />}
              {aprova && pode('atividades.ver') && <ItemMenu para="/acontecimentos" icone="fa-bell" texto={tx('Acontecimentos importantes')} />}
              {/* o que esta função mais usa, logo em cima (o resto continua nos grupos abaixo) */}
              {atalhos.length > 0 && <>
                <div className="menu-header">{tx('A minha função')}</div>
                {atalhos.map((a) => <ItemMenu key={a.para} para={a.para} icone={a.icone} texto={tx(a.texto)} contador={a.contador} />)}
              </>}
            </>}
            {pode('estatisticas.ver') && <ItemMenu para="/estatisticas" icone="fa-chart-line" texto={tx('Estatísticas')} />}

            {/* o dia-a-dia da Administração Escolar: o ano lectivo e, em grupos, as turmas, as notas, os documentos */}
            {(pode('academico.ver') || pode('pessoal.ver')) && <div className="menu-header">{tx('Administração Escolar')}</div>}
            {(pode('academico.ver') || pode('pessoal.ver')) && <SeletorAnoTrabalho />}
            {pode('pessoal.ver') && <ItemMenu para="/pessoal/registo" icone="fa-id-card" texto={tx('Estudantes e docentes')} />}
            <GrupoMenu icone="fa-users" texto={tx('Turmas e matrículas')} aoAbrir={abrirMenu} itens={[
              { para: '/pessoal/registo', icone: 'fa-id-card', texto: tx('Fichas dos estudantes e docentes'), ver: pode('academico.ver') && !pode('pessoal.ver') },
              { para: '/academico/turmas', icone: 'fa-users', texto: tx('Turmas'), ver: pode('academico.ver') },
              { para: '/academico/matriculas', icone: 'fa-user-plus', texto: tx('Matrículas'), ver: pode('academico.ver') },
              { para: '/academico/lista-docentes', icone: 'fa-clipboard-list', texto: tx('Lista dos docentes do ano'), ver: pode('academico.ver') },
              { para: '/academico/alocacao', icone: 'fa-chalkboard-teacher', texto: tx('Docentes nas cadeiras'), ver: pode('academico.ver') },
            ]} />
            <GrupoMenu icone="fa-table" texto={tx('Notas e pautas')} aoAbrir={abrirMenu} itens={[
              { para: '/academico/lancar-notas', icone: 'fa-pen', texto: tx('Lançar notas'), ver: pode('academico.notas') },
              { para: '/academico/pautas', icone: 'fa-table', texto: tx('Pautas'), ver: pode('academico.ver') },
              { para: '/academico/alteracoes-notas', icone: 'fa-user-shield', texto: tx('Alterações de notas'), ver: pode('academico.ver'), contador: pode('academico.homologar') ? pendentes.alteracoesPendentes : 0 },
              { para: '/academico/provas-escritas', icone: 'fa-print', texto: tx('Provas para imprimir'), ver: pode('academico.ver'), contador: pode('academico.gerir') ? pendentes.provasPorImprimir : 0 },
            ]} />
            <GrupoMenu icone="fa-print" texto={tx('Documentos')} aoAbrir={abrirMenu} itens={[
              { para: '/academico/documentos', icone: 'fa-print', texto: tx('Emitir documentos'), ver: pode('academico.ver') },
              { para: '/academico/certificados', icone: 'fa-award', texto: tx('Certificados e diplomas'), ver: pode('academico.ver') },
              { para: '/academico/documentos/listas', icone: 'fa-list-ol', texto: tx('Listas'), ver: pode('academico.ver') },
              { para: '/academico/pedidos', icone: 'fa-file-signature', texto: tx('Pedidos de documentos'), ver: pode('academico.ver'), contador: pode('academico.gerir') ? pendentes.pedidosDocumentos ?? 0 : 0 },
            ]} />
            <GrupoMenu icone="fa-calendar-alt" texto={tx('Calendário e avisos')} aoAbrir={abrirMenu} itens={[
              { para: '/academico/calendario', icone: 'fa-calendar-alt', texto: tx('Calendário académico'), ver: pode('academico.ver') },
              { para: '/academico/avisos', icone: 'fa-bullhorn', texto: tx('Avisos do portal'), ver: pode('academico.ver') },
            ]} />
            <GrupoMenu icone="fa-chart-pie" texto={tx('Acompanhamento')} aoAbrir={abrirMenu} itens={[
              { para: '/academico/indicadores', icone: 'fa-chart-pie', texto: tx('Indicadores académicos'), ver: pode('academico.ver') },
              { para: '/academico/antigos-alunos', icone: 'fa-user-graduate', texto: tx('Antigos alunos'), ver: pode('academico.ver') },
              { para: '/academico/satisfacao', icone: 'fa-poll', texto: tx('Inquéritos de satisfação'), ver: pode('academico.ver') },
              { para: '/integridade', icone: 'fa-fingerprint', texto: tx('Integridade académica'), ver: pode('integridade.ver') },
            ]} />
            {/* o que se configura poucas vezes (e as ferramentas da instalação e do arquivo) */}
            <GrupoMenu icone="fa-cogs" texto={tx('Configuração do ensino')} aoAbrir={abrirMenu} itens={[
              { para: '/academico/anos-letivos', icone: 'fa-calendar-check', texto: tx('Anos lectivos e semestres'), ver: pode('academico.ver') },
              { para: '/academico/estrutura', icone: 'fa-sitemap', texto: tx('Cursos e departamentos'), ver: pode('academico.ver') },
              { para: '/academico/docentes', icone: 'fa-user-check', texto: tx('Verificar docentes'), ver: pode('academico.ver'), contador: pode('academico.homologar') ? pendentes.docentesPorVerificar : 0 },
              { texto: tx('Arquivo e instalação'), ver: pode('academico.ver'), itens: [
                { para: '/academico/arquivo', icone: 'fa-box-archive', texto: tx('Carregar arquivo e turmas'), ver: pode('academico.gerir') },
                { para: '/academico/docentes-horarios', icone: 'fa-user-tag', texto: tx('Docentes dos horários antigos'), ver: pode('academico.ver') },
                { para: '/academico/lti', icone: 'fa-plug', texto: tx('Ferramentas externas'), ver: pode('academico.ver') },
              ] },
            ]} />

            {(pode('paginas.ver') || pode('biblioteca.ver') || verContactos || pode('comentarios.ver') || pode('publicidade.ver') || Object.keys(COLECOES).some((chave) => pode(`${chave}.ver`))) && <div className="menu-header">{tx('Site e biblioteca')}</div>}
            <GrupoMenu icone="fa-newspaper" texto={tx('Conteúdos do site')} aoAbrir={abrirMenu} itens={[
              ...Object.entries(COLECOES).filter(([chave]) => chave !== 'publicidade').map(([chave, c]) => ({ para: `/colecao/${chave}`, icone: c.icone, texto: c.titulo, ver: pode(`${chave}.ver`) })),
              { texto: tx('Páginas do site'), ver: pode('paginas.ver'), itens: Object.entries(PAGINAS).map(([chave, p]) => ({ para: `/paginas/${chave}`, texto: p.titulo, fim: true })) },
              { para: '/traducoes-dados', icone: 'fa-language', texto: tx('Traduções dos dados'), ver: pode('paginas.editar') },
            ]} />
            <GrupoMenu icone="fa-comments" texto={tx('Interação e publicidade')} aoAbrir={abrirMenu} itens={[
              { para: '/mensagens-site', icone: 'fa-envelope-open-text', texto: tx('Mensagens do site'), ver: verContactos, contador: contactosNovos },
              { para: '/comentarios', icone: 'fa-comments', texto: tx('Comentários'), ver: pode('comentarios.ver'), contador: comentariosPorRever },
              { para: '/colecao/publicidade', icone: 'fa-bullhorn', texto: tx('Publicidade'), ver: pode('publicidade.ver') },
            ]} />
            {sistema === 'revista' && <>
              <div className="menu-header">{tx('Redacção')}</div>
              <ItemMenu para="/" fim icone="fa-columns" texto={tx('Painel editorial')} />
              {daEquipa(pode) && <ItemMenu para="/revista/textos" icone="fa-file-alt" texto={tx('Textos recebidos')} />}
              {pode('revista.avaliar') && <ItemMenu para="/revista/avaliacoes" icone="fa-clipboard-check" texto={tx('As minhas avaliações')} />}
              {daEquipa(pode) && <ItemMenu para="/revista/numeros" icone="fa-book-open" texto={tx('Números (montagem)')} />}
              <div className="menu-header">{tx('A revista')}</div>
              {daEquipa(pode) && <ItemMenu para="/revista/seccoes" icone="fa-layer-group" texto={tx('Secções')} />}
              {daEquipa(pode) && <ItemMenu para="/revista/configuracao" icone="fa-cog" texto={tx('Configuração e equipa')} />}
              <div className="menu-item"><a href={`${window.location.origin}/Revista`} target="_blank" rel="noopener noreferrer" className="menu-link"><div className="menu-icon"><i className="fa fa-external-link-alt" /></div><div className="menu-text">{tx('A revista no site')}</div></a></div>
            </>}
            {sistema !== 'revista' && <GrupoMenu icone="fa-newspaper" texto={tx('Revista')} aoAbrir={abrirMenu} itens={[
              { para: '/revista', icone: 'fa-home', texto: tx('Painel da revista'), fim: true, ver: pode('revista.ver') || pode('revista.avaliar') },
              { para: '/revista/textos', icone: 'fa-file-alt', texto: tx('Textos'), ver: daEquipa(pode) },
              { para: '/revista/avaliacoes', icone: 'fa-clipboard-check', texto: tx('As minhas avaliações'), ver: pode('revista.avaliar') },
              { para: '/revista/numeros', icone: 'fa-book-open', texto: tx('Números (montagem)'), ver: daEquipa(pode) },
              { para: '/revista/seccoes', icone: 'fa-layer-group', texto: tx('Secções'), ver: daEquipa(pode) },
              { para: '/revista/configuracao', icone: 'fa-cog', texto: tx('Configuração'), ver: daEquipa(pode) },
            ]} />}
            <GrupoMenu icone="fa-book" texto={tx('Biblioteca')} aoAbrir={abrirMenu} itens={[
              { para: '/biblioteca', icone: 'fa-book', texto: tx('Catálogo'), fim: true, ver: pode('biblioteca.ver') },
              { para: '/biblioteca/emprestimos', icone: 'fa-hand-holding', texto: tx('Empréstimos'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/salas', icone: 'fa-book-reader', texto: tx('Salas de leitura'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/estantes', icone: 'fa-th', texto: tx('Estantes e prateleiras'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/espaco', icone: 'fa-clock', texto: tx('Horário e planta'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/visitas', icone: 'fa-calendar-check', texto: tx('Visitas marcadas'), ver: pode('biblioteca.ver'), contador: visitasPorVerificar },
              { para: '/biblioteca/leitores', icone: 'fa-id-card', texto: tx('Leitores'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/sugestoes', icone: 'fa-lightbulb', texto: tx('Sugestões de aquisição'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/inventario', icone: 'fa-clipboard-check', texto: tx('Inventário'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/ofertas', icone: 'fa-gift', texto: tx('Ofertas de acervo'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/relatorios', icone: 'fa-chart-bar', texto: tx('Estatísticas'), ver: pode('biblioteca.ver') },
              { para: '/biblioteca/relatorios-imprimir', icone: 'fa-print', texto: tx('Relatórios para imprimir'), ver: pode('biblioteca.ver') },
            ]} />

            {(pode('utilizadores.ver') || pode('papeis.ver') || pode('papeis.gerir') || pode('atividades.ver') || pode('seguranca.ver')) && <div className="menu-header">{tx('Administração do sistema')}</div>}
            <GrupoMenu icone="fa-users-cog" texto={tx('Utilizadores e permissões')} aoAbrir={abrirMenu} itens={[
              { para: '/utilizadores', icone: 'fa-users-cog', texto: tx('Utilizadores'), ver: pode('utilizadores.ver') },
              { para: '/papeis', icone: 'fa-user-shield', texto: tx('Papéis e permissões'), ver: pode('papeis.ver') || pode('papeis.gerir') },
            ]} />
            <GrupoMenu icone="fa-shield-alt" texto={tx('Segurança')} aoAbrir={abrirMenu} itens={[
              { para: '/monitorizacao', icone: 'fa-heart-pulse', texto: tx('Monitorização'), ver: pode('seguranca.ver') },
              { para: '/seguranca', icone: 'fa-user-shield', texto: tx('Centro de segurança'), ver: pode('seguranca.ver') },
              { para: '/copias-seguranca', icone: 'fa-database', texto: tx('Cópias de segurança'), ver: pode('seguranca.gerir') },
              { para: '/correio', icone: 'fa-envelope', texto: tx('Correio'), ver: pode('seguranca.gerir') },
              { para: '/atividades', icone: 'fa-shield-alt', texto: tx('Registo de actividades'), ver: pode('atividades.ver') },
              { para: '/acontecimentos', icone: 'fa-bell', texto: tx('Acontecimentos importantes'), ver: !aprova && pode('atividades.ver') },
              { para: '/privacidade', icone: 'fa-user-lock', texto: tx('Pedidos sobre dados pessoais'), ver: pode('atividades.ver') },
            ]} />

            <div className="menu-divider" />
            <div className="menu-item d-flex">
              <button type="button" className="app-sidebar-minify-btn ms-auto border-0" onClick={() => setMinimizado(!minimizado)} aria-label={tx('Minimizar menu')}>
                <i className="fa fa-angle-double-left" />
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="app-sidebar-bg" data-bs-theme="dark" />
      <div className="app-sidebar-mobile-backdrop">
        <button type="button" className="stretched-link border-0 bg-transparent w-100 h-100" onClick={() => setMenuMovel(false)} aria-label={tx('Fechar menu')} />
      </div>

      {/* Conteúdo */}
      <div id="content" className="app-content">
        <AvisoPrivacidade obter={obterPrivacidade} aceitar={aceitarPrivacidade} area="painel" />
        <EstadoLigacao fila={fila} tx={tx} />
        {utilizador.deveAtivar2fa && (
          <div className="alert alert-danger d-flex align-items-center mb-3" role="alert">
            <i className="fa fa-mobile-alt fa-lg me-3" />
            <div className="flex-fill"><strong>{tx('Ligue a verificação em dois passos.')}</strong> {tx('O seu papel exige-a: até a ligar, o painel só deixa usar o perfil.')}</div>
            <Link to="/perfil" className="btn btn-sm btn-danger ms-3">{tx('Ligar agora')}</Link>
          </div>
        )}
        {utilizador.deveMudarSenha && (
          <div className="alert alert-warning d-flex align-items-center mb-3" role="alert">
            <i className="fa fa-shield-alt fa-lg me-3" />
            <div className="flex-fill">
              <strong>{tx('Mude a sua palavra-passe.')}</strong> {tx('A actual foi definida por outra pessoa ou já não cumpre as regras de segurança (mínimo de 10 caracteres, com letras e números).')}
            </div>
            <Link to="/perfil" className="btn btn-sm btn-warning ms-3">{tx('Mudar agora')}</Link>
          </div>
        )}
        {/* a página refaz-se quando o ano lectivo muda: tudo o que se vê passa a ser desse ano */}
        {anoFechado && pode('academico.ver') && (
          <div className="alert alert-secondary py-2 small d-flex align-items-center gap-2 esg-ano-fechado" role="status">
            <i className="fa fa-lock" />
            <span>{tx('O ano lectivo {0} está fechado: só se consultam os dados e se imprimem documentos (diplomas, certificados, pautas, listas). Para alterar, o Comandante tem de o reabrir.', { 0: anoTrabalho })}</span>
          </div>
        )}
        <div key={anoTrabalho || 'sem-ano'} className={anoFechado ? 'esg-so-consulta' : undefined}>{children}</div>
      </div>
      {anoAMudar && (
        <div className="esg-a-processar" role="status" aria-live="polite">
          <div className="esg-a-processar-caixa">
            <i className="fa fa-spinner fa-spin fa-2x mb-2" />
            <div className="fw-bold">{tx('A carregar o ano lectivo {0}…', { 0: anoAMudar })}</div>
            <div className="small text-muted">{tx('as turmas, as matrículas, as pautas, os documentos e os números passam a ser deste ano')}</div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Layout
