import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../../api'
import { Carregando, Erro } from '../../../componentes/Ui'
import FotoConta from '../../../componentes/FotoConta'
import { numeroDe, postoOuCivil } from '../../../componentes/identificacao'
import { useAnoTrabalho } from '../../../anoTrabalho'
import Documento from './Documento'
import { LISTAS } from './tiposDocumentosAno'
import { descarregarCsv } from './csv'

/*
  As listas do ano lectivo para imprimir (ou descarregar em Word e Excel): dos docentes (do ano, com as cadeiras e as
  horas; telefónica; por cadeira) e dos discentes (com fotografia; por Ramo, por posto, por unidade de origem;
  aniversariantes; finalistas com a média e a menção; notas em falta; faltas). Os dados pessoais vêm ao vivo do Pessoal.
*/
const RAMOS = { EXE: 'Exército', FAN: 'Força Aérea Nacional', MGA: 'Marinha de Guerra Angolana', PNA: 'Polícia Nacional' }
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const ramoDe = (e) => (e.dados?.origem === 'policia' ? 'Polícia Nacional' : e.dados?.origem === 'estrangeiro' ? `Estrangeiro${e.dados?.pais ? ` — ${e.dados.pais}` : ''}` : e.dados?.origem === 'civil' ? 'Civil' : RAMOS[e.dados?.ramo] ?? (e.dados?.ramo || 'Sem Ramo indicado'))
const disciplinas = (d) => [...new Set(d.cadeiras.map((c) => c.nome))]
const n2 = (i) => String(i + 1).padStart(2, '0')
const valor = (v) => (v === null || v === undefined ? '—' : Number(v).toFixed(2).replace('.', ','))
const mesDe = (v) => (v ? Number(String(v).slice(5, 7)) - 1 : -1)

// agrupa mantendo a ordem (hierárquica) de dentro de cada grupo
function agrupar(lista, chave) {
  const m = new Map()
  for (const x of lista) { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x) }
  return [...m.entries()]
}

