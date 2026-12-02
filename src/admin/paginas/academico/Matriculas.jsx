import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { Aviso, CabecalhoPagina, Carregando, Erro, Painel, Janela } from '../../componentes/Ui'
import FotoConta from '../../componentes/FotoConta'
import { useAnoTrabalho } from '../../anoTrabalho'
import { useSessao } from '../../sessaoContexto'
import { imprimirFichas } from '../pessoal/fichasAcesso'
import { descarregarCsv } from './documentos/csv'
import { t as tx } from '../../../i18n/linguas'

/*
  As matrículas do ano lectivo (o do menu), separadas das turmas: quem está em que turma e em que estado, e matricular
  quem ainda não tem turma neste ano (os estudantes vêm do Sistema de Pessoal; aqui não se regista ninguém).
*/
const ESTADOS = { ativa: 'Activa', suspensa: 'Suspensa', concluida: 'Concluída', anulada: 'Anulada' }
const COR = { ativa: 'bg-success', suspensa: 'bg-warning text-dark', concluida: 'bg-primary', anulada: 'bg-secondary' }
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
// a turma do curso que o Pessoal indica: o mesmo nome, ou a única turma do ano com as mesmas palavras (a lista
// pode escrever o curso de outra maneira: o «18.º» do COAMP)
const palavras = (v) => new Set(semAcento(v).split(/[^a-z]+/).filter((w) => w.length > 3 && !['curso', 'turno', 'para', 'orgaos'].includes(w)))
function turmaDoCurso(turmas, curso) {
  const igual = turmas.find((t) => semAcento(t.nome) === semAcento(curso))
  if (igual) return igual
  const pc = palavras(curso)
  const notas = turmas.map((t) => ({ t, n: [...palavras(t.nome)].filter((w) => pc.has(w)).length })).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n)
  return notas.length && (notas.length === 1 || notas[0].n > notas[1].n) ? notas[0].t : null
}

