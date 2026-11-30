import { useState } from 'react'
import { api } from '../api'
import { useDados } from '../useDados'
import { useSessao } from '../sessao'
import Foto from '../componentes/Foto'
import { Cabecalho, Carregando, Erro, Painel } from '../componentes/Ui'

/*
  Trocar as fotografias de duas pessoas, militares ou civis (quando ficaram trocadas, por exemplo nas fotos em
  lote): em cada coluna procura-se uma pessoa; no meio, «Trocar» mostra como fica e «Guardar» grava a troca.
*/
const comFicha = (x) => x.vinculo !== 'domiciliar'

function Lado({ titulo, lista, escolhido, fotoMostrada, aoEscolher, outro }) {
  const [q, setQ] = useState('')
  const termos = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const achados = termos.length ? lista.filter((x) => x.id !== outro?.id && termos.every((t) => [x.nome, x.nomeGuerra, x.nip, x.numeroAgente, x.postoNome, x.categoriaCivil, x.unidadeNome].filter(Boolean).join(' ').toLowerCase().includes(t))).slice(0, 8) : []
  return (
    <Painel titulo={titulo} icone="fa-user">
      {!escolhido ? <>
        <input className="form-control mb-2" placeholder="Procurar por nome, NIP, n.º de agente, posto ou unidade…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`${titulo}: procurar`} />
        <div className="list-group">
          {achados.map((x) => (
            <button key={x.id} type="button" className="list-group-item list-group-item-action d-flex align-items-center gap-2" onClick={() => { aoEscolher(x); setQ('') }}>
              <Foto pessoaId={x.id} fotoId={x.fotoId} nome={x.nome} />
              <span className="flex-grow-1 text-truncate"><strong>{x.postoAbreviatura ? `${x.postoAbreviatura} ` : ''}{x.nome}</strong><div className="small text-muted text-truncate">{[x.nip ? `NIP ${x.nip}` : x.numeroAgente && `Agente ${x.numeroAgente}`, x.tipo === 'civil' ? 'Civil' : '', x.unidadeNome].filter(Boolean).join(' · ')}</div></span>
            </button>
          ))}
          {termos.length > 0 && !achados.length && <div className="text-muted small p-2">Ninguém encontrado.</div>}
        </div>
      </> : (
        <div className="text-center">
          <div className="mb-3"><Foto pessoaId={fotoMostrada.id} fotoId={fotoMostrada.fotoId} nome={escolhido.nome} tamanho={180} /></div>
          <div className="fw-bold">{escolhido.postoNome ? `${escolhido.postoNome} ` : ''}{escolhido.nome}</div>
          <div className="small text-muted mb-2">{[escolhido.nip ? `NIP ${escolhido.nip}` : escolhido.numeroAgente && `Agente ${escolhido.numeroAgente}`, escolhido.tipo === 'civil' ? 'Civil' : '', escolhido.unidadeNome].filter(Boolean).join(' · ')}</div>
          {!escolhido.fotoId && <div className="small text-warning mb-2">Sem fotografia.</div>}
          <button type="button" className="btn btn-sm btn-white" onClick={() => aoEscolher(null)}><i className="fa fa-search me-1" />Escolher outro</button>
        </div>
      )}
    </Painel>
  )
}

export default function TrocarFotos() {
  const { avisar } = useSessao()
  const { dados, erro, recarregar } = useDados('/pessoas', {})
  const [a, setA] = useState(null)
  const [b, setB] = useState(null)
  const [trocado, setTrocado] = useState(false)
  const [aGravar, setAGravar] = useState(false)
  if (erro) return <Erro texto={erro} aoRepetir={recarregar} />
  if (!dados) return <Carregando />
  const lista = dados.filter(comFicha)
  const escolher = (set) => (x) => { set(x); setTrocado(false) }
  const ambos = a && b
  const podeTrocar = ambos && (a.fotoId || b.fotoId)

  async function guardar() {
    setAGravar(true)
    try {
      const r = await api('/fotos/trocar', { metodo: 'POST', corpo: { a: a.id, b: b.id } })
      setA({ ...a, fotoId: r.a.fotoId })
      setB({ ...b, fotoId: r.b.fotoId })
      setTrocado(false)
      avisar(`Fotografias trocadas: ${a.nome} e ${b.nome}.`)
      recarregar()
    } catch (e) {
      avisar(e.message, 'erro')
    } finally {
      setAGravar(false)
    }
  }

  return (
    <>
      <Cabecalho titulo="Trocar fotografias" subtitulo="quando a fotografia de um militar ou civil ficou na ficha de outro" migalhas={[['Pessoal', '/pessoas'], ['Trocar fotografias']]} />
      <div className="row g-3 align-items-stretch">
        <div className="col-lg-5"><Lado titulo="Primeira pessoa" lista={lista} escolhido={a} outro={b} fotoMostrada={trocado && b ? b : a} aoEscolher={escolher(setA)} /></div>
        <div className="col-lg-2 d-flex flex-lg-column align-items-center justify-content-center gap-2">
          <button type="button" className="btn btn-outline-theme btn-lg" disabled={!podeTrocar || aGravar} onClick={() => setTrocado((t) => !t)} title="Trocar as fotografias (ainda sem gravar)">
            <i className="fa fa-exchange-alt me-1" />Trocar
          </button>
          <button type="button" className="btn btn-theme btn-lg" disabled={!trocado || aGravar} onClick={guardar}>
            <i className={`fa ${aGravar ? 'fa-spinner fa-spin' : 'fa-save'} me-1`} />{aGravar ? 'A guardar…' : 'Guardar'}
          </button>
          {trocado && <div className="small text-muted text-center">Veja como fica e clique em «Guardar».</div>}
        </div>
        <div className="col-lg-5"><Lado titulo="Segunda pessoa" lista={lista} escolhido={b} outro={a} fotoMostrada={trocado && a ? a : b} aoEscolher={escolher(setB)} /></div>
      </div>
    </>
  )
}
