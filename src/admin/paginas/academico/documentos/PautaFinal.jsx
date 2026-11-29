import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../../../api'
import { Carregando, Erro } from '../../../componentes/Ui'
import Documento from './Documento'
import { emblemaExcel } from './csv'

/*
  Pauta final do curso, como as da Repartição de Administração Escolar: as unidades curriculares de cada bloco com
  as notas finais, a média de cada bloco, a média final e a classificação; a legenda das siglas e o quadro de
  estatísticas; «Aprovado» pelo Comandante no canto e as assinaturas do Director do Curso e do Director de Ensino.
  O Excel sai com as fórmulas (as médias dos blocos e a média final calculam-se lá, como nas pautas do arquivo).
*/
const fmt = (v) => (v === null || v === undefined ? '' : Number(v).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
// as cores das pautas da Repartição: os blocos, o cinzento das colunas fixas e o dourado das médias
const CORES_BLOCO = ['#99CCFF', '#00FF00', '#CC99FF', '#FF8080', '#FFCC99', '#CCFFCC']
const CINZA = '#C0C0C0'
const OURO = '#FFCC00'
const coluna = (n) => { let s = ''; for (let k = n + 1; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s; return s }

function PautaFinal() {
  const { id } = useParams()
  const [d, setD] = useState(null)
  const [quem, setQuem] = useState({})
  const [director, setDirector] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    api(`/academico/turmas/${id}/pauta-final`).then((x) => {
      setD(x)
      api('/academico/directores-curso').then((r) => setDirector(r.directores?.[x.turma.cursoId] ?? null)).catch(() => {})
    }).catch((e) => setErro(e.message))
    api('/academico/documentos-academicos').then(setQuem).catch(() => {})
  }, [id])
  if (erro) return <Erro texto={erro} />
  if (!d) return <Carregando />

  const formula = d.plano.formula
  const comBlocos = formula !== 'media' && d.blocos.some((b) => b.sigla)
  const ajuste = d.plano.ajusteMaximo > 0
  const termo = d.plano.termo === 'auditor' ? 'Auditor' : 'Discente'
  const ucs = d.blocos.flatMap((b) => b.ucs)
  // como na pauta assinada: o bloco de uma só cadeira (o TII) não tem coluna «Média»; as disciplinas numeram-se seguidas
  const temMedia = (b) => comBlocos && b.ucs.length > 1
  const numero = new Map(ucs.filter((u) => !u.tii).map((u, i) => [u.id, i + 1]))
  const rotulo = (u) => (numero.has(u.id) ? `${numero.get(u.id)}. ${u.codigo}` : u.codigo)
  // com coeficientes diferentes há a «Média» (simples dos blocos) e a «Média Ponderada» (a final); sem, só a média final
  const ponderada = comBlocos && d.blocos.some((b) => Number(b.coeficiente) !== 1)
  const somaCoef = d.blocos.reduce((s, b) => s + Number(b.coeficiente || 1), 0)
  const notaBloco = (l, b) => (temMedia(b) || !comBlocos ? l.blocos[b.sigla] : l.ucs[b.ucs[0]?.codigo] ?? l.blocos[b.sigla])
  const mediaDe = (vs) => { const x = vs.filter((v) => v !== null && v !== undefined).map(Number); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null }

  // as cores dos blocos como nas pautas da Repartição (I azul, II verde, III lilás, IV salmão; o TII amarelo claro)
  const corBloco = (b, i) => (b.ucs.length === 1 && b.ucs[0].tii ? '#FFFF99' : CORES_BLOCO[i % CORES_BLOCO.length])

  // o Excel igual à pauta assinada do arquivo (31.º CSCD): Arial Narrow 12; o emblema num quadro à esquerda; o título
  // num quadro com o «APROVADO» do Comandante à direita; Nº | NIP | CURSO (POSTO, RAMO) | NOME | as disciplinas de cada
  // bloco com a MÉDIA | MÉDIA FINAL | Classificação; as assinaturas e a legenda por blocos. Nada que a pauta assinada não
  // tenha. As médias e a final com fórmulas (só onde dão o mesmo que o sistema homologou; senão, o valor).
  async function excel() {
    const { default: escrever } = await import('write-excel-file/browser')
    const FONTE = { fontFamily: 'Arial Narrow', fontSize: 12, alignVertical: 'center' }
    // a biblioteca do Excel põe ela o «=» das fórmulas (com dois, o Excel não as reconhece)
    const C = (v, extra = {}) => ({ value: extra.type === 'Formula' ? String(v).replace(/^=/, '') : v, ...FONTE, ...extra })
    const caixa = { borderStyle: 'thin', borderColor: '#000000' }
    const Cab = (v, extra = {}) => C(v, { ...caixa, fontWeight: 'bold', align: 'center', ...extra })
    const span = (cel, n) => [{ ...cel, ...(n > 1 ? { columnSpan: n } : {}) }, ...Array(Math.max(0, n - 1)).fill(null)]
    const fixas = 5 // Nº, NIP, CURSO (POSTO, RAMO), NOME
    const blocoCols = (b) => b.ucs.length + (temMedia(b) ? 1 : 0)
    const nUc = comBlocos ? d.blocos.reduce((t, b) => t + blocoCols(b), 0) : ucs.length
    const larg = fixas + nUc + (ajuste ? 1 : 0) + 2

    // o topo (linhas 1 a 7): o quadro do emblema (A:B) e o quadro do título, com o «APROVADO» no canto direito
    const grosso = { borderStyle: 'medium', borderColor: '#000000' }
    const colAprov = Math.max(fixas + 1, larg - 6)
    const titulo = ['ESCOLA SUPERIOR DE GUERRA', 'DIRECÇÃO DE ENSINO', '', (d.turma.nome || d.turma.curso || '').toUpperCase(), '', '', '']
    const aprovado = ['', 'APROVADO', 'O COMANDANTE', '', (comandante.nome || '').toUpperCase(), comandante.posto ? `***${comandante.posto.toUpperCase()}***` : '', '']
    const borda = (r) => ({ ...(r === 0 ? { topBorderStyle: 'medium', topBorderColor: '#000000' } : {}), ...(r === 6 ? { bottomBorderStyle: 'medium', bottomBorderColor: '#000000' } : {}) })
    const topo = titulo.map((t, r) => [
      ...(r === 0 ? [C('', { ...grosso, columnSpan: 2, rowSpan: 7 }), null] : [null, null]),
      ...span(C(t, { fontFamily: 'Arial Black', fontWeight: 'bold', align: 'center', ...(r === 3 ? { textDecoration: { underline: true } } : {}), leftBorderStyle: 'medium', leftBorderColor: '#000000', ...borda(r) }), colAprov - 2),
      ...span(C(aprovado[r], { fontWeight: 'bold', align: 'center', rightBorderStyle: 'medium', rightBorderColor: '#000000', ...borda(r) }), larg - colAprov),
    ])

    // o cabeçalho (linhas 8 a 10)
    const alto = { height: 14.45 }
    const final = [...(ajuste ? [['AJUSTE', {}]] : []), ['MÉDIA FINAL', { wrap: true, backgroundColor: '#FDE9D9' }], ['Classificação', {}]]
    const cab1 = [Cab('Nº', { rowSpan: 3, ...alto }), Cab('NIP', { rowSpan: 3 }), Cab('CURSO', { columnSpan: 2, rowSpan: 2, ...alto }), null, Cab('NOME', { rowSpan: 3 }),
      ...span(Cab('DISCIPLINAS'), nUc), ...final.map(([t, e]) => Cab(t, { rowSpan: 3, ...e }))]
    const cab2 = [null, null, null, null, null,
      ...(comBlocos
        ? d.blocos.flatMap((b) => [...span(Cab(b.nome, alto), b.ucs.length), ...(temMedia(b) ? [Cab('MÉDIA', { rowSpan: 2, ...alto })] : [])])
        : ucs.map((u) => Cab(u.codigo, { rowSpan: 2, ...alto }))),
      ...final.map(() => null)]
    const cab3 = [null, null, Cab('POSTO', alto), Cab('RAMO'), null,
      ...(comBlocos ? d.blocos.flatMap((b) => [...b.ucs.map((u) => Cab(u.codigo)), ...(temMedia(b) ? [null] : [])]) : ucs.map(() => null)),
      ...final.map(() => null)]
    // a altura 14,45 nas três linhas do cabeçalho
    const cabecalho = [cab1, cab2, cab3]

    // os estudantes
    const linha0 = topo.length + cabecalho.length // 1-based: o primeiro estudante está em linha0 + 1
    const nota = (v, extra = {}) => (v === null || v === undefined ? C(null, { ...caixa, ...extra }) : C(Number(v), { type: Number, format: '0.00', align: 'center', ...caixa, ...extra }))
    const formula = (f, extra = {}) => C(f, { type: 'Formula', format: '0.00', ...caixa, ...extra })
    const linhas = d.linhas.map((l, i) => {
      const r = linha0 + i + 1
      let col = fixas
      const e = l.estudante
      const celulas = [C(i + 1, { type: Number, align: 'center', ...caixa, height: 22.5 }), C(e.nip || '', { align: 'right', wrap: true, ...caixa }),
        C(e.posto || '', { wrap: true, ...caixa }), C(e.ramo || '', { align: 'center', wrap: true, ...caixa }), C(e.nome || '', { wrap: true, ...caixa })]
      const medias = []
      for (const b of d.blocos) {
        const a = `${coluna(col)}${r}`
        for (const u of b.ucs) { celulas.push(nota(l.ucs[u.codigo])); col++ }
        const z = `${coluna(col - 1)}${r}`
        const calc = mediaDe(b.ucs.map((u) => (Number(l.ucs[u.codigo]) > 0 ? l.ucs[u.codigo] : null)))
        const v = notaBloco(l, b)
        if (temMedia(b)) {
          celulas.push(v === null || v === undefined || (calc !== null && Math.abs(calc - v) < 0.006) ? formula(`=IFERROR(AVERAGEIF(${a}:${z},">0"),"")`, { fontWeight: 'bold', align: 'center' }) : nota(v, { fontWeight: 'bold' }))
          medias.push({ ref: `${coluna(col)}${r}`, coef: b.coeficiente, v }); col++
        } else medias.push({ ref: a, coef: b.coeficiente, v })
      }
      let refAjuste = ''
      if (ajuste) { celulas.push(nota(Number(l.ajuste) || 0)); refAjuste = `+${coluna(col)}${r}`; col++ }
      const todas = `${coluna(fixas)}${r}:${coluna(col - 1 - (ajuste ? 1 : 0))}${r}`
      const simples = comBlocos ? `AVERAGE(${medias.map((x) => x.ref).join(',')})` : `AVERAGEIF(${todas},">0")`
      const conta = comBlocos ? (ponderada ? medias.reduce((t, x) => t + Number(x.v) * x.coef, 0) / somaCoef : medias.reduce((t, x) => t + Number(x.v), 0) / medias.length) + (Number(l.ajuste) || 0)
        : mediaDe(ucs.map((u) => (Number(l.ucs[u.codigo]) > 0 ? l.ucs[u.codigo] : null)))
      const formulaFinal = ponderada ? `(${medias.map((x) => `${x.ref}*${x.coef}`).join('+')})/${somaCoef}` : simples
      celulas.push(l.final === null ? nota(null) : Math.abs(conta - l.final) < 0.006 ? formula(`=ROUND(${formulaFinal}${refAjuste},2)`, { fontWeight: 'bold' }) : C(Number(l.final), { type: Number, format: '0.00', fontWeight: 'bold', ...caixa }))
      const rf = `${coluna(col)}${r}`
      celulas.push(l.mencao === 'Distinto' ? C('Distinto', { align: 'center', ...caixa }) : l.final === null ? C(null, caixa)
        : C(`=IF(${rf}>=18,"Muito Bom",IF(AND(${rf}>=14,${rf}<=17.99),"Bom",IF(AND(${rf}>=10,${rf}<=13.99),"Regular","Reprovado")))`, { type: 'Formula', align: 'center', ...caixa }))
      return celulas
    })

    // as assinaturas: o Director de Ensino à esquerda (coluna do nome) e o Director do Curso à direita
    const colDir = Math.max(fixas + 1, larg - 9)
    const S = { fontWeight: 'bold', align: 'center' }
    const par = (a, b) => { const r = Array.from({ length: colDir }, () => null); r[4] = C(a, { ...S, height: 15.6 }); return [...r, ...span(C(b, S), Math.min(3, larg - colDir))] }
    const pessoa = (x) => (typeof x === 'object' ? x : { cargo: x })
    const dc = pessoa(dirCurso)
    const de = pessoa(dirEnsino)
    const assinaturas = [[], [],
      par((de.cargo || 'O Director de Ensino').toUpperCase(), (dc.cargo || 'O Director do Curso').toUpperCase()), [],
      par((de.nome || '').toUpperCase(), (dc.nome || '').toUpperCase()),
      par(de.posto ? `*${de.posto.toUpperCase()}*` : '', dc.posto ? `***${dc.posto.toUpperCase()}***` : '')]

    // a legenda por blocos: o nome do bloco a amarelo e, por baixo, a sigla e a disciplina por extenso
    const vaz = [null, null, null, null]
    const legenda = [[], [...vaz, ...span(Cab('Legenda', { wrap: true }), 7)],
      ...(comBlocos ? d.blocos : [{ nome: '', ucs }]).flatMap((b) => [
        ...(comBlocos ? [[...vaz, ...span(Cab(b.nome, { backgroundColor: '#FFFF00', wrap: true }), 7)]] : []),
        ...b.ucs.map((u) => [...vaz, C(u.codigo, { wrap: true, ...caixa }), ...span(C(u.nome, { align: 'left', ...caixa }), 6)]),
      ])]

    // as larguras do original: A 3,3 · B 11,3 · C 16,3 · D 7,3 · E 32,6 · as notas ~8,5 · a MÉDIA ~11 · Classificação 15,3
    const larguras = [3.3, 11.3, 16.3, 7.3, 32.6,
      ...(comBlocos ? d.blocos.flatMap((b) => [...b.ucs.map(() => 8.5), ...(temMedia(b) ? [11] : [])]) : ucs.map(() => 8.5)),
      ...(ajuste ? [9] : []), 9.6, 15.3].map((width) => ({ width }))
    const imagem = await emblemaExcel({ altura: 116, offsetX: 6, offsetY: 10 })
    await escrever([...topo, ...cabecalho, ...linhas, ...assinaturas, ...legenda],
      { sheet: 'Final', columns: larguras, orientation: 'landscape', zoomScale: 0.68, images: imagem ? [imagem] : undefined },
      { fontFamily: 'Arial Narrow', fontSize: 12 })
      .toFile(`pauta-final-${d.turma.nome}-${d.turma.anoLetivo}.xlsx`.replace(/[^\w.-]+/g, '-'))
  }

  const dirEnsino = quem.directorEnsino ? { cargo: 'O Director de Ensino', nome: quem.directorEnsino.nome, posto: quem.directorEnsino.posto } : 'O Director de Ensino'
  const dirCurso = director ? { cargo: 'O Director do Curso', nome: director.nome, posto: director.posto || '' } : 'O Director do Curso'
  const comandante = quem.comandante ? { cargo: quem.comandante.cargo || 'O Comandante da ESG', nome: quem.comandante.nome, posto: quem.comandante.posto } : { cargo: 'O Comandante da ESG' }
  return (
    <Documento
      anoLetivo={d.turma.anoLetivo} paisagem
      titulo={`PAUTA ${d.turma.anoLetivo}`} voltar={`/academico/turmas/${id}`}
      subtitulo={`${d.turma.curso} · ${d.turma.nome} · ${d.linhas.length} ${termo.toLowerCase()}(es)`}
      aprovado={comandante} assinaturas={[dirCurso, dirEnsino]}
      acoes={<button type="button" className="btn btn-white" onClick={() => excel().catch((e) => setErro(e.message))}><i className="fa fa-file-excel me-1 text-success" />Exportar Excel (com as fórmulas)</button>}
    >
      <table className="of-horario of-pauta-geral">
        <thead>
          {comBlocos && (
            <tr className="of-coeficientes">
              <th colSpan={4} className="border-0" />
              {d.blocos.map((b, i) => <th key={`c-${b.sigla}`} colSpan={b.ucs.length + (temMedia(b) ? 1 : 0)} className="of-centro fw-normal" style={{ background: corBloco(b, i), fontSize: '0.85em' }}>Coeficiente {String(b.coeficiente).replace('.', ',')}</th>)}
              <th colSpan={(ajuste ? 1 : 0) + (ponderada ? 2 : 1) + 2} className="border-0" />
            </tr>
          )}
          <tr>
            {['Nº Ord', 'NIP', 'Posto', 'Nome'].map((t) => <th key={t} rowSpan={comBlocos ? 2 : 1} className="of-centro" style={{ background: CINZA }}>{t}</th>)}
            {comBlocos
              ? d.blocos.map((b, i) => <th key={b.sigla} colSpan={b.ucs.length + (temMedia(b) ? 1 : 0)} className="of-centro" style={{ background: corBloco(b, i) }}>{b.nome}</th>)
              : ucs.map((u) => <th key={u.id} className="of-centro" style={{ background: CORES_BLOCO[0] }}>{rotulo(u)}</th>)}
            {ajuste && <th rowSpan={comBlocos ? 2 : 1} className="of-centro">Ajuste</th>}
            {ponderada && <th rowSpan={2} className="of-centro" style={{ background: OURO }}>Média</th>}
            <th rowSpan={comBlocos ? 2 : 1} className="of-centro" style={{ background: OURO }}>{ponderada ? 'Média Ponderada' : 'Média final'}</th>
            <th rowSpan={comBlocos ? 2 : 1} className="of-centro">Ordenação</th><th rowSpan={comBlocos ? 2 : 1}>Classificação</th>
          </tr>
          {comBlocos && <tr>{d.blocos.map((b, i) => [...b.ucs.map((u) => <th key={u.id} className="of-centro" style={{ background: corBloco(b, i) }}>{rotulo(u)}</th>), ...(temMedia(b) ? [<th key={`m-${b.sigla}`} className="of-centro" style={{ background: corBloco(b, i) }}>Média</th>] : [])])}</tr>}
        </thead>
        <tbody>
          {d.linhas.map((l, i) => (
            <tr key={l.estudante.id}>
              <td className="of-centro">{i + 1}</td><td>{l.estudante.nip}</td><td>{(l.estudante.posto || '').toUpperCase()}</td><td>{(l.estudante.nome || '').toUpperCase()}</td>
              {d.blocos.map((b) => [...b.ucs.map((u) => <td key={u.id} className="of-centro" style={comBlocos && b.ucs.length === 1 && u.tii ? { background: '#00FF00' } : undefined}>{fmt(l.ucs[u.codigo])}</td>), ...(temMedia(b) ? [<td key={`m-${b.sigla}`} className="of-centro">{fmt(l.blocos[b.sigla])}</td>] : [])])}
              {ajuste && <td className="of-centro">{l.ajuste ? fmt(l.ajuste) : ''}</td>}
              {ponderada && <td className="of-centro" style={{ background: OURO }}>{fmt(l.mediaSimples)}</td>}
              <td className="of-centro fw-bold" style={{ background: OURO }}>{fmt(l.final)}</td>
              <td className="of-centro">{l.ordem ?? ''}</td><td>{l.mencao ?? ''}</td>
            </tr>
          ))}
        </tbody>
        {d.linhas.length > 0 && (
          <tfoot>
            <tr className="fw-bold" style={{ background: '#FFFF00' }}>
              <td colSpan={4} className="text-end">Média</td>
              {d.blocos.map((b) => [...b.ucs.map((u) => <td key={u.id} className="of-centro">{fmt(mediaDe(d.linhas.map((l) => l.ucs[u.codigo])))}</td>), ...(temMedia(b) ? [<td key={`m-${b.sigla}`} className="of-centro">{fmt(mediaDe(d.linhas.map((l) => notaBloco(l, b))))}</td>] : [])])}
              {ajuste && <td />}
              {ponderada && <td className="of-centro">{fmt(mediaDe(d.linhas.map((l) => l.mediaSimples)))}</td>}
              <td className="of-centro">{fmt(mediaDe(d.linhas.map((l) => l.final)))}</td><td /><td />
            </tr>
          </tfoot>
        )}
      </table>
      {d.estatistica && (
        <table className="mt-2" style={{ width: 'auto' }}>
          <tbody>
            <tr><th colSpan={2}>Quadro de estatísticas</th></tr>
            <tr><td>Média</td><td className="of-centro">{fmt(d.estatistica.media)}</td></tr>
            <tr><td>Nota mais alta</td><td className="of-centro">{fmt(d.estatistica.maxima)}</td></tr>
            <tr><td>Nota mais baixa</td><td className="of-centro">{fmt(d.estatistica.minima)}</td></tr>
          </tbody>
        </table>
      )}
      {/* a legenda, como no Excel do arquivo: a sigla, a disciplina por extenso e a carga horária */}
      <table className="mt-2" style={{ width: 'auto' }}>
        <thead><tr><th>Sigla</th><th>Disciplina</th><th className="of-centro">Carga horária</th></tr></thead>
        <tbody>{ucs.map((u) => <tr key={u.id}><td><b>{u.codigo}</b></td><td>{u.nome}</td><td className="of-centro">{u.horas ? `${u.horas} h` : '—'}</td></tr>)}</tbody>
        {ucs.some((u) => u.horas) && <tfoot><tr><th colSpan={2} className="text-end">Total</th><th className="of-centro">{ucs.reduce((t, u) => t + (u.horas || 0), 0)} h</th></tr></tfoot>}
      </table>
    </Documento>
  )
}

export default PautaFinal
