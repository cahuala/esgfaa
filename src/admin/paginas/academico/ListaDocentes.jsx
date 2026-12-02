import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { useAnoTrabalho } from '../../anoTrabalho'
import { Aviso, CabecalhoPagina, Carregando, Erro, Janela, Painel } from '../../componentes/Ui'
import EscolhaPesquisa from '../../componentes/EscolhaPesquisa'
import { imprimirFichas } from '../pessoal/fichasAcesso'
import { PAPEIS_DOCENCIA } from './comum'
import { t as tx } from '../../../i18n/linguas'

/*
  A lista dos docentes de um ano lectivo, com o circuito de aprovação:
    1. a Repartição de Administração Escolar escolhe o docente (vindo do Pessoal e Quadros), o curso, a turma (se o
       curso tiver mais de uma) e a disciplina, e põe-no na lista; depois envia ao Director de Ensino;
    2. o Director de Ensino revê — tira, acrescenta, troca — e aprova (vai ao Comandante) ou devolve à Repartição;
    3. o Comandante revê (também pode alterar) e aprova — os docentes ficam nas cadeiras e têm acesso ao portal (quem
       já tinha conta passa a ver as cadeiras desse ano) — ou manda mudar: volta ao Director.
  Enquanto a lista está com o Director ou com o Comandante, só eles a alteram. Todas as escolhas permitem escrever.
*/
const ESTADOS = {
  rae: ['bg-secondary', tx('Em preparação na Repartição de Administração Escolar')],
  devolvida: ['bg-warning text-dark', tx('Devolvida à Repartição pelo Director de Ensino')],
  director: ['bg-info text-dark', tx('Com o Director de Ensino')],
  devolvida_director: ['bg-warning text-dark', tx('Com o Director de Ensino — o Comandante mandou mudar')],
  pendente: ['bg-primary', tx('Com o Comandante')],
  aprovada: ['bg-success', tx('Aprovada pelo Comandante')],
  rejeitada: ['bg-danger', tx('Rejeitada pelo Comandante: faça uma lista nova')],
}
const ACCOES = {
  enviada_director: tx('Enviada ao Director de Ensino'), aprovada_director: tx('Aprovada pelo Director de Ensino e enviada ao Comandante'), devolvida_rae: tx('Devolvida à Repartição pelo Director'),
  devolvida_director: tx('O Comandante mandou mudar (voltou ao Director)'), aprovada_comandante: tx('Aprovada pelo Comandante'), rejeitada: tx('Rejeitada pelo Comandante'),
}
const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '')
const VAZIO = { docente: '', curso: '', turma: '', cadeira: '', papel: 'regente', horas: '' }

