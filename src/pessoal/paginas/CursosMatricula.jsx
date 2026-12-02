import { useCallback, useEffect, useMemo, useState } from 'react'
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
// do próximo ano lectivo até 2010 (os cursos dos anos anteriores também se registam)
const anos = () => { const a = Number(anoAtual().slice(0, 4)); return Array.from({ length: a + 2 - 2010 }, (_, i) => a + 1 - i).map((x) => `${x}/${x + 1}`) }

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
  const [f, setF] = useState({ anoLetivo: c.anoLetivo, nome: c.nome ?? '', sigla: c.sigla ?? '', edicao: c.edicao ?? '', vagas: c.vagas ?? 30 })
  const [erro, setErro] = useState('')
  const guardar = () => api(c.id ? `/cursos-matricula/${c.id}` : '/cursos-matricula', { metodo: c.id ? 'PUT' : 'POST', corpo: { ...f, vagas: Number(f.vagas) || 0 } }).then(feito).catch((e) => setErro(e.message))
  const apagar = () => window.confirm('Apagar este curso? (só se não tiver estudantes)') && api(`/cursos-matricula/${c.id}`, { metodo: 'DELETE' }).then(() => fechar()).catch((e) => setErro(e.message))
  return (
    <Modal titulo={c.id ? 'Editar o curso' : 'Novo curso'} aoFechar={fechar} rodape={<>{c.id && <button type="button" className="btn btn-outline-danger me-auto" onClick={apagar}>Apagar</button>}<button type="button" className="btn btn-outline-secondary" onClick={fechar}>Cancelar</button><button type="button" className="btn btn-theme" onClick={guardar}>Guardar</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      <div className="row">
        <Campo rotulo="Ano lectivo" col="col-md-4" obrigatorio ajuda={c.id ? 'Os estudantes acompanham o curso' : ''}><select className="form-select" value={f.anoLetivo} onChange={(e) => setF({ ...f, anoLetivo: e.target.value })}>{anos().map((a) => <option key={a} value={a}>{a}</option>)}</select></Campo>
        <Campo rotulo="Nome do curso" col="col-md-8" obrigatorio><input className="form-control" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="32.º Curso Superior de Comando e Direcção" /></Campo>
        <Campo rotulo="Sigla" col="col-md-4"><input className="form-control text-uppercase" value={f.sigla} onChange={(e) => setF({ ...f, sigla: e.target.value })} placeholder="CSCD" /></Campo>
        <Campo rotulo="Edição" col="col-md-4"><input className="form-control" value={f.edicao} onChange={(e) => setF({ ...f, edicao: e.target.value })} placeholder="32" /></Campo>
        <Campo rotulo="Vagas" col="col-md-4" ajuda="0 = sem limite"><input type="number" min={0} max={500} className="form-control" value={f.vagas} onChange={(e) => setF({ ...f, vagas: e.target.value })} /></Campo>
      </div>
    </Modal>
  )
}

const sem = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const VINCULOS = [['estudante', 'Estudantes'], ['efectivo', 'Militares do efectivo da ESG'], ['docente', 'Docentes'], ['civil', 'Civis']]
const SEM_FILTRO = { q: '', vinculo: '', ramo: '', posto: '', unidade: '', genero: '', origem: '' }

