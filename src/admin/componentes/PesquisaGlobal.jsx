import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAnoTrabalho } from '../anoTrabalho'
import FotoConta from './FotoConta'
import { t as tx } from '../../i18n/linguas'

/*
  A pesquisa em todo o sistema, no cabeçalho (em todos os sistemas: Gestão Escolar, Site, Biblioteca, Cibersegurança).
  Uma só caixa encontra, em cada área que a conta pode ver:
  - os ecrãs do menu (escrever «pautas», «empréstimos», «cópias» leva lá);
  - estudantes e docentes (nome, NIP, número), turmas (também pela sigla do curso) e cadeiras;
  - obras (título, autor, cota, ISBN, assunto) e leitores da biblioteca;
  - notícias, artigos, eventos, revistas, cursos e pessoas do site;
  - contas do painel.
  Perdoa os acentos e uma letra errada. O servidor só devolve o que a conta pode ver. Atalho: «/». Enter abre o primeiro.
*/
const sem = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const NOMES_COLECOES = { noticias: 'Notícia', artigos: 'Artigo', eventos: 'Evento', revistas: 'Revista', cursos: 'Curso', pessoas: 'Pessoa' }
const VAZIO = { pessoas: [], turmas: [], cadeiras: [], obras: [], leitores: [], conteudos: [], contas: [] }

// os ecrãs do menu que a conta vê (lidos da barra lateral: só tem o que a conta pode abrir)
function ecrasDoMenu(termo) {
  const termos = sem(termo).split(/\s+/).filter(Boolean)
  const vistos = new Set()
  return [...document.querySelectorAll('#sidebar a.menu-link[href^="#/"]')]
    .map((a) => ({ para: a.getAttribute('href').slice(1), texto: a.textContent.trim() }))
    .filter((e) => e.texto && !vistos.has(e.para) && vistos.add(e.para) && termos.every((t) => sem(e.texto).includes(t)))
    .slice(0, 6)
}

export default function PesquisaGlobal() {
  const { ano } = useAnoTrabalho()
  const navegar = useNavigate()
  const { pathname } = useLocation()
  const [q, setQ] = useState('')
  const [r, setR] = useState(null)
  // aberta no endereço em que se abriu: ao mudar de página fica fechada
  const [abertaEm, setAbertaEm] = useState(null)
  const aberta = abertaEm === pathname
  const setAberta = (v) => setAbertaEm(v ? pathname : null)
  const caixa = useRef(null)

  useEffect(() => {
    const termo = q.trim()
    if (termo.length < 2) return undefined
    let vivo = true
    const t = setTimeout(() => {
      const ecras = ecrasDoMenu(termo)
      api(`/procurar?q=${encodeURIComponent(termo)}${ano ? `&anoLetivo=${encodeURIComponent(ano)}` : ''}`)
        .then((x) => { if (vivo) setR({ ...VAZIO, ...x, ecras }) })
        .catch(() => { if (vivo) setR({ ...VAZIO, ecras }) })
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [q, ano])
  // «/» em qualquer ecrã põe o cursor na pesquisa
  useEffect(() => {
    const tecla = (e) => {
      if (e.key !== '/' || /input|textarea|select/i.test(e.target?.tagName) || e.target?.isContentEditable) return
      e.preventDefault()
      caixa.current?.focus()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  const ir = (para) => { setAberta(false); setQ(''); setR(null); navegar(para) }
  const mostrar = aberta && q.trim().length >= 2 && r
  // os grupos, pela ordem em que aparecem: [título, itens, (item) => { para, icone|foto, titulo, sub }]
  const grupos = r ? [
    [tx('Ecrãs'), r.ecras, (e) => ({ para: e.para, icone: 'fa-arrow-right', titulo: e.texto })],
    [tx('Pessoas'), r.pessoas, (p) => ({ para: `/pessoal/registo/${p.id}/ficha`, foto: p, titulo: [p.posto, p.nome].filter(Boolean).join(' '), sub: [p.tipo === 'docente' ? tx('Docente') : tx('Estudante'), p.nip && `NIP ${p.nip}`, p.numero, !p.ativo && tx('inactivo')].filter(Boolean).join(' · ') })],
    [tx('Turmas ({0})', { 0: ano }), r.turmas, (t) => ({ para: `/academico/turmas/${t.id}`, icone: 'fa-users', titulo: t.nome, sub: t.anoLetivo })],
    [tx('Cadeiras — lançar notas ({0})', { 0: ano }), r.cadeiras, (c) => ({ para: `/academico/cadeiras/${c.id}?separador=pauta`, icone: 'fa-pen', titulo: `${c.codigo} — ${c.nome}`, sub: c.turma })],
    [tx('Obras da biblioteca'), r.obras, (o) => ({ para: `/biblioteca/obras/${o.id}`, icone: 'fa-book', titulo: o.titulo, sub: [o.autores, o.ano, o.cota && `${tx('Cota')} ${o.cota}`].filter(Boolean).join(' · ') })],
    [tx('Leitores da biblioteca'), r.leitores, (l) => ({ para: '/biblioteca/leitores', icone: 'fa-id-card', titulo: l.nome, sub: [l.numero, l.instituicao].filter(Boolean).join(' · ') })],
    [tx('Site'), r.conteudos, (c) => ({ para: `/colecao/${c.colecao}/${encodeURIComponent(c.chave)}`, icone: 'fa-newspaper', titulo: c.titulo, sub: [tx(NOMES_COLECOES[c.colecao] ?? c.colecao), c.estado !== 'publicado' && tx('rascunho')].filter(Boolean).join(' · ') })],
    [tx('Contas do painel'), r.contas, (u) => ({ para: '/utilizadores', icone: 'fa-user-cog', titulo: u.nome, sub: u.email })],
  ].filter(([, itens]) => itens?.length) : []
  const primeiro = grupos[0] && grupos[0][2](grupos[0][1][0]).para

  return (
    <div className="navbar-item esg-pesquisa" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAberta(false) }}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); if (primeiro) ir(primeiro) }}>
        <i className="fa fa-search esg-pesquisa-icone" aria-hidden="true" />
        <input ref={caixa} type="search" className="form-control form-control-sm" placeholder={tx('Procurar em todo o sistema…')} aria-label={tx('Procurar em todo o sistema')}
          value={q} onChange={(e) => { setQ(e.target.value); setAberta(true); if (e.target.value.trim().length < 2) setR(null) }} onFocus={() => setAberta(true)} onKeyDown={(e) => { if (e.key === 'Escape') setAberta(false) }} />
      </form>
      {mostrar && (
        <div className="esg-pesquisa-lista shadow" role="listbox">
          {!grupos.length && <div className="p-3 small text-muted">{tx('Nada encontrado com «{0}».', { 0: q.trim() })}</div>}
          {grupos.map(([titulo, itens, ver]) => (
            <div key={titulo}>
              <div className="esg-pesquisa-grupo">{titulo}</div>
              {itens.map((x) => {
                const v = ver(x)
                return (
                  <button key={`${titulo}${v.para}${v.titulo}`} type="button" className="esg-pesquisa-item" onClick={() => ir(v.para)}>
                    {v.foto ? <FotoConta id={v.foto.id} nome={v.foto.nome} temFoto={v.foto.temFoto} tamanho={28} /> : <i className={`fa ${v.icone} fa-fw text-muted`} />}
                    <span><b>{v.titulo}</b>{v.sub && <small>{v.sub}</small>}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