export default function ListaDocentes() {
  const { pode } = useSessao()
  const [params, setParams] = useSearchParams()
  const { ano: anoTrabalho, anos, mudar } = useAnoTrabalho()
  const ano = params.get('ano') || anoTrabalho
  const [d, setD] = useState(null)
  const [estado, setEstado] = useState(null)
  const [docentes, setDocentes] = useState([])
  const [doAno, setDoAno] = useState(new Set())
  const [cursos, setCursos] = useState([])
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [f, setF] = useState(VAZIO)
  const [q, setQ] = useState('')
  const [trocar, setTrocar] = useState(null)
  const [decidir, setDecidir] = useState(null) // { tipo: 'devolver' | 'mudar' | 'aprovar_comandante' }
  const falhou = (e) => setAviso({ tipo: 'erro', texto: e.message })
  const carregar = useCallback(() => {
    api('/academico/alocacao').then(setD).catch((e) => setErro(e.message))
    if (ano) api(`/academico/distribuicao/estado?anoLetivo=${encodeURIComponent(ano)}`).then(setEstado).catch(() => setEstado({ estado: 'rae', passos: [] }))
  }, [ano])
  useEffect(() => { carregar() }, [carregar])
  useEffect(() => {
    api('/academico/contas?tipo=docente').then((l) => setDocentes(l.filter((x) => x.ativo !== false))).catch(() => {})
    api('/colecoes/cursos').then(setCursos).catch(() => {})
  }, [])
  useEffect(() => { if (ano) api(`/academico/contas?tipo=docente&anoLetivo=${encodeURIComponent(ano)}`).then((l) => setDoAno(new Set(l.map((x) => x.id)))).catch(() => {}) }, [ano])

  const cadeiras = useMemo(() => (d?.cadeiras ?? []).filter((c) => c.turma?.anoLetivo === ano), [d, ano])
  if (erro) return <Erro texto={erro} />
  if (!d || !estado) return <Carregando />

  const e = estado.estado ?? 'rae'
  const fechado = anos.find((a) => a.id === ano)?.fechado
  // quem pode alterar agora (o mesmo que o servidor verifica)
  const podeAlterar = ['director', 'devolvida_director'].includes(e) ? pode('academico.distribuir') : e === 'pendente' ? pode('academico.homologar') : pode('academico.gerir')
  const nomeCurso = (id) => cursos.find((c) => c.id === id)?.nome ?? id
  const turmasAno = [...new Map(cadeiras.map((c) => [c.turma.id, c.turma])).values()]
  const cursosAno = [...new Set(turmasAno.map((t) => t.curso))]
  const turmasDoCurso = turmasAno.filter((t) => t.curso === f.curso)
  const turmaEscolhida = f.turma || (turmasDoCurso.length === 1 ? String(turmasDoCurso[0].id) : '')
  const cadeirasDaTurma = cadeiras.filter((c) => String(c.turma.id) === turmaEscolhida)
  const nomeDocente = (x) => [x.dados?.posto, x.nome].filter(Boolean).join(' ')
  const opDocentes = [...docentes].sort((a, b) => doAno.has(b.id) - doAno.has(a.id)).map((x) => ({ valor: x.id, rotulo: nomeDocente(x), detalhe: [x.dados?.nip && `NIP ${x.dados.nip}`, x.dados?.unidade || x.dados?.departamento, doAno.has(x.id) && tx('na lista do Pessoal deste ano'), x.dados?.docentePendente === 'sim' && tx('por despachar no Pessoal')].filter(Boolean).join(' · ') }))

  // a cadeira recebe a lista que já tem mais o docente novo (ou sem o que sai, ou com a troca)
  const gravarCadeira = async (c, lista, texto) => {
    try {
      const r = await api(`/academico/cadeiras/${c.id}/docentes`, { metodo: 'PUT', corpo: { docentes: lista.map((x) => ({ docenteId: x.id, papel: x.papel, horas: Number(x.horas) || 0 })) } })
      if (r.fichas?.length) await imprimirFichas(r.fichas)
      setAviso({ texto })
      carregar()
    } catch (x) { falhou(x) }
  }
  // a alocação já traz os aprovados e os propostos juntos (cada um com o estado)
  const todosDa = (c) => c.docentes ?? []
  const porNaLista = () => {
    const c = cadeiras.find((x) => String(x.id) === String(f.cadeira))
    const doc = docentes.find((x) => String(x.id) === String(f.docente))
    if (!c || !doc) return
    if (todosDa(c).some((x) => x.id === doc.id)) { falhou(new Error(tx('{0} já está nesta disciplina.', { 0: doc.nome }))); return }
    const lista = todosDa(c).map((x) => ({ ...x, papel: f.papel === 'regente' && x.papel === 'regente' ? 'assistente' : x.papel }))
    gravarCadeira(c, [...lista, { id: doc.id, papel: f.papel, horas: f.horas || c.horas || 0 }], tx('{0} posto em {1}.', { 0: doc.nome, 1: c.nome }))
    setF({ ...f, cadeira: '', horas: '' })
  }
  const tirar = (c, x) => window.confirm(tx('Tirar {0} de {1}?', { 0: x.nome, 1: c.nome })) && gravarCadeira(c, todosDa(c).filter((y) => y.id !== x.id), tx('{0} saiu de {1}.', { 0: x.nome, 1: c.nome }))
  const trocarPor = (novo) => {
    const { c, x } = trocar
    setTrocar(null)
    gravarCadeira(c, todosDa(c).filter((y) => y.id !== novo.id).map((y) => (y.id === x.id ? { ...y, id: novo.id } : y)), tx('{0} entrou no lugar de {1} em {2}.', { 0: novo.nome, 1: x.nome, 2: c.nome }))
  }
  const accao = async (caminho, corpo, texto) => {
    try { await api(caminho, { metodo: 'POST', corpo }); setAviso({ texto }); setDecidir(null); carregar() } catch (x) { falhou(x) }
  }

  // a lista por docente (com as disciplinas), com a procura
  const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const porDocente = new Map()
  for (const c of cadeiras) for (const x of todosDa(c)) {
    const k = x.id
    if (!porDocente.has(k)) porDocente.set(k, { id: k, nome: x.nome, posto: x.posto, linhas: [] })
    porDocente.get(k).linhas.push({ c, x })
  }
  const termos = sem(q).split(/\s+/).filter(Boolean)
  const linhas = [...porDocente.values()].filter((p) => termos.every((t) => sem([p.nome, p.posto, ...p.linhas.flatMap(({ c }) => [c.nome, c.codigo, c.turma.nome, nomeCurso(c.turma.curso)])].join(' ')).includes(t))).sort((a, b) => a.nome.localeCompare(b.nome))
  const semDocente = cadeiras.filter((c) => !todosDa(c).length)
  const horas = (p) => p.linhas.reduce((s, { x }) => s + (Number(x.horas) || 0), 0)

  return (
    <>
      <CabecalhoPagina titulo={tx('Lista dos docentes do ano lectivo')} subtitulo={tx('docentes do Pessoal nas disciplinas de cada curso; Director de Ensino e Comandante aprovam')} migalhas={[{ rotulo: tx('Administração Escolar') }, { rotulo: tx('Lista dos docentes') }]}>
        <div style={{ minWidth: 200 }}><EscolhaPesquisa opcoes={anos.map((a) => ({ valor: a.id, rotulo: `${tx('Ano lectivo')} ${a.id}`, detalhe: a.atual ? tx('actual') : a.fechado ? tx('fechado') : '' }))} valor={ano} aoMudar={(v) => { if (v) { mudar(v); setParams({}) } }} limpar={false} rotulo={tx('Ano lectivo')} /></div>
        <Link to={`/academico/documentos/distribuicao?ano=${encodeURIComponent(ano)}`} className="btn btn-white"><i className="fa fa-print me-1" />{tx('Imprimir a lista')}</Link>
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />

      {/* o circuito: com quem está a lista e o que cada um pode fazer */}
      <div className="card mb-3"><div className="card-body d-flex flex-wrap align-items-center gap-2">
        <span className={`badge fs-6 ${ESTADOS[e]?.[0] ?? 'bg-secondary'}`}>{ESTADOS[e]?.[1] ?? e}</span>
        {estado.motivo && ['devolvida', 'devolvida_director', 'rejeitada'].includes(e) && <span className="text-danger"><b>{e === 'devolvida' ? tx('Observações do Director') : tx('Recomendações do Comandante')}:</b> {estado.motivo}</span>}
        {e === 'aprovada' && estado.recomendacoes && <span><b>{tx('Recomendações do Comandante')}:</b> {estado.recomendacoes}</span>}
        <span className="ms-auto d-flex flex-wrap gap-2">
          {!fechado && ['rae', 'devolvida', 'aprovada', 'rejeitada'].includes(e) && pode('academico.gerir') && <button type="button" className="btn btn-theme" onClick={() => window.confirm(tx('Enviar a lista dos docentes de {0} ao Director de Ensino? Enquanto estiver com ele, só ele a altera.', { 0: ano })) && accao('/academico/distribuicao', { anoLetivo: ano }, tx('Enviada ao Director de Ensino.'))}><i className="fa fa-paper-plane me-1" />{tx('Enviar ao Director de Ensino')}</button>}
          {['director', 'devolvida_director'].includes(e) && pode('academico.distribuir') && <>
            <button type="button" className="btn btn-success" onClick={() => setDecidir({ tipo: 'aprovar_director' })}><i className="fa fa-check me-1" />{tx('Aprovar e enviar ao Comandante')}</button>
            <button type="button" className="btn btn-outline-warning" onClick={() => setDecidir({ tipo: 'devolver' })}><i className="fa fa-undo me-1" />{tx('Devolver à Repartição')}</button>
          </>}
          {e === 'pendente' && pode('academico.homologar') && <>
            <button type="button" className="btn btn-success" onClick={() => setDecidir({ tipo: 'aprovar_comandante' })}><i className="fa fa-stamp me-1" />{tx('Aprovar a lista')}</button>
            <button type="button" className="btn btn-outline-warning" onClick={() => setDecidir({ tipo: 'mudar' })}><i className="fa fa-undo me-1" />{tx('Mandar mudar (volta ao Director)')}</button>
          </>}
        </span>
        {(estado.passos ?? []).length > 0 && (
          <details className="w-100 small mt-1"><summary>{tx('Passos ({0})', { 0: estado.passos.length })}</summary>
            <ol className="mb-0 mt-1">{estado.passos.map((p, i) => <li key={i}>{dataHora(p.em)} — <b>{ACCOES[p.acao] ?? p.acao}</b> ({p.quem}){p.motivo && `: ${p.motivo}`}</li>)}</ol>
          </details>
        )}
      </div></div>

      {podeAlterar && !fechado && (
        <Painel titulo={<><i className="fa fa-user-plus me-2" />{tx('Pôr um docente na lista')}</>}>
          <div className="row g-2 align-items-end">
            <div className="col-xl-4 col-md-6"><label className="form-label small fw-bold" htmlFor="ld-doc">{tx('Docente (do Pessoal e Quadros)')}</label><EscolhaPesquisa id="ld-doc" opcoes={opDocentes} valor={f.docente} aoMudar={(v) => setF({ ...f, docente: v })} placeholder={tx('Escreva o nome, o posto ou o NIP…')} /></div>
            <div className="col-xl-3 col-md-6"><label className="form-label small fw-bold" htmlFor="ld-curso">{tx('Curso')}</label><EscolhaPesquisa id="ld-curso" opcoes={cursosAno.map((c) => ({ valor: c, rotulo: nomeCurso(c) }))} valor={f.curso} aoMudar={(v) => setF({ ...f, curso: v, turma: '', cadeira: '' })} /></div>
            {turmasDoCurso.length > 1 && <div className="col-xl-2 col-md-4"><label className="form-label small fw-bold" htmlFor="ld-turma">{tx('Turma')}</label><EscolhaPesquisa id="ld-turma" opcoes={turmasDoCurso.map((t) => ({ valor: String(t.id), rotulo: t.nome }))} valor={f.turma} aoMudar={(v) => setF({ ...f, turma: v, cadeira: '' })} /></div>}
            <div className="col-xl-3 col-md-8"><label className="form-label small fw-bold" htmlFor="ld-cad">{tx('Disciplina')}</label><EscolhaPesquisa id="ld-cad" desactivado={!turmaEscolhida} opcoes={cadeirasDaTurma.map((c) => ({ valor: String(c.id), rotulo: c.nome, detalhe: [c.codigo, c.horas && `${c.horas} h`, todosDa(c).map((x) => x.nome).join(', ')].filter(Boolean).join(' · ') }))} valor={f.cadeira} aoMudar={(v) => setF({ ...f, cadeira: v })} placeholder={turmaEscolhida ? tx('Escreva o nome da disciplina…') : tx('Escolha primeiro o curso')} /></div>
            <div className="col-xl-2 col-md-4"><label className="form-label small fw-bold" htmlFor="ld-papel">{tx('Papel')}</label><EscolhaPesquisa id="ld-papel" limpar={false} opcoes={Object.entries(PAPEIS_DOCENCIA).map(([k, v]) => ({ valor: k, rotulo: v }))} valor={f.papel} aoMudar={(v) => setF({ ...f, papel: v || 'regente' })} /></div>
            <div className="col-xl-2 col-md-3"><label className="form-label small fw-bold" htmlFor="ld-horas">{tx('Horas')}</label><input id="ld-horas" type="number" min={0} className="form-control" value={f.horas} onChange={(ev) => setF({ ...f, horas: ev.target.value })} placeholder={cadeiras.find((c) => String(c.id) === String(f.cadeira))?.horas ?? ''} /></div>
            <div className="col-xl-2 col-md-3 d-grid"><button type="button" className="btn btn-theme" disabled={!f.docente || !f.cadeira} onClick={porNaLista}><i className="fa fa-plus me-1" />{tx('Pôr na lista')}</button></div>
          </div>
          {e === 'pendente' && <div className="small text-muted mt-2">{tx('O que o Comandante altera aqui fica proposto e entra em vigor quando ele aprovar a lista.')}</div>}
        </Painel>
      )}
      {!podeAlterar && !fechado && <div className="alert alert-light border small"><i className="fa fa-lock me-1" />{e === 'pendente' ? tx('A lista está com o Comandante: só ele a altera agora.') : ['director', 'devolvida_director'].includes(e) ? tx('A lista está com o Director de Ensino: só ele a altera agora.') : tx('Só a Repartição de Administração Escolar altera a lista nesta fase.')}</div>}

      <Painel titulo={tx('Docentes de {0} ({1})', { 0: ano, 1: porDocente.size })} corpo={false} acoes={<input type="search" className="form-control form-control-sm" style={{ width: 260 }} placeholder={tx('Procurar docente, disciplina, turma, curso…')} value={q} onChange={(ev) => setQ(ev.target.value)} aria-label={tx('Procurar')} />}>
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead><tr><th>{tx('Docente')}</th><th>{tx('Disciplinas (curso · turma · papel · horas)')}</th><th className="text-end">{tx('Horas')}</th></tr></thead>
            <tbody>
              {linhas.length === 0 && <tr><td colSpan={3} className="text-center text-muted py-4">{porDocente.size ? tx('Ninguém com esta procura.') : tx('Ainda não há docentes na lista deste ano. Ponha o primeiro acima.')}</td></tr>}
              {linhas.map((p) => (
                <tr key={p.id}>
                  <td style={{ minWidth: 220 }}><b>{[p.posto, p.nome].filter(Boolean).join(' ')}</b></td>
                  <td>
                    {p.linhas.map(({ c, x }) => (
                      <div key={c.id} className="d-flex align-items-center gap-2 py-1 border-bottom small">
                        <span className="flex-grow-1"><b>{c.nome}</b> <span className="text-muted">· {nomeCurso(c.turma.curso)} · {c.turma.nome} · {PAPEIS_DOCENCIA[x.papel] ?? x.papel} · {x.horas} h</span>{x.estado === 'proposta' ? <span className="badge bg-warning text-dark ms-1">{tx('proposto')}</span> : <span className="badge bg-success ms-1">{tx('aprovado')}</span>}</span>
                        {podeAlterar && !fechado && <>
                          <button type="button" className="btn btn-xs btn-white" onClick={() => setTrocar({ c, x })} title={tx('Trocar por outro docente')}><i className="fa fa-exchange-alt" /></button>
                          <button type="button" className="btn btn-xs btn-outline-danger" onClick={() => tirar(c, x)} title={tx('Tirar')}><i className="fa fa-times" /></button>
                        </>}
                      </div>
                    ))}
                  </td>
                  <td className="text-end fw-bold">{horas(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {semDocente.length > 0 && <div className="p-3 small border-top"><b className="text-warning">{tx('Disciplinas ainda sem docente ({0})', { 0: semDocente.length })}:</b> {semDocente.map((c) => `${c.nome} (${c.turma.nome})`).join(' · ')}</div>}
      </Painel>

      {trocar && (
        <Janela titulo={tx('Trocar {0} em {1}', { 0: trocar.x.nome, 1: trocar.c.nome })} onFechar={() => setTrocar(null)}>
          <p className="small text-muted">{tx('Quem entra fica com o papel e as horas. Fica proposto até o Comandante aprovar a lista.')}</p>
          <EscolhaPesquisa opcoes={opDocentes.filter((o) => o.valor !== trocar.x.id)} valor="" aoMudar={(v) => { const n = docentes.find((y) => y.id === v); if (n) trocarPor(n) }} placeholder={tx('Escreva o nome do docente que entra…')} />
        </Janela>
      )}
      {decidir && <Decidir tipo={decidir.tipo} ano={ano} fechar={() => setDecidir(null)} accao={accao} />}
    </>
  )
}

// as decisões com observações (o Director devolve; o Comandante manda mudar ou aprova com recomendações)
function Decidir({ tipo, ano, fechar, accao }) {
  const [m, setM] = useState('')
  const T = {
    aprovar_director: [tx('Aprovar e enviar ao Comandante'), tx('Observações para o Comandante (opcional)'), false, () => accao('/academico/distribuicao/director', { anoLetivo: ano, decisao: 'aprovar', motivo: m }, tx('Aprovada e enviada ao Comandante.'))],
    devolver: [tx('Devolver à Repartição'), tx('O que a Repartição deve corrigir'), true, () => accao('/academico/distribuicao/director', { anoLetivo: ano, decisao: 'devolver', motivo: m }, tx('Devolvida à Repartição de Administração Escolar.'))],
    aprovar_comandante: [tx('Aprovar a lista dos docentes'), tx('Recomendações (opcional)'), false, () => accao(`/publicacoes/distribuicao_docente/${encodeURIComponent(ano)}/decisao`, { decisao: 'aprovar', motivo: m }, tx('Lista aprovada: os docentes ficam nas cadeiras e têm acesso ao portal.'))],
    mudar: [tx('Mandar mudar a lista'), tx('O que deve mudar (o Director de Ensino vê)'), true, () => accao(`/publicacoes/distribuicao_docente/${encodeURIComponent(ano)}/decisao`, { decisao: 'refazer', motivo: m }, tx('A lista voltou ao Director de Ensino.'))],
  }[tipo]
  return (
    <Janela titulo={T[0]} onFechar={fechar} rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={T[2] && m.trim().length < 3} onClick={T[3]}>{T[0]}</button></>}>
      <label className="form-label" htmlFor="dc-m">{T[1]}</label>
      <textarea id="dc-m" className="form-control" rows={4} value={m} onChange={(e) => setM(e.target.value)} autoFocus />
    </Janela>
  )
}
