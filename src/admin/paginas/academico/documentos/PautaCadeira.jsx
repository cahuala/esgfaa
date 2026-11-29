import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../../../api'
import { Carregando, Erro } from '../../../componentes/Ui'
import { NOMES_COMPONENTES, SITUACOES } from '../../../../portal/regraAvaliacao'
import { exportarPautaExcel } from '../../../../portal/exportarPauta'
import Documento from './Documento'
import { assinantesDaEscola, completarAssinante, decimal, descarregarCsv, docenteDaCadeira, valor } from './csv'

const PERIODOS = { 1: '1.º semestre', 2: '2.º semestre', anual: 'Anual' }

const RAMOS = { EXE: 'EXE', FAN: 'FAN', MGA: 'MGA', PNA: 'PNA' }
const fmt = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('pt-PT', { maximumFractionDigits: 2 }))
/*
  Pauta oficial de uma cadeira. Por omissão, como a do arquivo da Repartição de Administração Escolar (Nº, NIP,
  posto, nome completo, ramo, disciplina, nota; no fim a média, a nota mais alta e a mais baixa), com a carga horária
  da cadeira; a versão detalhada tem as provas, o MAC, o exame, o recurso, a situação e a classificação.
*/
function PautaCadeira() {
  const { id } = useParams()
  const [p, setP] = useState(null)
  const [erro, setErro] = useState('')
  const [detalhada, setDetalhada] = useState(false)
  useEffect(() => { api(`/academico/cadeiras/${id}/pauta`).then(setP).catch((e) => setErro(e.message)) }, [id])
  if (erro) return <Erro texto={erro} />
  if (!p) return <Carregando />
  const c = p.cadeira
  const assinaturas = [docenteDaCadeira(c), 'O Chefe da Repartição de Administração Escolar']
  const notas = p.linhas.map((l) => (l.situacao === 'recurso' ? null : l.final)).filter((v) => v !== null && v !== undefined && v !== '').map(Number)
  const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null
  const horas = Number(c.horasContacto || 0) + Number(c.horasNaoContacto || 0) || Number(c.horas || 0)
  // o título como nas pautas do arquivo: «TAI-<Disciplina por extenso>» (trabalho de aplicação individual) ou «NOTA DO TII»
  const tituloArquivo = c.tii ? 'NOTA DO TII' : `TAI-${c.nome || c.codigo}`
  const linhaNota = (l) => (l.situacao === 'recurso' || l.final === null || l.final === undefined || l.final === '' ? null : Number(l.final))
  // o Excel com o desenho do arquivo (Century Gothic, o cabeçalho a cinzento, as bordas): Nº, NIP, posto, nome completo,
  // ramos, disciplina, notas; a média, a mais alta e a mais baixa com fórmulas
  async function excelArquivo() {
    const { default: escrever } = await import('write-excel-file/browser')
    const base = { fontFamily: 'Century Gothic', fontSize: 12, alignVertical: 'center' }
    // a biblioteca do Excel põe ela o «=» das fórmulas (com dois, o Excel não as reconhece)
    const C = (v, extra = {}) => ({ value: extra.type === 'Formula' ? String(v).replace(/^=/, '') : v, ...base, ...extra })
    const caixa = { borderStyle: 'thin', borderColor: '#000000' }
    const B = (v) => C(v, { fontWeight: 'bold', align: 'center', backgroundColor: '#C0C0C0', borderStyle: 'medium', borderColor: '#000000' })
    const centro = (v, extra) => [C(v, { align: 'center', columnSpan: 7, ...extra }), null, null, null, null, null, null]
    const topo = [[], centro('DIRECÇÃO DOS ASSUNTOS ACADÉMICOS'), centro('REPARTIÇÃO DE ADMINISTRAÇÃO ESCOLAR'), centro((c.turma?.nome || '').toUpperCase(), { fontSize: 14, fontWeight: 'bold' }), [], centro(tituloArquivo, { fontSize: 14, fontWeight: 'bold' }),
      [C(''), C(''), C(''), C(''), C('ANO DE CURSO', { fontSize: 11, fontWeight: 'bold', align: 'center', borderStyle: 'medium', borderColor: '#000000', columnSpan: 2 }), null, C(c.turma?.anoLetivo || '', { fontSize: 11, fontWeight: 'bold', align: 'center', borderStyle: 'medium', borderColor: '#000000' })]]
    const i0 = topo.length + 2 // a primeira linha dos estudantes (1-based)
    const n = p.linhas.length
    const d = { ...caixa, fontSize: 14 }
    const corpo = p.linhas.map((l, i) => [C(i + 1, { type: Number, align: 'center', ...d }), C(l.estudante.nip || '', { align: 'center', ...d }), C(l.estudante.posto || '', d), C(l.estudante.nome, d), C(RAMOS[l.estudante.ramo] ?? l.estudante.ramo ?? '', { align: 'center', ...d }), C(c.codigo, { align: 'center', ...d }), linhaNota(l) === null ? C(null, d) : C(linhaNota(l), { type: Number, format: '0.00', align: 'center', ...d })])
    const g = `G${i0}:G${i0 + n - 1}`
    const data = new Date().toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' })
    const r = (rot, f, extra = []) => [C(rot, { fontWeight: 'bold', fontSize: 14, columnSpan: 2 }), null, C(f, { type: 'Formula', format: '0.00', fontWeight: 'bold', fontSize: 14, align: 'left' }), ...extra]
    const fim = n ? [[], r('Média:', `=AVERAGE(${g})`, [C(`Luanda, aos ${data}`, { fontSize: 14, columnSpan: 4, align: 'center' })]), r('Nota mais Alta:', `=MAX(${g})`), r('Nota mais Baixa:', `=MIN(${g})`)] : []
    // as assinaturas com o nome de quem assina: o docente à esquerda, o Chefe da RAE à direita
    const quem = await assinantesDaEscola()
    const [doc, rae] = assinaturas.map((x) => completarAssinante(x, quem))
    const par = (f, extra = {}) => [C(f(doc), { align: 'center', columnSpan: 3, ...extra }), null, null, C(''), C(f(rae), { align: 'center', columnSpan: 3, ...extra }), null, null]
    const assinam = [[], [], par((x) => (x.cargo || '').toUpperCase(), { fontWeight: 'bold' }), [], par(() => '______________________________'),
      par((x) => (x.nome || '').toUpperCase(), { fontWeight: 'bold' }), par((x) => (x.posto || '').toUpperCase())]
    await escrever([...topo, [B('Nº'), B('NIP'), B('POSTO'), B('NOME  COMPLETO'), B('RAMOS'), B('DISCIPLINA'), B('NOTAS')], ...corpo, ...fim, ...assinam], { sheet: c.codigo.slice(0, 30) || 'Pauta', columns: [{ width: 6 }, { width: 14 }, { width: 18 }, { width: 50 }, { width: 11 }, { width: 14 }, { width: 10 }] })
      .toFile(`pauta-${c.codigo}-${c.turma?.nome || ''}.xlsx`.replace(/[^\w.-]+/g, '-'))
  }
  // a mini-pauta (como a do arquivo): uma coluna por prova (TAI, TAG…) e a média da cadeira
  const esg = p.modo === 'esg'
  const provas = esg ? (p.avaliacoes ?? []) : []
  const notaProva = (l, a) => { const n = l.notas?.[a.id]; const v = n?.recuperacao ?? n?.nota; return v === null || v === undefined ? null : Number(v) }
  const tituloProva = (a) => (a.titulo && a.titulo !== a.tipo ? a.titulo : a.tipo)
  function excelMini() {
    descarregarCsv(`mini-pauta-${c.codigo}`, [['ESCOLA SUPERIOR DE GUERRA'], ['DIRECÇÃO DE ENSINO'], [`MINI PAUTA DE ${(c.nome || c.codigo).toUpperCase()}`], [(c.turma?.nome || '').toUpperCase()], [],
      ['N/O', 'NIP', 'POSTO', 'NOME', 'RAMO', ...provas.map((a) => tituloProva(a).toUpperCase()), 'MÉDIA'],
      ...p.linhas.map((l, i) => [String(i + 1).padStart(2, '0'), l.estudante.nip || '', l.estudante.posto || '', l.estudante.nome, RAMOS[l.estudante.ramo] ?? l.estudante.ramo ?? '', ...provas.map((a) => decimal(notaProva(l, a))), decimal(linhaNota(l))])], { assinaturas })
  }
  const acoes = <>
    <button type="button" className="btn btn-white" onClick={() => setDetalhada(!detalhada)}><i className="fa fa-columns me-1" />{detalhada ? 'Modelo do arquivo' : esg ? 'Mini-pauta (as provas)' : 'Pauta detalhada (provas e exame)'}</button>
    <button type="button" className="btn btn-white" onClick={() => (detalhada ? (esg ? excelMini() : exportarPautaExcel(c, p.linhas, { quem: assinantesDaEscola })) : excelArquivo().catch((e) => setErro(e.message)))}><i className="fa fa-file-excel me-1 text-success" />Exportar Excel</button>
  </>
  if (!detalhada) {
    return (
      <Documento
        anoLetivo={c.turma?.anoLetivo}
        titulo={tituloArquivo} voltar={`/academico/cadeiras/${c.id}?separador=pauta`}
        subtitulo={<>{(c.turma?.nome || '').toUpperCase()}<br />Ano de curso {c.turma?.anoLetivo || ''} · {c.codigo}{horas ? ` · carga horária ${horas} h` : ''}{PERIODOS[c.periodo] ? ` · ${PERIODOS[c.periodo]}` : ''}</>}
        acoes={acoes}
        assinaturas={assinaturas}
      >
        <table className="of-pauta-cadeira">
          <thead><tr><th>Nº</th><th>NIP</th><th>POSTO</th><th>NOME COMPLETO</th><th>RAMOS</th><th>DISCIPLINA</th><th>NOTAS</th></tr></thead>
          <tbody>
            {p.linhas.map((l, i) => (
              <tr key={l.estudante.id}>
                <td className="of-num">{i + 1}</td><td>{l.estudante.nip || ''}</td><td>{l.estudante.posto || ''}</td><td>{l.estudante.nome}{l.estudante.inscrito && ' *'}</td>
                <td className="of-centro">{RAMOS[l.estudante.ramo] ?? l.estudante.ramo ?? ''}</td><td className="of-centro">{c.codigo}</td>
                <td className="of-centro"><b>{l.situacao === 'recurso' ? '—' : fmt(l.final)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="mt-2" style={{ width: 'auto' }}>
          <tbody>
            <tr><th>Média</th><td className="of-centro">{media === null ? '—' : fmt(Math.round(media * 100) / 100)}</td></tr>
            <tr><th>Nota mais alta</th><td className="of-centro">{notas.length ? fmt(Math.max(...notas)) : '—'}</td></tr>
            <tr><th>Nota mais baixa</th><td className="of-centro">{notas.length ? fmt(Math.min(...notas)) : '—'}</td></tr>
          </tbody>
        </table>
        {p.linhas.some((l) => l.estudante.inscrito) && <div className="small">* Inscrito na cadeira fora da sua turma.</div>}
      </Documento>
    )
  }
  if (esg) {
    return (
      <Documento
        anoLetivo={c.turma?.anoLetivo}
        titulo={`MINI PAUTA DE ${(c.nome || c.codigo).toUpperCase()}`} voltar={`/academico/cadeiras/${c.id}?separador=pauta`}
        subtitulo={<>DIRECÇÃO DE ENSINO<br />{(c.turma?.nome || '').toUpperCase()} · {c.codigo}{horas ? ` · carga horária ${horas} h` : ''}</>}
        acoes={acoes}
        assinaturas={assinaturas}
      >
        <table className="of-pauta-cadeira">
          <thead><tr><th>N/O</th><th>NIP</th><th>POSTO</th><th>NOME</th><th>RAMO</th>{provas.map((a) => <th key={a.id}>{tituloProva(a).toUpperCase()}</th>)}<th>MÉDIA</th></tr></thead>
          <tbody>
            {p.linhas.map((l, i) => (
              <tr key={l.estudante.id}>
                <td className="of-num">{String(i + 1).padStart(2, '0')}</td><td>{l.estudante.nip || ''}</td><td>{l.estudante.posto || ''}</td><td>{l.estudante.nome}</td>
                <td className="of-centro">{RAMOS[l.estudante.ramo] ?? l.estudante.ramo ?? ''}</td>
                {provas.map((a) => <td key={a.id} className="of-centro">{fmt(notaProva(l, a))}</td>)}
                <td className="of-centro"><b>{fmt(linhaNota(l))}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!provas.length && <p className="small mt-2">Esta cadeira ainda não tem provas (a nota veio da pauta assinada do arquivo).</p>}
      </Documento>
    )
  }
  return (
    <Documento
      anoLetivo={c.turma?.anoLetivo}
      titulo="Pauta" paisagem voltar={`/academico/cadeiras/${c.id}?separador=pauta`}
      subtitulo={`${c.codigo} — ${c.nome} · ${c.turma?.nome || ''} · ${PERIODOS[c.periodo] || ''} · ano lectivo ${c.turma?.anoLetivo || ''}${horas ? ` · carga horária ${horas} h` : ''}`}
      acoes={acoes}
      assinaturas={assinaturas}
    >
      <table>
        <thead>
          <tr>
            <th className="of-num">N.º</th><th>Estudante</th><th>Número</th>
            <th className="of-centro">{NOMES_COMPONENTES.p1}</th><th className="of-centro">{NOMES_COMPONENTES.p2}</th><th className="of-centro">MAC</th>
            <th className="of-centro">{NOMES_COMPONENTES.exame}</th><th className="of-centro">{NOMES_COMPONENTES.recurso}</th>
            <th className="of-centro">Nota final</th><th>Situação</th><th>Classificação</th>
          </tr>
        </thead>
        <tbody>
          {p.linhas.map((l, i) => (
            <tr key={l.estudante.id}>
              <td className="of-num">{i + 1}</td><td>{l.estudante.posto ? `${l.estudante.posto} ` : ''}{l.estudante.nome}{l.estudante.inscrito && ' *'}</td><td>{l.estudante.numero}</td>
              <td className="of-centro">{valor(l.p1)}</td><td className="of-centro">{valor(l.p2)}</td><td className="of-centro">{valor(l.mac)}</td>
              <td className="of-centro">{valor(l.exame)}</td><td className="of-centro">{valor(l.recurso)}</td>
              <td className="of-centro"><b>{l.situacao === 'recurso' ? '—' : valor(l.final)}</b></td>
              <td>{SITUACOES[l.situacao]?.texto}</td><td>{l.situacao === 'reprovado' ? '' : l.classificacao || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.linhas.some((l) => l.estudante.inscrito) && <div className="small">* Estudante inscrito na cadeira fora da sua turma.</div>}
    </Documento>
  )
}

export default PautaCadeira