function Matriculas() {
  const [formato, setFormato] = useState(false)
  const { pode } = useSessao()
  const gerir = pode('academico.gerir')
  const { ano } = useAnoTrabalho()
  const [janela, setJanela] = useState(false)
  const [turmas, setTurmas] = useState(null)
  const [estudantes, setEstudantes] = useState([])
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [filtro, setFiltro] = useState({ curso: '', turma: '', estado: '', ramo: '', posto: '', numero: '', q: '' })
  const [cursos, setCursos] = useState([])
  const [trocar, setTrocar] = useState(null)
  const [nova, setNova] = useState({ turma: '', q: '', escolhidos: [] })
  const [aGravar, setAGravar] = useState(false)
  // sugeridos pelo Pessoal: { [estudanteId]: turmaId } (os marcados para matricular)
  const [marcados, setMarcados] = useState({})

  const carregar = useCallback(() => api('/academico/turmas')
    .then((lista) => Promise.all(lista.filter((t) => t.anoLetivo === ano).map((t) => api(`/academico/turmas/${t.id}`))))
    .then((completas) => { setErro(''); setTurmas(completas.sort((a, b) => a.nome.localeCompare(b.nome))) })
    .catch((e) => setErro(e.message)), [ano])
  useEffect(() => { carregar() }, [carregar])
  useEffect(() => { api('/colecoes/cursos').then(setCursos).catch(() => {}) }, [])
  useEffect(() => { if (gerir) api('/academico/contas?tipo=estudante').then(setEstudantes).catch(() => {}) }, [gerir])

  if (erro) return <Erro texto={erro} onRepetir={carregar} />
  if (!turmas) return <Carregando />

  const linhas = turmas.flatMap((t) => t.matriculas.map((m) => ({ ...m, turma: t })))
  const comTurma = new Set(linhas.filter((m) => m.estado !== 'anulada').map((m) => m.estudante.id))
  const termos = semAcento(filtro.q).split(/\s+/).filter(Boolean)
  // os filtros: o curso, a turma, o estado, o Ramo, o posto, com ou sem número e a procura (nome, NIP, n.º, unidade…)
  const nomeCurso = (id) => cursos.find((c) => c.id === id)?.nome ?? id
  const cursosDoAno = [...new Set(turmas.map((t) => t.curso))].sort((a, b) => nomeCurso(a).localeCompare(nomeCurso(b)))
  const turmasDoCurso = turmas.filter((t) => !filtro.curso || t.curso === filtro.curso)
  const valores = (f) => [...new Set(linhas.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const ramos = valores((m) => m.estudante.dados?.ramo)
  const postos = valores((m) => m.estudante.dados?.posto)
  const vistas = linhas.filter((m) => (!filtro.curso || m.turma.curso === filtro.curso) && (!filtro.turma || String(m.turma.id) === filtro.turma) && (!filtro.estado || m.estado === filtro.estado)
    && (!filtro.ramo || m.estudante.dados?.ramo === filtro.ramo) && (!filtro.posto || m.estudante.dados?.posto === filtro.posto)
    && (!filtro.numero || (filtro.numero === 'sem' ? !m.numero : Boolean(m.numero)))
    && termos.every((x) => semAcento([m.estudante.nome, m.estudante.numero, m.estudante.dados?.nip, m.estudante.dados?.posto, m.estudante.dados?.ramo, m.estudante.dados?.unidade, m.estudante.email, m.numero, m.turma.nome].join(' ')).includes(x)))
  const comFiltros = Object.values(filtro).some(Boolean)
  const semTurma = estudantes.filter((e) => e.ativo !== false && !comTurma.has(e.id))
  const procura = semAcento(nova.q).split(/\s+/).filter(Boolean)
  // os estudantes que o Pessoal diz estarem num curso deste ano e ainda sem turma: a turma proposta
  const sugeridos = semTurma.map((e) => {
    const a = (e.dados?.anosPessoal ?? []).find((x) => x.anoLetivo === ano)
    return a ? { e, curso: a.curso, turma: turmaDoCurso(turmas, a.curso) } : null
  }).filter(Boolean)
  async function matricularSugeridos() {
    setAGravar(true)
    let feitas = 0
    const erros = []
    const fichas = []
    for (const [id, turmaId] of Object.entries(marcados)) {
      if (!turmaId) continue
      try { const m = await api(`/academico/turmas/${turmaId}/matriculas`, { metodo: 'POST', corpo: { estudanteId: Number(id) } }); fichas.push(...(m.fichas ?? [])); feitas++ } catch (x) { erros.push(x.message) }
    }
    setAGravar(false)
    setMarcados({})
    setAviso({ tipo: erros.length ? 'erro' : undefined, texto: [tx('{0} matrícula(s) feita(s).', { 0: feitas }), fichas.length ? tx('{0} conta(s) do portal prontas: imprima as fichas de acesso e entregue-as em mão.', { 0: fichas.length }) : '', ...erros].filter(Boolean).join(' ') })
    if (fichas.length) await imprimirFichas(fichas)
    carregar()
  }
  const candidatos = semTurma.filter((e) => procura.every((x) => semAcento([e.nome, e.numero, e.dados?.nip].join(' ')).includes(x))).slice(0, 50)

  async function remover(m) {
    if (!window.confirm(tx('Tirar {0} da turma {1}? Use só para quem foi matriculado por engano (sem notas). Quem já tem notas: mude o estado para «Anulada».', { 0: m.estudante.nome, 1: m.turma.nome }))) return
    try { await api(`/academico/matriculas/${m.id}`, { metodo: 'DELETE' }); setAviso({ texto: tx('{0} saiu da turma.', { 0: m.estudante.nome }) }); carregar() } catch (e) { setAviso({ tipo: 'erro', texto: e.message }) }
  }
  async function substituir(m, novo) {
    try {
      const r = await api(`/academico/matriculas/${m.id}/substituir`, { metodo: 'POST', corpo: { estudanteId: novo.id } })
      setTrocar(null)
      setAviso({ texto: [tx('{0} entrou no lugar de {1}, com o número {2}.', { 0: novo.nome, 1: m.estudante.nome, 2: r.numero || '—' }), r.anulada ? tx('{0} já tinha notas: a matrícula ficou anulada (no histórico).', { 0: m.estudante.nome }) : ''].filter(Boolean).join(' ') })
      if (r.fichas?.length) await imprimirFichas(r.fichas)
      carregar()
    } catch (e) { setAviso({ tipo: 'erro', texto: e.message }) }
  }
  async function mudarEstado(m, estado) {
    try { await api(`/academico/matriculas/${m.id}`, { metodo: 'PUT', corpo: { estado } }); setAviso({ texto: tx('Matrícula de {0}: {1}.', { 0: m.estudante.nome, 1: tx(ESTADOS[estado]).toLowerCase() }) }); carregar() } catch (e) { setAviso({ tipo: 'erro', texto: e.message }) }
  }
  async function matricular() {
    setAGravar(true)
    let feitas = 0
    const erros = []
    const fichas = []
    for (const id of nova.escolhidos) {
      try { const m = await api(`/academico/turmas/${nova.turma}/matriculas`, { metodo: 'POST', corpo: { estudanteId: id } }); fichas.push(...(m.fichas ?? [])); feitas++ } catch (e) { erros.push(e.message) }
    }
    setAGravar(false)
    setNova({ ...nova, escolhidos: [], q: '' })
    setJanela(false)
    setAviso({ tipo: erros.length ? 'erro' : undefined, texto: [tx('{0} matrícula(s) feita(s).', { 0: feitas }), fichas.length ? tx('{0} conta(s) do portal prontas: imprima as fichas de acesso e entregue-as em mão.', { 0: fichas.length }) : '', ...erros].filter(Boolean).join(' ') })
    if (fichas.length) await imprimirFichas(fichas)
    carregar()
  }
  const exportar = () => descarregarCsv(`matriculas-${ano}`, [[tx('Matrículas do ano lectivo {0}', { 0: ano })], ...(comFiltros ? [[[filtro.curso && nomeCurso(filtro.curso), filtro.turma && turmas.find((t) => String(t.id) === filtro.turma)?.nome, filtro.estado && ESTADOS[filtro.estado], filtro.ramo, filtro.posto, filtro.q].filter(Boolean).join(' · ')]] : []), [], ['N.º', 'N.º de matrícula', 'NIP', 'Posto', 'Nome', 'Ramo', 'Turma', 'Estado'], ...vistas.map((m, i) => [i + 1, m.numero ?? '', m.estudante.dados?.nip ?? '', m.estudante.dados?.posto ?? '', m.estudante.nome, m.estudante.dados?.ramo ?? '', m.turma.nome, ESTADOS[m.estado] ?? m.estado])], { assinaturas: ['O Chefe da Repartição de Administração Escolar'] })
  const contar = (estado) => linhas.filter((m) => m.estado === estado).length

  return (
    <>
      <CabecalhoPagina titulo={tx('Matrículas')} subtitulo={tx('ano lectivo {0} — {1} activa(s), {2} concluída(s) (o ano muda-se no menu)', { 0: ano, 1: contar('ativa'), 2: contar('concluida') })} migalhas={[{ rotulo: tx('Administração Escolar') }, { rotulo: tx('Matrículas') }]}>
        {gerir && <button type="button" className="btn btn-white" onClick={() => setFormato(true)}><i className="fa fa-hashtag me-1" />{tx('Formato do n.º de matrícula')}</button>}
        <button type="button" className="btn btn-white" onClick={exportar}><i className="fa fa-file-excel me-1 text-success" />{tx('Exportar Excel')}</button>
      </CabecalhoPagina>
      {formato && <FormatoMatricula fechar={() => setFormato(false)} feito={(f) => { setFormato(false); setAviso({ texto: tx('Formato guardado: {0}. Os novos números seguem-no; para renumerar uma turma, use «Numerar pela ordem hierárquica» na turma.', { 0: f }) }) }} />}
      {gerir && sugeridos.length > 0 && (
        <Painel titulo={tx('Por matricular: vieram do Sistema de Pessoal com um curso de {0} ({1})', { 0: ano, 1: sugeridos.length })} corpo={false} acoes={<>
          <button type="button" className="btn btn-xs btn-white me-1" onClick={() => setMarcados(Object.fromEntries(sugeridos.filter((x) => x.turma).map((x) => [x.e.id, x.turma.id])))}>{tx('Marcar todos')}</button>
          <button type="button" className="btn btn-xs btn-theme" disabled={!Object.values(marcados).some(Boolean) || aGravar} onClick={matricularSugeridos}><i className="fa fa-user-plus me-1" />{tx('Matricular os marcados ({0})', { 0: Object.values(marcados).filter(Boolean).length })}</button>
        </>}>
          <div className="table-responsive" style={{ maxHeight: 360 }}>
            <table className="table table-sm align-middle mb-0">
              <thead><tr><th style={{ width: 1 }} /><th>{tx('Estudante')}</th><th>{tx('Curso (no Pessoal)')}</th><th>{tx('Turma')}</th></tr></thead>
              <tbody>
                {sugeridos.map((x) => (
                  <tr key={x.e.id}>
                    <td><input type="checkbox" className="form-check-input" checked={Boolean(marcados[x.e.id])} onChange={(ev) => setMarcados({ ...marcados, [x.e.id]: ev.target.checked ? (marcados[x.e.id] || x.turma?.id || turmas[0]?.id) : undefined })} aria-label={tx('Marcar {0}', { 0: x.e.nome })} /></td>
                    <td><b>{[x.e.dados?.posto, x.e.nome].filter(Boolean).join(' ')}</b>{x.e.dados?.nip && <span className="small text-muted"> · NIP {x.e.dados.nip}</span>}</td>
                    <td className="small">{x.curso}</td>
                    <td><select className="form-select form-select-sm" value={marcados[x.e.id] ?? x.turma?.id ?? ''} onChange={(ev) => setMarcados({ ...marcados, [x.e.id]: ev.target.value ? Number(ev.target.value) : undefined })} aria-label={tx('Turma de {0}', { 0: x.e.nome })}>
                      <option value="">{tx('— escolher —')}</option>{turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                    </select></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Painel>
      )}
      <div className="row">
        <div className="col-12">
          {gerir && <div className="mb-3 text-end"><button type="button" className="btn btn-theme" onClick={() => setJanela(true)}><i className="fa fa-plus me-1" />{tx('Matricular')}</button></div>}
          <Painel titulo={tx('Estudantes matriculados')} corpo={false}>
            <div className="d-flex flex-wrap gap-2 p-2 border-bottom">
              <select className="form-select form-select-sm w-auto" value={filtro.curso} onChange={(e) => setFiltro({ ...filtro, curso: e.target.value, turma: '' })} aria-label={tx('Curso')}>
                <option value="">{tx('Todos os cursos')}</option>{cursosDoAno.map((c) => <option key={c} value={c}>{nomeCurso(c)}</option>)}
              </select>
              <select className="form-select form-select-sm w-auto" value={filtro.turma} onChange={(e) => setFiltro({ ...filtro, turma: e.target.value })} aria-label={tx('Turma')}>
                <option value="">{tx('Todas as turmas')}</option>{turmasDoCurso.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
              <select className="form-select form-select-sm w-auto" value={filtro.estado} onChange={(e) => setFiltro({ ...filtro, estado: e.target.value })} aria-label={tx('Estado')}>
                <option value="">{tx('Todos os estados')}</option>{Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{tx(v)}</option>)}
              </select>
              {ramos.length > 0 && <select className="form-select form-select-sm w-auto" value={filtro.ramo} onChange={(e) => setFiltro({ ...filtro, ramo: e.target.value })} aria-label={tx('Ramo')}><option value="">{tx('Todos os Ramos')}</option>{ramos.map((r) => <option key={r} value={r}>{r}</option>)}</select>}
              {postos.length > 0 && <select className="form-select form-select-sm w-auto" value={filtro.posto} onChange={(e) => setFiltro({ ...filtro, posto: e.target.value })} aria-label={tx('Posto')}><option value="">{tx('Todos os postos')}</option>{postos.map((r) => <option key={r} value={r}>{r}</option>)}</select>}
              <select className="form-select form-select-sm w-auto" value={filtro.numero} onChange={(e) => setFiltro({ ...filtro, numero: e.target.value })} aria-label={tx('N.º de matrícula')}><option value="">{tx('Com e sem n.º')}</option><option value="com">{tx('Com n.º de matrícula')}</option><option value="sem">{tx('Sem n.º de matrícula')}</option></select>
              <input className="form-control form-control-sm" style={{ maxWidth: 260 }} placeholder={tx('Procurar (nome, NIP, n.º, Ramo, unidade, e-mail)')} value={filtro.q} onChange={(e) => setFiltro({ ...filtro, q: e.target.value })} aria-label={tx('Procurar')} />
              {comFiltros && <button type="button" className="btn btn-sm btn-link" onClick={() => setFiltro({ curso: '', turma: '', estado: '', ramo: '', posto: '', numero: '', q: '' })}>{tx('Limpar filtros')}</button>}
              <span className="small text-muted ms-auto align-self-center">{tx('{0} de {1}', { 0: vistas.length, 1: linhas.length })}</span>
            </div>
            <div className="table-responsive">
              <table className="table table-sm table-striped align-middle mb-0">
                <thead><tr><th>{tx('Estudante')}</th><th>{tx('N.º de matrícula')}</th><th>{tx('Turma')}</th><th>{tx('Estado')}</th><th /></tr></thead>
                <tbody>
                  {vistas.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">{linhas.length ? tx('Ninguém com estes filtros.') : tx('Ainda não há matrículas neste ano lectivo.')}</td></tr>}
                  {vistas.map((m) => (
                    <tr key={m.id}>
                      <td><div className="d-flex align-items-center gap-2"><FotoConta id={m.estudante.id} nome={m.estudante.nome} temFoto={m.estudante.temFoto} tamanho={30} /><div><b>{[m.estudante.dados?.posto, m.estudante.nome].filter(Boolean).join(' ')}</b><div className="small text-muted">{[m.estudante.dados?.nip && `NIP ${m.estudante.dados.nip}`, m.estudante.numero].filter(Boolean).join(' · ')}</div></div></div></td>
                      <td className="font-monospace small">{m.numero || <span className="text-muted">—</span>}</td>
                      <td>{m.turma.nome}</td>
                      <td>{gerir
                        ? <select className="form-select form-select-sm w-auto" value={m.estado} onChange={(e) => mudarEstado(m, e.target.value)} aria-label={tx('Estado da matrícula de {0}', { 0: m.estudante.nome })}>{Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{tx(v)}</option>)}</select>
                        : <span className={`badge ${COR[m.estado] ?? 'bg-light text-dark'}`}>{tx(ESTADOS[m.estado] ?? m.estado)}</span>}</td>
                      <td className="text-end text-nowrap">
                        <Link to={`/pessoal/registo/${m.estudante.id}/ficha`} className="btn btn-xs btn-white me-1"><i className="fa fa-id-card me-1" />{tx('Ficha')}</Link>
                        <Link to={`/academico/turmas/${m.turma.id}?aba=estudantes`} className="btn btn-xs btn-white"><i className="fa fa-users me-1" />{tx('Turma')}</Link>
                        {gerir && <button type="button" className="btn btn-xs btn-white ms-1" title={tx('Pôr outro estudante no lugar deste (fica com o número de matrícula)')} onClick={() => setTrocar(m)}><i className="fa fa-exchange-alt me-1" />{tx('Substituir')}</button>}
                        {gerir && <button type="button" className="btn btn-xs btn-outline-danger ms-1" title={tx('Tirar da turma (matriculado por engano, sem notas)')} onClick={() => remover(m)}><i className="fa fa-user-minus" /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Painel>
        </div>
        {gerir && janela && (
          <Janela titulo={tx('Matricular')} onFechar={() => setJanela(false)}>
            <label className="form-label fw-bold" htmlFor="mat-turma">{tx('1. Turma')}</label>
            <select id="mat-turma" className="form-select mb-3" value={nova.turma} onChange={(e) => setNova({ ...nova, turma: e.target.value })}>
              <option value="">{turmas.length ? tx('— escolha a turma —') : tx('Não há turmas neste ano lectivo')}</option>
              {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <label className="form-label fw-bold" htmlFor="mat-q">{tx('2. Estudantes sem turma neste ano ({0})', { 0: semTurma.length })}</label>
            <input id="mat-q" className="form-control mb-2" placeholder={tx('Procurar (nome, NIP)')} value={nova.q} onChange={(e) => setNova({ ...nova, q: e.target.value })} />
            <div className="border rounded mb-2" style={{ maxHeight: 280, overflowY: 'auto' }}>
              {candidatos.length === 0 && <div className="small text-muted p-2">{semTurma.length ? tx('Ninguém com esta procura.') : tx('Todos os estudantes já têm turma neste ano. Os estudantes novos vêm do Sistema de Pessoal.')}</div>}
              {candidatos.map((e) => (
                <label key={e.id} className="d-flex align-items-center gap-2 px-2 py-1 border-bottom small">
                  <input type="checkbox" className="form-check-input" checked={nova.escolhidos.includes(e.id)} onChange={(ev) => setNova({ ...nova, escolhidos: ev.target.checked ? [...nova.escolhidos, e.id] : nova.escolhidos.filter((x) => x !== e.id) })} />
                  <span>{[e.dados?.posto, e.nome].filter(Boolean).join(' ')}{e.dados?.nip && <span className="text-muted"> · NIP {e.dados.nip}</span>}</span>
                </label>
              ))}
            </div>
            <button type="button" className="btn btn-theme w-100" disabled={!nova.turma || !nova.escolhidos.length || aGravar} onClick={matricular}>
              <i className={`fa ${aGravar ? 'fa-spinner fa-spin' : 'fa-user-plus'} me-1`} />{tx('Matricular ({0})', { 0: nova.escolhidos.length })}
            </button>
          </Janela>
        )}
      </div>
      {trocar && <Substituir m={trocar} candidatos={semTurma} fechar={() => setTrocar(null)} escolher={(e) => substituir(trocar, e)} />}
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

export default Matriculas

// escolher o estudante que entra no lugar de outro (os que ainda não têm turma neste ano)
function Substituir({ m, candidatos, fechar, escolher }) {
  const [q, setQ] = useState('')
  const termos = semAcento(q).split(/\s+/).filter(Boolean)
  const l = candidatos.filter((e) => termos.every((x) => semAcento([e.nome, e.numero, e.dados?.nip, e.dados?.posto].join(' ')).includes(x))).slice(0, 60)
  return (
    <Janela titulo={tx('Substituir {0}', { 0: m.estudante.nome })} onFechar={fechar}>
      <p className="small text-muted">{tx('Quem entra fica na turma {0} com o n.º de matrícula {1}. {2} sai da turma (se já tinha notas, a matrícula fica anulada, no histórico).', { 0: m.turma.nome, 1: m.numero || '—', 2: m.estudante.nome })}</p>
      <input className="form-control mb-2" autoFocus placeholder={tx('Procurar (nome, NIP)')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('Procurar')} />
      <div className="border rounded" style={{ maxHeight: 320, overflowY: 'auto' }}>
        {l.length === 0 && <div className="small text-muted p-2">{candidatos.length ? tx('Ninguém com esta procura.') : tx('Não há estudantes sem turma neste ano. Os estudantes novos vêm do Sistema de Pessoal.')}</div>}
        {l.map((e) => (
          <button key={e.id} type="button" className="d-block w-100 text-start btn btn-light rounded-0 border-bottom small" onClick={() => { if (window.confirm(tx('{0} entra no lugar de {1}?', { 0: e.nome, 1: m.estudante.nome }))) escolher(e) }}>
            <b>{[e.dados?.posto, e.nome].filter(Boolean).join(' ')}</b>{e.dados?.nip && <span className="text-muted"> · NIP {e.dados.nip}</span>}
          </button>
        ))}
      </div>
    </Janela>
  )
}

// o formato do número de matrícula da Escola (com a pré-visualização)
function FormatoMatricula({ fechar, feito }) {
  const [f, setF] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api('/academico/formato-matricula').then(setF).catch((e) => setErro(e.message)) }, [])
  const exemplo = (v) => String(v ?? '').replaceAll('{ANOS}', '2026-2027').replaceAll('{ANO}', '2026').replaceAll('{SIGLA}', 'CSCD').replaceAll('{EDICAO}', '32').replaceAll('{SEQ4}', '0007').replaceAll('{SEQ}', '007')
  const guardar = () => api('/academico/formato-matricula', { metodo: 'PUT', corpo: { formato: f.formato } }).then((r) => feito(r.formato)).catch((e) => setErro(e.message))
  return (
    <Janela titulo={tx('Formato do número de matrícula')} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" onClick={guardar} disabled={!f}>{tx('Guardar')}</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      {!f ? <Carregando compacta /> : <>
        <label className="form-label fw-bold" htmlFor="fm-f">{tx('Formato')}</label>
        <input id="fm-f" className="form-control font-monospace mb-2" value={f.formato} onChange={(e) => setF({ ...f, formato: e.target.value })} />
        <div className="mb-3">{tx('Exemplo')}: <b className="font-monospace">{exemplo(f.formato)}</b> <button type="button" className="btn btn-link btn-sm" onClick={() => setF({ ...f, formato: f.padrao })}>{tx('Repor o padrão')}</button></div>
        <table className="table table-sm small mb-0">
          <tbody>
            <tr><td className="font-monospace">{'{ANO}'}</td><td>{tx('o 1.º ano do ano lectivo (2026)')}</td></tr>
            <tr><td className="font-monospace">{'{ANOS}'}</td><td>{tx('o ano lectivo (2026-2027)')}</td></tr>
            <tr><td className="font-monospace">{'{SIGLA}'}</td><td>{tx('a sigla do curso (CSCD)')}</td></tr>
            <tr><td className="font-monospace">{'{EDICAO}'}</td><td>{tx('a edição do curso (32)')}</td></tr>
            <tr><td className="font-monospace">{'{SEQ}'} / {'{SEQ4}'}</td><td>{tx('o número de ordem na turma (007 / 0007) — obrigatório')}</td></tr>
          </tbody>
        </table>
      </>}
    </Janela>
  )
}
