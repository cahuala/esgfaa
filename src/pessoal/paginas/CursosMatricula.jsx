import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useDados } from '../useDados'
import Foto from '../componentes/Foto'
import { Cabecalho, Campo, Carregando, Erro, Modal, Painel } from '../componentes/Ui'

/*
  Cursos e matrículas: o Pessoal cria o curso de cada ano lectivo (o nome, a sigla, a edição e o número de vagas) e
  vai pondo os estudantes — quem já tem ficha escolhe-se na lista; quem não tem regista-se primeiro em Estudantes.
  Chegando às vagas, o sistema avisa que a turma está cheia e não deixa pôr mais ninguém (só aumentando as vagas).
  Os estudantes seguem para a Gestão Escolar, onde a Administração Escolar matricula na turma e dá o número de
  matrícula.
*/
const anoAtual = () => { const d = new Date(); const a = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; return `${a}/${a + 1}` }
const anos = () => { const a = Number(anoAtual().slice(0, 4)); return [a + 1, a, a - 1, a - 2, a - 3].map((x) => `${x}/${x + 1}`) }

export default function CursosMatricula() {
  const [ano, setAno] = useState(anoAtual)
  const [resp, setResp] = useState(null) // { ano, lista }
  const [erro, setErro] = useState('')
  const [editar, setEditar] = useState(null)
  const [aberto, setAberto] = useState(null)
  const carregar = useCallback(() => api('/cursos-matricula', { consulta: { anoLetivo: ano } }).then((l) => setResp({ ano, lista: l })).catch((e) => setErro(e.message)), [ano])
  useEffect(() => { carregar() }, [carregar])
  if (erro) return <Erro texto={erro} />
  const lista = resp?.ano === ano ? resp.lista : null
  return (
    <>
      <Cabecalho titulo="Cursos e matrículas" subtitulo="o curso de cada ano lectivo, as vagas e os estudantes" migalhas={[['Pessoal'], ['Cursos e matrículas']]}>
        <select className="form-select w-auto" value={ano} onChange={(e) => setAno(e.target.value)} aria-label="Ano lectivo">{anos().map((a) => <option key={a} value={a}>{a}</option>)}</select>
        <button type="button" className="btn btn-theme" onClick={() => setEditar({ anoLetivo: ano, nome: '', sigla: '', edicao: '', vagas: 30 })}><i className="fa fa-plus me-1" />Novo curso</button>
      </Cabecalho>
      <div className="alert alert-light border small"><i className="fa fa-info-circle me-1" />Crie o curso com o número de vagas e vá pondo os estudantes. Quem já tem ficha escolhe-se; quem não tem, registe-o primeiro em <Link to="/estudantes">Estudantes</Link>. Os estudantes seguem para a Gestão Escolar, onde a Administração Escolar matricula e dá o número de matrícula.</div>
      {!lista ? <Carregando /> : lista.length === 0 ? <Painel titulo="Cursos"><p className="text-muted mb-0">Ainda não há cursos em {ano}. Carregue em «Novo curso».</p></Painel> : (
        <div className="row g-3">
          {lista.map((c) => {
            const pct = c.vagas ? Math.min(100, Math.round((c.inscritos / c.vagas) * 100)) : 0
            return (
              <div key={c.id ?? c.nome} className="col-xl-4 col-md-6">
                <div className="card h-100">
                  <div className="card-body">
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <h5 className="mb-1">{c.nome}</h5>
                      {c.cheio && <span className="badge bg-danger">Turma cheia</span>}
                    </div>
                    <div className="small text-muted mb-2">{[c.sigla, c.edicao && `${c.edicao}.ª edição`].filter(Boolean).join(' · ') || ' '}</div>
                    <div className="d-flex justify-content-between small"><b>{c.inscritos} estudante(s)</b><span>{c.vagas ? `${c.vagas} vagas` : 'sem limite de vagas'}</span></div>
                    {c.vagas > 0 && <div className="progress my-1" style={{ height: 8 }}><div className={`progress-bar ${c.cheio ? 'bg-danger' : pct >= 90 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${pct}%` }} /></div>}
                    {c.porCriar && <div className="small text-warning mt-1">Vem das listas carregadas: crie o curso para lhe dar vagas.</div>}
                  </div>
                  <div className="card-footer d-flex gap-2">
                    {c.id ? <>
                      <button type="button" className="btn btn-sm btn-theme" onClick={() => setAberto(c.id)}><i className="fa fa-users me-1" />Estudantes</button>
                      <button type="button" className="btn btn-sm btn-white" onClick={() => setEditar(c)}><i className="fa fa-pen me-1" />Editar</button>
                    </> : <button type="button" className="btn btn-sm btn-theme" onClick={() => setEditar({ anoLetivo: ano, nome: c.nome, sigla: '', edicao: '', vagas: Math.max(30, c.inscritos) })}><i className="fa fa-plus me-1" />Criar este curso</button>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {editar && <EditarCurso c={editar} fechar={() => setEditar(null)} feito={(r) => { setEditar(null); carregar(); setAberto(r.id) }} />}
      {aberto && <EstudantesDoCurso id={aberto} fechar={() => { setAberto(null); carregar() }} />}
    </>
  )
}

function EditarCurso({ c, fechar, feito }) {
  const [f, setF] = useState({ nome: c.nome ?? '', sigla: c.sigla ?? '', edicao: c.edicao ?? '', vagas: c.vagas ?? 30 })
  const [erro, setErro] = useState('')
  const guardar = () => api(c.id ? `/cursos-matricula/${c.id}` : '/cursos-matricula', { metodo: c.id ? 'PUT' : 'POST', corpo: { ...(c.id ? {} : { anoLetivo: c.anoLetivo }), ...f, vagas: Number(f.vagas) || 0 } }).then(feito).catch((e) => setErro(e.message))
  const apagar = () => window.confirm('Apagar este curso? (só se não tiver estudantes)') && api(`/cursos-matricula/${c.id}`, { metodo: 'DELETE' }).then(() => fechar()).catch((e) => setErro(e.message))
  return (
    <Modal titulo={c.id ? 'Editar o curso' : `Novo curso — ${c.anoLetivo}`} aoFechar={fechar} rodape={<>{c.id && <button type="button" className="btn btn-outline-danger me-auto" onClick={apagar}>Apagar</button>}<button type="button" className="btn btn-outline-secondary" onClick={fechar}>Cancelar</button><button type="button" className="btn btn-theme" onClick={guardar}>Guardar</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      <div className="row">
        <Campo rotulo="Nome do curso" col="col-12" obrigatorio><input className="form-control" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="32.º Curso Superior de Comando e Direcção" /></Campo>
        <Campo rotulo="Sigla" col="col-md-4"><input className="form-control text-uppercase" value={f.sigla} onChange={(e) => setF({ ...f, sigla: e.target.value })} placeholder="CSCD" /></Campo>
        <Campo rotulo="Edição" col="col-md-4"><input className="form-control" value={f.edicao} onChange={(e) => setF({ ...f, edicao: e.target.value })} placeholder="32" /></Campo>
        <Campo rotulo="Vagas" col="col-md-4" ajuda="0 = sem limite"><input type="number" min={0} max={500} className="form-control" value={f.vagas} onChange={(e) => setF({ ...f, vagas: e.target.value })} /></Campo>
      </div>
    </Modal>
  )
}

function EstudantesDoCurso({ id, fechar }) {
  const [c, setC] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [q, setQ] = useState('')
  const { dados: pessoas } = useDados('/pessoas', {})
  useEffect(() => { api(`/cursos-matricula/${id}`).then(setC).catch((e) => setErro(e.message)) }, [id])
  const juntar = (p) => { setErro(''); api(`/cursos-matricula/${id}/estudantes`, { metodo: 'POST', corpo: { pessoaId: p.id } }).then((r) => { setC(r); setAviso(r.aviso ?? `${p.nome} entrou no curso.`); setQ('') }).catch((e) => setErro(e.message)) }
  const tirar = (e) => window.confirm(`Tirar ${e.nome} deste curso?`) && api(`/cursos-matricula/${id}/estudantes/${e.id}`, { metodo: 'DELETE' }).then(setC).catch((x) => setErro(x.message))
  const termo = q.trim().toLowerCase()
  const ja = new Set((c?.estudantes ?? []).map((e) => e.id))
  const achados = termo.length < 2 ? [] : (pessoas ?? []).filter((p) => !ja.has(p.id) && p.vinculo !== 'domiciliar' && [p.nome, p.nip, p.numeroAgente, p.postoNome, p.unidadeNome].filter(Boolean).join(' ').toLowerCase().includes(termo)).slice(0, 40)
  return (
    <Modal titulo={c ? `${c.nome} — ${c.anoLetivo}` : 'Estudantes do curso'} aoFechar={fechar} largo rodape={<button type="button" className="btn btn-theme" onClick={fechar}>Fechar</button>}>
      {!c ? <Carregando /> : <>
        <div className="d-flex align-items-center gap-3 mb-2">
          <b>{c.inscritos} estudante(s){c.vagas ? ` de ${c.vagas} vagas` : ''}</b>
          {c.cheio && <span className="badge bg-danger fs-6"><i className="fa fa-exclamation-triangle me-1" />Turma cheia</span>}
        </div>
        {erro && <div className="alert alert-danger py-2">{erro}</div>}
        {aviso && <div className={`alert py-2 ${c.cheio ? 'alert-warning' : 'alert-success'}`}>{aviso}</div>}
        {!c.cheio ? (
          <div className="border rounded p-2 mb-3 bg-light">
            <label className="form-label fw-bold small" htmlFor="cm-q">Pôr um estudante (já com ficha): escreva o nome, o NIP ou o n.º de agente</label>
            <input id="cm-q" className="form-control" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            {achados.length > 0 && (
              <div className="list-group mt-2" style={{ maxHeight: 260, overflowY: 'auto' }}>
                {achados.map((p) => (
                  <button key={p.id} type="button" className="list-group-item list-group-item-action d-flex align-items-center gap-2" onClick={() => juntar(p)}>
                    <Foto pessoaId={p.id} fotoId={p.fotoId} nome={p.nome} />
                    <span className="flex-grow-1"><b>{p.postoAbreviatura ? `${p.postoAbreviatura} ` : ''}{p.nome}</b><div className="small text-muted">{[p.nip ? `NIP ${p.nip}` : p.numeroAgente && `Agente ${p.numeroAgente}`, p.unidadeNome].filter(Boolean).join(' · ')}</div></span>
                    <i className="fa fa-plus text-success" />
                  </button>
                ))}
              </div>
            )}
            {termo.length >= 2 && !achados.length && <div className="small text-muted mt-2">Ninguém com ficha encontrado. <Link to="/estudantes">Registe o estudante</Link> e volte aqui.</div>}
          </div>
        ) : <div className="alert alert-warning py-2 small">A turma está cheia: para pôr mais alguém, aumente as vagas (Editar o curso).</div>}
        <div className="table-responsive">
          <table className="table table-sm align-middle">
            <thead><tr><th>N.º</th><th /><th>Posto</th><th>Nome</th><th>NIP / N.º agente</th><th>Unidade</th><th /></tr></thead>
            <tbody>
              {c.estudantes.length === 0 && <tr><td colSpan={7} className="text-muted text-center">Ainda sem estudantes.</td></tr>}
              {c.estudantes.map((e, i) => (
                <tr key={e.id}>
                  <td>{String(i + 1).padStart(2, '0')}</td>
                  <td><Foto pessoaId={e.id} fotoId={e.fotoId} nome={e.nome} tamanho={30} /></td>
                  <td className="small">{e.posto}</td>
                  <td><Link to={`/pessoas/${e.id}`}>{e.nome}</Link></td>
                  <td className="small">{e.nip}</td>
                  <td className="small">{e.unidade}</td>
                  <td className="text-end"><button type="button" className="btn btn-xs btn-white text-danger" onClick={() => tirar(e)} title="Tirar do curso"><i className="fa fa-times" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </Modal>
  )
}