function EstudantesDoCurso({ id, fechar }) {
  const [c, setC] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [f, setF] = useState(SEM_FILTRO)
  const [marcados, setMarcados] = useState(() => new Set())
  const [aJuntar, setAJuntar] = useState(false)
  const { dados: pessoas } = useDados('/pessoas', {})
  useEffect(() => { api(`/cursos-matricula/${id}`).then(setC).catch((e) => setErro(e.message)) }, [id])
  const juntar = async (lista) => {
    setErro(''); setAJuntar(true)
    let r = null
    const falhas = []
    for (const p of lista) {
      try { r = await api(`/cursos-matricula/${id}/estudantes`, { metodo: 'POST', corpo: { pessoaId: p.id } }) } catch (e) { falhas.push(`${p.nome}: ${e.message}`); if (/cheia/i.test(e.message)) break }
    }
    if (r) setC(r)
    setMarcados(new Set())
    setAJuntar(false)
    const feitos = lista.length - falhas.length
    setAviso([feitos ? `${feitos} estudante(s) entraram no curso.` : '', r?.aviso ?? ''].filter(Boolean).join(' '))
    if (falhas.length) setErro(falhas.join(' · '))
  }
  const tirar = (e) => window.confirm(`Tirar ${e.nome} deste curso?`) && api(`/cursos-matricula/${id}/estudantes/${e.id}`, { metodo: 'DELETE' }).then(setC).catch((x) => setErro(x.message))
  const ja = new Set((c?.estudantes ?? []).map((e) => e.id))
  // quem pode entrar: todas as fichas (menos os domiciliares e os que já estão no curso)
  const base = useMemo(() => (pessoas ?? []).filter((p) => p.vinculo !== 'domiciliar'), [pessoas])
  const opcoes = (fn) => [...new Set(base.map(fn).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'pt'))
  const termos = sem(f.q).split(/\s+/).filter(Boolean)
  const vinc = (p) => (f.vinculo === 'civil' ? p.tipo === 'civil' : f.vinculo === 'efectivo' ? p.vinculo === 'efectivo' || p.vinculo === 'agregado' : p.vinculo === f.vinculo || (p.outrosVinculos ?? []).includes(f.vinculo))
  const comFiltro = Object.values(f).some(Boolean)
  const achados = !comFiltro ? [] : base.filter((p) => !ja.has(p.id) && (!f.vinculo || vinc(p)) && (!f.ramo || p.ramo === f.ramo) && (!f.posto || p.postoNome === f.posto)
    && (!f.unidade || (p.unidadeNome || p.unidadeOrigem) === f.unidade) && (!f.genero || p.genero === f.genero)
    && (!f.origem || (f.origem === 'fora' ? Boolean(p.unidadeOrigem) && !p.unidadeNome : !p.unidadeOrigem))
    && termos.every((x) => sem([p.nome, p.nomeGuerra, p.nip, p.numeroAgente, p.bi, p.postoNome, p.postoAbreviatura, p.postoExterno, p.unidadeNome, p.unidadeOrigem, p.telefone, p.email, p.ramo].join(' ')).includes(x)))
  const vagasLivres = c?.vagas ? Math.max(0, c.vagas - c.inscritos) : Infinity
  const mostrados = achados.slice(0, 200)
  const alternar = (pid) => setMarcados((m) => { const n = new Set(m); if (n.has(pid)) n.delete(pid); else if (n.size < vagasLivres) n.add(pid); return n })
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  return (
    <Modal titulo={c ? `${c.nome} — ${c.anoLetivo}` : 'Estudantes do curso'} aoFechar={fechar} largo rodape={<button type="button" className="btn btn-theme" onClick={fechar}>Fechar</button>}>
      {!c ? <Carregando /> : <>
        <div className="d-flex align-items-center gap-3 mb-2">
          <b>{c.inscritos} estudante(s){c.vagas ? ` de ${c.vagas} vagas` : ''}</b>
          {c.vagas > 0 && !c.cheio && <span className="text-muted small">{vagasLivres} vaga(s) livre(s)</span>}
          {c.cheio && <span className="badge bg-danger fs-6"><i className="fa fa-exclamation-triangle me-1" />Turma cheia</span>}
        </div>
        {erro && <div className="alert alert-danger py-2 small">{erro}</div>}
        {aviso && <div className={`alert py-2 ${c.cheio ? 'alert-warning' : 'alert-success'}`}>{aviso}</div>}
        {!c.cheio ? (
          <div className="border rounded p-2 mb-3 bg-light">
            <div className="fw-bold small mb-1">Pôr estudantes (já com ficha): procure pelo nome, NIP, n.º de agente, BI, nome de guerra, telefone… ou use os filtros</div>
            <div className="row g-2 mb-2">
              <div className="col-md-12"><input className="form-control" placeholder="Nome, NIP, n.º de agente, BI, telefone, e-mail, unidade…" {...campo('q')} autoFocus aria-label="Procurar" /></div>
              <div className="col-md-3 col-6"><select className="form-select form-select-sm" {...campo('vinculo')} aria-label="Quem"><option value="">Qualquer vínculo</option>{VINCULOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="col-md-2 col-6"><select className="form-select form-select-sm" {...campo('ramo')} aria-label="Ramo"><option value="">Todos os Ramos</option>{opcoes((p) => p.ramo).map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
              <div className="col-md-3 col-6"><select className="form-select form-select-sm" {...campo('posto')} aria-label="Posto"><option value="">Todos os postos</option>{opcoes((p) => p.postoNome).map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
              <div className="col-md-4 col-6"><select className="form-select form-select-sm" {...campo('unidade')} aria-label="Unidade"><option value="">Todas as unidades</option>{opcoes((p) => p.unidadeNome || p.unidadeOrigem).map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
              <div className="col-md-3 col-6"><select className="form-select form-select-sm" {...campo('origem')} aria-label="Origem"><option value="">Da ESG ou de fora</option><option value="esg">Da ESG</option><option value="fora">De outras unidades</option></select></div>
              <div className="col-md-3 col-6"><select className="form-select form-select-sm" {...campo('genero')} aria-label="Género"><option value="">Ambos os géneros</option><option value="M">Masculino</option><option value="F">Feminino</option></select></div>
              <div className="col-md-6 d-flex align-items-center gap-2">
                {comFiltro && <button type="button" className="btn btn-sm btn-link" onClick={() => setF(SEM_FILTRO)}>Limpar</button>}
                {comFiltro && <span className="small text-muted">{achados.length} encontrado(s){achados.length > mostrados.length ? ` (os primeiros ${mostrados.length})` : ''}</span>}
                <button type="button" className="btn btn-sm btn-theme ms-auto" disabled={!marcados.size || aJuntar} onClick={() => juntar(mostrados.filter((p) => marcados.has(p.id)))}><i className="fa fa-user-plus me-1" />{aJuntar ? 'A pôr…' : `Pôr os escolhidos (${marcados.size})`}</button>
              </div>
            </div>
            {mostrados.length > 0 && (
              <div className="list-group" style={{ maxHeight: 300, overflowY: 'auto' }}>
                <label className="list-group-item small text-muted d-flex gap-2"><input type="checkbox" className="form-check-input" checked={marcados.size > 0 && mostrados.slice(0, vagasLivres).every((p) => marcados.has(p.id))} onChange={(e) => setMarcados(e.target.checked ? new Set(mostrados.slice(0, vagasLivres).map((p) => p.id)) : new Set())} />Escolher todos{Number.isFinite(vagasLivres) ? ` (até às ${vagasLivres} vagas livres)` : ''}</label>
                {mostrados.map((p) => (
                  <div key={p.id} className="list-group-item d-flex align-items-center gap-2">
                    <input type="checkbox" className="form-check-input" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} aria-label={`Escolher ${p.nome}`} />
                    <Foto pessoaId={p.id} fotoId={p.fotoId} nome={p.nome} />
                    <span className="flex-grow-1"><b>{p.postoAbreviatura ? `${p.postoAbreviatura} ` : ''}{p.nome}</b><div className="small text-muted">{[p.nip ? `NIP ${p.nip}` : p.numeroAgente && `Agente ${p.numeroAgente}`, p.ramo, p.unidadeNome || p.unidadeOrigem, p.bi && `BI ${p.bi}`].filter(Boolean).join(' · ')}</div></span>
                    <button type="button" className="btn btn-sm btn-white" disabled={aJuntar} onClick={() => juntar([p])} title="Pôr só este"><i className="fa fa-plus text-success" /></button>
                  </div>
                ))}
              </div>
            )}
            {comFiltro && !achados.length && <div className="small text-muted mt-2">Ninguém com ficha encontrado. <Link to="/estudantes">Registe o estudante</Link> e volte aqui.</div>}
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
