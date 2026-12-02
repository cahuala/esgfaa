import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'
import { LINGUAS } from './comum'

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
  const [f, setF] = useState(null)
  const [aGravar, setAGravar] = useState(false)
  const pode2 = pode('revista.editar') || pode('revista.paginar') || pode('revista.traduzir')
  const extrai = pode('revista.editar') || pode('revista.paginar')
  useEffect(() => { api(`/revista/textos/${id}/paginacao`).then(setD).catch(() => {}) }, [id])
  const atual = d?.paginacao?.[l]
  const valores = f?.lingua === l ? f : { lingua: l, titulo: atual?.titulo ?? (l === linguaOriginal ? d?.titulo : ''), resumo: atual?.resumo ?? (l === linguaOriginal ? d?.resumo : ''), texto: atual?.texto ?? '' }
  const mudar = (k, v) => setF({ ...valores, [k]: v })
  async function extrair() {
    if (atual?.texto && !window.confirm(tx('Substituir o texto que já está aqui pelo do ficheiro mais recente?'))) return
    setAGravar(true)
    try { const r = await api(`/revista/textos/${id}/extrair`, { metodo: 'POST' }); setD(r); setF(null); setL(r.lingua); avisar(tx('Texto tirado do ficheiro ({0} imagem(ns)). Reveja-o antes de montar o número.', { 0: r.imagens.length })) } catch (e) { falhou(e) } finally { setAGravar(false) }
  }
  async function gravar() {
    setAGravar(true)
    try { const r = await api(`/revista/textos/${id}/paginacao/${l}`, { metodo: 'PUT', corpo: { titulo: valores.titulo, resumo: valores.resumo, texto: valores.texto } }); setD(r); setF(null); avisar(tx('Texto para a revista guardado ({0}).', { 0: LINGUAS[l] })) } catch (e) { falhou(e) } finally { setAGravar(false) }
  }
  if (!d) return null
  return (
    <Painel titulo={<><i className="fa fa-newspaper me-2" />{tx('Texto para a revista')}{d.numero && <span className="badge bg-dark ms-2">{tx('no n.º {0}', { 0: d.numero.numero })}</span>}</>}>
      <ul className="nav nav-tabs mb-2">
        {Object.entries(LINGUAS).map(([k, v]) => (
          <li key={k} className="nav-item"><button type="button" className={`nav-link py-1 px-2 ${l === k ? 'active' : ''}`} onClick={() => { setL(k); setF(null) }}>{v}{d.paginacao?.[k]?.texto && <i className="fa fa-check text-success ms-1" />}{k === linguaOriginal && <span className="small text-muted ms-1">({tx('original')})</span>}</button></li>
        ))}
      </ul>
      {l === linguaOriginal && extrai && <button type="button" className="btn btn-sm btn-white mb-2" disabled={aGravar || !d.temFicheiro} onClick={extrair}><i className="fa fa-magic me-1" />{tx('Tirar do ficheiro (Word ou PDF)')}</button>}
      <fieldset disabled={!pode2 || aGravar}>
        <label className="form-label small mb-0" htmlFor="tp-titulo">{tx('Título')}</label>
        <input id="tp-titulo" className="form-control form-control-sm mb-2" value={valores.titulo ?? ''} onChange={(e) => mudar('titulo', e.target.value)} />
        <label className="form-label small mb-0" htmlFor="tp-resumo">{tx('Resumo (entrada do artigo)')}</label>
        <textarea id="tp-resumo" className="form-control form-control-sm mb-2" rows={3} value={valores.resumo ?? ''} onChange={(e) => mudar('resumo', e.target.value)} />
        <label className="form-label small mb-0" htmlFor="tp-texto">{tx('Texto')}</label>
        <textarea id="tp-texto" className="form-control form-control-sm font-monospace mb-1" rows={14} value={valores.texto ?? ''} onChange={(e) => mudar('texto', e.target.value)} placeholder={tx('Cole ou escreva o texto. Uma linha em branco entre parágrafos.')} />
        <div className="small text-muted mb-2">{tx('«## » subtítulo · «> » citação em destaque · «![legenda](img:imagem1.jpg)» imagem do Word')}{d.imagens.length > 0 && ` · ${tx('imagens')}: ${d.imagens.join(', ')}`}</div>
        <button type="button" className="btn btn-sm btn-theme" onClick={gravar}><i className="fa fa-save me-1" />{tx('Guardar ({0})', { 0: LINGUAS[l] })}</button>
      </fieldset>
    </Painel>
  )
}
