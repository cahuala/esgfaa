import { useEffect, useState } from 'react'
import { api } from '../api'

/*
  «Nada consta» da Biblioteca: os livros que a pessoa ainda tem (pergunta-se à Biblioteca, pela rede interna).
  Aparece na ficha e ao registar a saída da Escola, para não sair com livros por devolver. Sem a Biblioteca ligada,
  não mostra nada. compacto: só uma linha (para o cabeçalho da ficha).
*/
export default function NadaConsta({ pessoaId, compacto = false }) {
  const [r, setR] = useState(null)
  useEffect(() => {
    let vivo = true
    api(`/pessoas/${pessoaId}/nada-consta`).then((x) => { if (vivo) setR(x) }).catch(() => { if (vivo) setR(null) })
    return () => { vivo = false }
  }, [pessoaId])
  if (!r?.ligada) return null
  if (r.erro) return <div className="alert alert-warning py-2 small mb-2"><i className="fa fa-book me-2" />Biblioteca: não se pôde saber se tem livros por devolver ({r.erro}).</div>
  if (!r.livros?.length) return compacto ? null : <div className="alert alert-success py-2 small mb-2"><i className="fa fa-check me-2" />Biblioteca: nada consta (não tem livros por devolver).</div>
  return (
    <div className="alert alert-danger py-2 small mb-2">
      <i className="fa fa-book me-2" /><b>Biblioteca: {r.livros.length} livro(s) por devolver.</b>
      {!compacto && <ul className="mb-0 mt-1">{r.livros.map((l, i) => <li key={`${l.codigo}${i}`}>{l.titulo} <span className="text-muted">({l.codigo}) — prazo {new Date(l.prazo).toLocaleDateString('pt-PT')}{l.emAtraso ? ', em atraso' : ''}</span></li>)}</ul>}
    </div>
  )
}
