import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS } from './comum'
import { contar } from './marcacao'

/*
  O texto para a revista (o que vai para o papel), em cada língua: na língua do texto tira-se do ficheiro (Word:
  com os subtítulos, as citações e as imagens; PDF: só o texto) e revê-se; nas outras, o tradutor põe a tradução.
  Marcação simples: uma linha em branco entre parágrafos; «## » subtítulo; «> » citação em destaque;
  «![legenda](img:imagem1.jpg)» uma imagem tirada do Word.
*/
export default function TextoParaRevista({ id, linguaOriginal, falhou, avisar }) {
  const { pode } = useSessao()
  const [d, setD] = useState(null)
  const [l, setL] = useState(linguaOriginal)
  const [aGravar, setAGravar] = useState(false)
  const pode2 = pode('revista.editar') || pode('revista.paginar') || pode('revista.traduzir')
  const extrai = pode('revista.editar') || pode('revista.paginar')
  useEffect(() => { api(`/revista/textos/${id}/paginacao`).then(setD).catch(() => {}) }, [id])
  const atual = d?.paginacao?.[l]
  async function extrair() {
    if (atual?.texto && !window.confirm(tx('Substituir o texto que já está aqui pelo do ficheiro mais recente?'))) return
    setAGravar(true)
    try { const r = await api(`/revista/textos/${id}/extrair`, { metodo: 'POST' }); setD(r); setL(r.lingua); avisar(tx('Texto tirado do ficheiro ({0} imagem(ns)). Reveja-o antes de montar o número.', { 0: r.imagens.length })) } catch (e) { falhou(e) } finally { setAGravar(false) }
  }
  if (!d) return null
  return (
    <Painel titulo={<><i className="fa fa-newspaper me-2" />{tx('Texto para a revista')}{d.numero && <span className="badge bg-dark ms-2">{tx('no n.º {0}', { 0: d.numero.numero })}</span>}</>}>
      <ul className="nav nav-tabs mb-2">
        {Object.entries(LINGUAS).map(([k, v]) => (
          <li key={k} className="nav-item"><button type="button" className={`nav-link py-1 px-2 ${l === k ? 'active' : ''}`} onClick={() => setL(k)}>{v}{d.paginacao?.[k]?.texto && <i className="fa fa-check text-success ms-1" />}{k === linguaOriginal && <span className="small text-muted ms-1">({tx('original')})</span>}</button></li>
        ))}
      </ul>
      {l === linguaOriginal && extrai && <button type="button" className="btn btn-sm btn-white mb-2" disabled={aGravar || !d.temFicheiro} onClick={extrair}><i className="fa fa-magic me-1" />{tx('Tirar do ficheiro (Word ou PDF)')}</button>}
      {(() => {
        const n = contar(atual?.texto ?? '')
        return (
          <div className="d-flex flex-wrap align-items-center gap-3 p-3 border rounded bg-light">
            <div className="flex-grow-1 min-w-0">
              <div className="fw-bold text-truncate" style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 17 }}>{atual?.titulo || (l === linguaOriginal ? d.titulo : tx('Ainda sem tradução'))}</div>
              <div className="small text-muted">{atual?.texto ? tx('{0} palavras · {1} figura(s)', { 0: n.palavras, 1: (atual.texto.match(/!\[[^\]]*\]\(img:/g) ?? []).length }) : tx('Ainda sem texto nesta língua.')}</div>
            </div>
            <Link to={`/revista/textos/${id}/editor?lingua=${l}`} className="btn btn-theme"><i className="fa fa-pen-nib me-1" />{pode2 ? tx('Abrir o editor do artigo') : tx('Ver o texto')}</Link>
          </div>
        )
      })()}
      <div className="small text-muted mt-2">{tx('O editor do artigo é como o Word: subtítulos, citações em destaque, figuras com legenda, negrito e itálico, e ao lado as páginas da revista como vão sair. Na tradução, o original fica ao lado.')}</div>
    </Painel>
  )
}