export default function Listas() {
  const [params, setParams] = useSearchParams()
  const { ano: anoTrabalho } = useAnoTrabalho()
  const ano = params.get('ano') ?? anoTrabalho
  const tipo = LISTAS[params.get('tipo')] ? params.get('tipo') : 'docentes'
  const turmaF = params.get('turma') ?? ''
  const mes = Number(params.get('mes') ?? new Date().getMonth())
  const comFoto = params.get('foto') !== '0'
  const [resp, setResp] = useState(null) // { chave, dados }
  const [extraResp, setExtraResp] = useState(null) // { chave, dados }
  const [erro, setErro] = useState('')
  const mudar = (k, v) => { const p = new URLSearchParams(params); if (v === '' || v === null) p.delete(k); else p.set(k, v); setParams(p) }
  const precisaPessoal = ['docentes_tel', 'aniversariantes', 'por_unidade'].includes(tipo)
  const chave = `${ano}|${precisaPessoal}`
  useEffect(() => {
    if (!ano) return
    api(`/academico/listas?anoLetivo=${encodeURIComponent(ano)}${precisaPessoal ? '&pessoal=1' : ''}`).then((x) => setResp({ chave: `${ano}|${precisaPessoal}`, dados: x })).catch((e) => setErro(e.message))
  }, [ano, precisaPessoal])
  const d = resp?.chave === chave ? resp.dados : null
  // as listas que vêm de outros cálculos: os finalistas (por turma) e os indicadores (notas em falta, faltas)
  const chaveExtra = `${tipo}|${ano}`
  useEffect(() => {
    if (!d) return
    if (tipo === 'finalistas') Promise.all(d.turmas.map((t) => api(`/academico/turmas/${t.id}/finalistas`).catch(() => null))).then((l) => setExtraResp({ chave: `${tipo}|${ano}`, dados: l.filter(Boolean) }))
    else if (['notas_falta', 'faltas'].includes(tipo)) api(`/academico/indicadores?anoLetivo=${encodeURIComponent(ano)}`).then((x) => setExtraResp({ chave: `${tipo}|${ano}`, dados: x })).catch((e) => setErro(e.message))
  }, [tipo, d, ano])
  const extra = extraResp?.chave === chaveExtra ? extraResp.dados : null

  const discentes = useMemo(() => (d?.discentes ?? []).filter((e) => !turmaF || String(e.turmaId) === turmaF), [d, turmaF])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />
  const def = LISTAS[tipo]
  const foto = (x) => (comFoto ? <td className="of-centro" style={{ width: 40 }}><FotoConta id={x.id} nome={x.nome} temFoto={x.temFoto ?? true} tamanho={30} /></td> : null)
  const thFoto = comFoto ? <th style={{ width: 40 }}>Foto</th> : null
  const turmaNome = d.turmas.find((t) => String(t.id) === turmaF)?.nome
  let conteudo = null
  let linhasCsv = []
  let subtitulo = `Ano lectivo ${ano}${turmaNome ? ` · ${turmaNome}` : ''}`

  if (tipo === 'docentes') {
    const l = d.docentes
    subtitulo += ` · ${l.length} docente(s)`
    linhasCsv = [['N.º', 'Posto', 'Nome', 'NIP / N.º agente', 'Disciplinas', 'Horas'], ...l.map((x, i) => [i + 1, postoOuCivil(x), x.nome, numeroDe(x) || x.nip, disciplinas(x).join('; '), x.horas])]
    conteudo = (
      <table>
        <colgroup>{comFoto && <col style={{ width: '6%' }} />}<col style={{ width: '5%' }} /><col style={{ width: '14%' }} /><col style={{ width: '27%' }} /><col style={{ width: '12%' }} /><col /><col style={{ width: '7%' }} /></colgroup>
        <thead><tr>{thFoto}<th className="of-num">N.º</th><th>Posto</th><th>Nome</th><th>NIP / N.º agente</th><th>Disciplinas</th><th className="of-centro">Horas</th></tr></thead>
        <tbody>{l.map((x, i) => <tr key={x.id}>{foto(x)}<td className="of-num">{n2(i)}</td><td>{postoOuCivil(x)}</td><td>{x.nome}</td><td>{numeroDe(x) || x.nip}</td><td>{disciplinas(x).map((n) => <div key={n}>{n}</div>)}</td><td className="of-centro">{x.horas}</td></tr>)}</tbody>
        <tfoot><tr><th colSpan={comFoto ? 6 : 5} className="text-end">Total de horas</th><th className="of-centro">{l.reduce((s, x) => s + x.horas, 0)}</th></tr></tfoot>
      </table>
    )
  } else if (tipo === 'docentes_tel') {
    const l = d.docentes
    linhasCsv = [['N.º', 'Posto', 'Nome', 'Telefone', 'E-mail'], ...l.map((x, i) => [i + 1, postoOuCivil(x), x.nome, x.dados?.telefone ?? '', x.email])]
    conteudo = (
      <table>
        <colgroup>{comFoto && <col style={{ width: '6%' }} />}<col style={{ width: '5%' }} /><col style={{ width: '16%' }} /><col style={{ width: '33%' }} /><col style={{ width: '16%' }} /><col /></colgroup>
        <thead><tr>{thFoto}<th className="of-num">N.º</th><th>Posto</th><th>Nome</th><th>Telefone</th><th>Correio electrónico</th></tr></thead>
        <tbody>{l.map((x, i) => <tr key={x.id}>{foto(x)}<td className="of-num">{n2(i)}</td><td>{postoOuCivil(x)}</td><td>{x.nome}</td><td>{x.dados?.telefone || ''}</td><td>{/@pessoal\.interno$/.test(x.email) ? '' : x.email}</td></tr>)}</tbody>
      </table>
    )
  } else if (tipo === 'docentes_cadeira') {
    // turma → cadeira → regente e assistentes
    const porTurma = new Map()
    for (const x of d.docentes) for (const c of x.cadeiras) {
      if (turmaNome && c.turma !== turmaNome) continue
      const t = porTurma.get(c.turma) ?? new Map(); porTurma.set(c.turma, t)
      const cad = t.get(c.nome) ?? { regente: [], assistentes: [], horas: 0 }; t.set(c.nome, cad)
      const nome = `${postoOuCivil(x)} ${x.nome}`.trim()
      if (String(c.papel).toLowerCase().startsWith('regente')) cad.regente.push(nome); else cad.assistentes.push(nome)
      cad.horas += c.horas
    }
    const turmas = [...porTurma.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    linhasCsv = [['Turma', 'Cadeira', 'Regente', 'Assistentes', 'Horas'], ...turmas.flatMap(([t, m]) => [...m.entries()].map(([c, x]) => [t, c, x.regente.join('; '), x.assistentes.join('; '), x.horas]))]
    conteudo = (
      <table>
        <colgroup><col style={{ width: '32%' }} /><col style={{ width: '28%' }} /><col /><col style={{ width: '8%' }} /></colgroup>
        <thead><tr><th>Cadeira</th><th>Regente</th><th>Assistentes</th><th className="of-centro">Horas</th></tr></thead>
        <tbody>{turmas.map(([t, m]) => [
          <tr key={t} className="of-docente"><td colSpan={4}>{t}</td></tr>,
          ...[...m.entries()].map(([c, x]) => <tr key={t + c}><td>{c}</td><td>{x.regente.map((n) => <div key={n}>{n}</div>)}</td><td>{x.assistentes.map((n) => <div key={n}>{n}</div>)}</td><td className="of-centro">{x.horas}</td></tr>),
        ])}</tbody>
      </table>
    )
    if (d.semDocente.length) conteudo = <>{conteudo}<p className="small">Cadeiras ainda sem docente: {[...new Set(d.semDocente.filter((c) => !turmaNome || c.turma === turmaNome).map((c) => c.nome))].join(', ')}.</p></>
  } else if (['discentes_foto', 'por_ramo', 'por_posto', 'por_unidade'].includes(tipo)) {
    const chave = { discentes_foto: (e) => e.cursoNome ?? e.curso, por_ramo: ramoDe, por_posto: (e) => postoOuCivil(e) || 'Sem posto indicado', por_unidade: (e) => e.dados?.departamento || 'Unidade não indicada' }[tipo]
    const grupos = agrupar(discentes, chave)
    if (tipo !== 'discentes_foto') grupos.sort((a, b) => b[1].length - a[1].length)
    subtitulo += ` · ${discentes.length} discente(s)`
    const cols = comFoto ? 7 : 6
    linhasCsv = [['Grupo', 'N.º', 'Posto', 'Nome', 'NIP', 'Ramo', 'Turma'], ...grupos.flatMap(([g, l]) => l.map((e, i) => [g, i + 1, postoOuCivil(e), e.nome, numeroDe(e), ramoDe(e), e.turma]))]
    conteudo = (
      <table>
        <colgroup>{comFoto && <col style={{ width: '6%' }} />}<col style={{ width: '5%' }} /><col style={{ width: '13%' }} /><col style={{ width: '29%' }} /><col style={{ width: '11%' }} /><col style={{ width: '15%' }} /><col /></colgroup>
        <thead><tr>{thFoto}<th className="of-num">N.º</th><th>Posto</th><th>Nome</th><th>NIP</th><th>Ramo</th><th>Turma</th></tr></thead>
        <tbody>{grupos.map(([g, l]) => [
          <tr key={g} className="of-docente"><td colSpan={cols}>{g} <span style={{ fontWeight: 400 }}>— {l.length}</span></td></tr>,
          ...l.map((e, i) => <tr key={`${g}-${e.id}-${e.turmaId}`}>{foto(e)}<td className="of-num">{n2(i)}</td><td>{postoOuCivil(e)}</td><td>{e.nome}</td><td>{numeroDe(e)}</td><td>{ramoDe(e)}</td><td>{e.turma}</td></tr>),
        ])}</tbody>
      </table>
    )
  } else if (tipo === 'aniversariantes') {
    const todos = [...discentes.map((e) => ({ ...e, funcao: `Discente — ${e.turma}` })), ...(turmaF ? [] : d.docentes.map((x) => ({ ...x, funcao: 'Docente' })))]
      .filter((x) => mesDe(x.dados?.dataNascimento) === mes).sort((a, b) => String(a.dados.dataNascimento).slice(8, 10).localeCompare(String(b.dados.dataNascimento).slice(8, 10)))
    subtitulo += ` · ${MESES[mes]} · ${todos.length} pessoa(s)`
    linhasCsv = [['Dia', 'Posto', 'Nome', 'Função'], ...todos.map((x) => [String(x.dados.dataNascimento).slice(8, 10), postoOuCivil(x), x.nome, x.funcao])]
    conteudo = (
      <table>
        <thead><tr>{thFoto}<th className="of-num">Dia</th><th>Posto</th><th>Nome</th><th>Função</th></tr></thead>
        <tbody>{todos.length === 0 ? <tr><td colSpan={5} className="of-centro">Ninguém faz anos neste mês (ou o Sistema de Pessoal não respondeu).</td></tr> : todos.map((x) => <tr key={`${x.funcao}-${x.id}`}>{foto(x)}<td className="of-num">{String(x.dados.dataNascimento).slice(8, 10)}</td><td>{postoOuCivil(x)}</td><td>{x.nome}</td><td>{x.funcao}</td></tr>)}</tbody>
      </table>
    )
  } else if (tipo === 'finalistas') {
    if (!extra) conteudo = <Carregando />
    else {
      const grupos = extra.filter((f) => !turmaF || String(f.turma.id) === turmaF)
      linhasCsv = [['Turma', 'N.º', 'Posto', 'Nome', 'Média final', 'Menção', 'Situação'], ...grupos.flatMap((f) => f.linhas.map((l, i) => [f.turma.nome, i + 1, postoOuCivil(l.estudante), l.estudante.nome, l.conclusao.concluido ? l.conclusao.mediaFinal : '', l.conclusao.concluido ? l.conclusao.classificacaoFinal : '', l.conclusao.concluido ? 'Concluiu' : `Falta: ${l.conclusao.emFalta.join('; ')}`]))]
      conteudo = (
        <table>
          <colgroup>{comFoto && <col style={{ width: '6%' }} />}<col style={{ width: '5%' }} /><col style={{ width: '14%' }} /><col style={{ width: '32%' }} /><col style={{ width: '10%' }} /><col style={{ width: '11%' }} /><col /></colgroup>
          <thead><tr>{thFoto}<th className="of-num">N.º</th><th>Posto</th><th>Nome</th><th className="of-centro">Média final</th><th className="of-centro">Menção</th><th>Situação</th></tr></thead>
          <tbody>{grupos.map((f) => [
            <tr key={`t${f.turma.id}`} className="of-docente"><td colSpan={comFoto ? 7 : 6}>{f.turma.nome} <span style={{ fontWeight: 400 }}>— {f.linhas.filter((l) => l.conclusao.concluido).length} de {f.linhas.length} concluíram</span></td></tr>,
            ...f.linhas.map((l, i) => <tr key={`${f.turma.id}-${l.estudante.id}`}>{foto(l.estudante)}<td className="of-num">{n2(i)}</td><td>{postoOuCivil(l.estudante)}</td><td>{l.estudante.nome}</td><td className="of-centro">{l.conclusao.concluido ? valor(l.conclusao.mediaFinal) : '—'}</td><td className="of-centro">{l.conclusao.concluido ? l.conclusao.classificacaoFinal : '—'}</td><td>{l.conclusao.concluido ? 'Concluiu' : `Falta: ${l.conclusao.emFalta.slice(0, 3).join('; ')}${l.conclusao.emFalta.length > 3 ? '…' : ''}`}</td></tr>),
          ])}</tbody>
        </table>
      )
    }
  } else if (tipo === 'notas_falta') {
    if (!extra) conteudo = <Carregando />
    else {
      const l = extra.cadeiras.filter((c) => c.emCurso > 0 && (!turmaF || String(c.turmaId) === turmaF)).sort((a, b) => a.turma.localeCompare(b.turma) || b.emCurso - a.emCurso)
      subtitulo += ` · ${l.length} cadeira(s) com notas por lançar`
      linhasCsv = [['Turma', 'Cadeira', 'Docentes', 'Discentes', 'Sem nota final'], ...l.map((c) => [c.turma, `${c.codigo} ${c.nome}`, c.docentes.join('; '), c.estudantes, c.emCurso])]
      conteudo = (
        <table>
          <colgroup><col style={{ width: '18%' }} /><col style={{ width: '34%' }} /><col /><col style={{ width: '10%' }} /><col style={{ width: '11%' }} /></colgroup>
          <thead><tr><th>Turma</th><th>Cadeira</th><th>Docentes</th><th className="of-centro">Discentes</th><th className="of-centro">Sem nota final</th></tr></thead>
          <tbody>{l.length === 0 ? <tr><td colSpan={5} className="of-centro">Todas as cadeiras têm as notas finais lançadas.</td></tr> : l.map((c) => <tr key={c.id}><td>{c.turma}</td><td>{c.nome}</td><td>{c.docentes.map((n) => <div key={n}>{n}</div>)}{c.semDocente && 'Sem docente'}</td><td className="of-centro">{c.estudantes}</td><td className="of-centro">{c.emCurso}</td></tr>)}</tbody>
        </table>
      )
    }
  } else if (tipo === 'faltas') {
    if (!extra) conteudo = <Carregando />
    else {
      const l = extra.risco.filter((r) => r.motivos.some((m) => m.tipo === 'faltas') && (!turmaF || String(r.turma.id) === turmaF))
      subtitulo += ` · ${l.length} discente(s)`
      linhasCsv = [['Posto', 'Nome', 'Turma', 'Cadeiras (presenças)'], ...l.map((r) => [postoOuCivil(r.estudante), r.estudante.nome, r.turma.nome, r.motivos.filter((m) => m.tipo === 'faltas').map((m) => `${m.cadeira} (${m.texto})`).join('; ')])]
      conteudo = (
        <table>
          <thead><tr>{thFoto}<th className="of-num">N.º</th><th>Posto</th><th>Nome</th><th>Turma</th><th>Cadeiras (presenças)</th></tr></thead>
          <tbody>{l.length === 0 ? <tr><td colSpan={6} className="of-centro">Nenhum discente com faltas acima do limite.</td></tr> : l.map((r, i) => <tr key={`${r.turma.id}-${r.estudante.id}`}>{foto(r.estudante)}<td className="of-num">{n2(i)}</td><td>{postoOuCivil(r.estudante)}</td><td>{r.estudante.nome}</td><td>{r.turma.nome}</td><td>{r.motivos.filter((m) => m.tipo === 'faltas').map((m) => <div key={m.cadeira}>{m.cadeira} — {m.texto}</div>)}</td></tr>)}</tbody>
        </table>
      )
    }
  }

  const exportar = () => descarregarCsv(`${tipo}-${ano.replace(/\W+/g, '-')}`, [[`${def.titulo} — ${subtitulo}`], [], ...linhasCsv], { assinaturas: ['O Chefe da Repartição de Administração Escolar'] })
  return (
    <Documento
      anoLetivo={ano} titulo={def.titulo} subtitulo={subtitulo} voltar="/academico/documentos"
      paisagem={['docentes', 'finalistas', 'notas_falta', 'faltas'].includes(tipo) && comFoto}
      assinaturas={['O Chefe da Repartição de Administração Escolar']}
      acoes={(
        <>
          <select className="form-select" style={{ width: 300 }} value={tipo} onChange={(e) => mudar('tipo', e.target.value)} aria-label="Lista">
            <optgroup label="Docentes">{Object.entries(LISTAS).filter(([, x]) => x.grupo === 'docentes').map(([k, x]) => <option key={k} value={k}>{x.titulo}</option>)}</optgroup>
            <optgroup label="Discentes">{Object.entries(LISTAS).filter(([, x]) => x.grupo === 'discentes').map(([k, x]) => <option key={k} value={k}>{x.titulo}</option>)}</optgroup>
          </select>
          {def.grupo === 'discentes' && (
            <select className="form-select" style={{ width: 220 }} value={turmaF} onChange={(e) => mudar('turma', e.target.value)} aria-label="Turma">
              <option value="">Todas as turmas</option>
              {d.turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          )}
          {tipo === 'aniversariantes' && <select className="form-select" style={{ width: 140 }} value={mes} onChange={(e) => mudar('mes', e.target.value)} aria-label="Mês">{MESES.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>}
          {!['docentes_cadeira', 'notas_falta'].includes(tipo) && <label className="form-check mb-0"><input type="checkbox" className="form-check-input" checked={comFoto} onChange={(e) => mudar('foto', e.target.checked ? null : '0')} /> <span className="form-check-label small">Com fotografia</span></label>}
          <button type="button" className="btn btn-white" onClick={exportar} disabled={!linhasCsv.length}><i className="fa fa-file-excel me-1 text-success" />Exportar Excel</button>
        </>
      )}
    >
      {d.consultaPessoal?.erro && <div className="alert alert-warning py-2 small no-print">O Sistema de Pessoal não respondeu: o telefone e a data de nascimento saem em branco. {d.consultaPessoal.erro}</div>}
      {conteudo}
    </Documento>
  )
}
