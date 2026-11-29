import { useEffect, useState } from 'react'
import { api } from '../api'
import { sinteseBiografica } from '../documentos'
import { CATALOGO, GRUPOS_DOC, documentosPara, gerarDocumentosPessoais, registarEmissao, vencimentoPorDefeito } from '../docPessoal'
import { Modal } from './Ui'
import { kwanzas } from '../docPessoal/base'

/*
  Documentos pessoais da ficha: escolhem-se os que se querem (declarações, guias de marcha, fichas), cada um
  com as suas opções, e saem todos num PDF (Times 14, dados em maiúsculas). As declarações são numeradas e
  cada emissão fica registada no histórico de documentos emitidos e na auditoria.
*/
function Opcao({ o, valor, valores, aoMudar }) {
  const id = `op-${o.campo}`
  // calculado (ex.: o fim das férias) e aviso: só se mostram, não se escrevem
  if (o.tipo === 'aviso') { const t = o.texto(valores); return t ? <div className="alert alert-warning py-1 px-2 small mb-2"><i className="fa fa-info-circle me-1" />{t}</div> : null }
  if (o.tipo === 'calculado') return <div className="mb-2"><div className="form-label small mb-0">{o.rotulo}</div><div className="form-control form-control-sm bg-light fw-bold">{o.calcular(valores) || '—'}</div></div>
  const comum = { id, className: 'form-control form-control-sm', value: valor ?? '', onChange: (e) => aoMudar(e.target.value), required: o.obrigatorio }
  return (
    <div className="mb-2">
      <label className="form-label small mb-0" htmlFor={id}>{o.rotulo}{o.obrigatorio && <span className="text-danger"> *</span>}</label>
      {o.tipo === 'escolha'
        ? <select {...comum} className="form-select form-select-sm">{o.valores.map((v) => <option key={v}>{v}</option>)}</select>
        : <input {...comum} type={o.tipo === 'numero' ? 'number' : o.tipo === 'data' ? 'date' : 'text'} step={o.tipo === 'numero' ? '0.01' : undefined} min={o.tipo === 'numero' ? 0 : undefined} />}
      {o.ajuda && <div className="form-text small">{o.ajuda}</div>}
    </div>
  )
}

export default function DocumentosPessoais({ p: ficha, aoFechar, aoEmitir }) {
  // a numeração das declarações e o salário dos docentes (pelo posto e pela categoria de docente)
  const [num, setNum] = useState(null)
  const [modoNum, setModoNum] = useState('automatica')
  const [inicio, setInicio] = useState('')
  const [tabela, setTabela] = useState(null)
  const [salario, setSalario] = useState('')
  useEffect(() => {
    api('/definicoes/numeracao-declaracoes').then(setNum).catch(() => setNum(null))
    api('/definicoes/salarios-docentes').then(setTabela).catch(() => setTabela(null))
  }, [])
  const categoria = ficha.categoriaDocente || ''
  const salarioRegistado = ficha.docente && categoria && tabela ? (ficha.tipo === 'militar' ? tabela.militar?.[categoria]?.[ficha.posto] : tabela.civil?.[categoria]) ?? null : null
  const p = salarioRegistado ? { ...ficha, vencimentoDocente: salarioRegistado } : ficha
  const lista = documentosPara(p)
  const [sel, setSel] = useState(() => ({}))
  const [comSintese, setComSintese] = useState(false)
  const [erro, setErro] = useState('')
  const [aGerar, setAGerar] = useState(false)
  const escolhidos = lista.filter((c) => sel[c.tipo])
  const declaracoes = escolhidos.filter((c) => c.grupo === 'declaracoes')
  // o docente sem salário registado para o seu posto e categoria: pergunta-se uma vez e fica guardado para todos
  const pedeSalario = Boolean(ficha.docente) && !salarioRegistado && declaracoes.some((c) => !c.semVencimento && c.opcoes(p).some((o) => o.campo === 'valor'))
  const grupoSalario = `${ficha.tipo === 'militar' ? `${ficha.postoNome} · ` : 'civis · '}${categoria || 'sem categoria de docente'}`

  const alternar = (c) => setSel((s) => {
    if (s[c.tipo]) { const { [c.tipo]: _, ...r } = s; void _; return r }
    return { ...s, [c.tipo]: Object.fromEntries(c.opcoes(p).map((o) => [o.campo, o.inicial ?? ''])) }
  })
  const mudar = (tipo, campo, v) => setSel((s) => ({ ...s, [tipo]: { ...s[tipo], [campo]: v } }))
  const todos = (grupo, marcar) => setSel((s) => {
    const r = { ...s }
    for (const c of lista.filter((x) => x.grupo === grupo)) {
      if (marcar && !r[c.tipo]) r[c.tipo] = Object.fromEntries(c.opcoes(p).map((o) => [o.campo, o.inicial ?? '']))
      if (!marcar) delete r[c.tipo]
    }
    return r
  })

  async function gerar() {
    setErro('')
    for (const c of escolhidos) {
      const falta = c.opcoes(p).find((o) => o.obrigatorio && !String(sel[c.tipo][o.campo] ?? '').trim())
      if (falta) { setErro(`${c.nome}: falta «${falta.rotulo}».`); return }
    }
    const primeiraVez = declaracoes.length > 0 && modoNum === 'automatica' && num && !num.definida
    if (primeiraVez && !(Number(inicio) >= 1)) { setErro(`Diga em que número começam as declarações de ${num.ano}.`); return }
    if (pedeSalario && !(Number(salario) > 0)) { setErro(`Escreva o salário do docente (${grupoSalario}).`); return }
    setAGerar(true)
    try {
      if (primeiraVez) setNum(await api('/definicoes/numeracao-declaracoes', { metodo: 'PUT', corpo: { inicio: Number(inicio) } }))
      let pp = p
      if (pedeSalario) {
        // fica guardado para todos os do mesmo posto e categoria (só com a categoria de docente na ficha)
        if (categoria) setTabela(await api('/definicoes/salarios-docentes', { metodo: 'PUT', corpo: { tipo: ficha.tipo === 'militar' ? 'militar' : 'civil', categoria, posto: ficha.tipo === 'militar' ? ficha.posto : '', valor: Number(salario) } }))
        pp = { ...p, vencimentoDocente: Number(salario) }
      }
      const escolhas = escolhidos.map((c) => {
        const ops = c.opcoes(p)
        const tipoDe = (k) => ops.find((o) => o.campo === k)?.tipo
        const dados = Object.fromEntries(Object.entries(sel[c.tipo]).filter(([k]) => !['aviso', 'calculado'].includes(tipoDe(k))).map(([k, v]) => [k, tipoDe(k) === 'numero' && v !== '' ? Number(v) : v]))
        if (c.grupo !== 'declaracoes') return { tipo: c.tipo, dados }
        // o salário que a declaração leva fica no registo da emissão (se os valores mudarem, fica o que se declarou)
        const valor = c.semVencimento || dados.comVencimento === 'Não' ? null : dados.valor || vencimentoPorDefeito(pp)
        return { tipo: c.tipo, dados: { ...dados, numeracao: modoNum, ...(valor ? { valor } : {}) } }
      })
      if (escolhas.length) {
        const [emitidos, quem] = await Promise.all([registarEmissao(api, p.id, escolhas), api('/definicoes/assinaturas')])
        await gerarDocumentosPessoais(pp, escolhas, emitidos, quem)
      }
      if (comSintese) await sinteseBiografica(p)
      aoEmitir?.(escolhas.length + (comSintese ? 1 : 0))
    } catch (e) {
      setErro(e.message)
    } finally {
      setAGerar(false)
    }
  }

  const n = escolhidos.length + (comSintese ? 1 : 0)
  return (
    <Modal titulo={`Documentos — ${p.tipo === 'militar' ? `${p.postoNome} ` : ''}${p.nome}`} aoFechar={aoFechar} largo
      rodape={<>
        <span className="me-auto small text-muted">Times 14 · dados em maiúsculas · as declarações são numeradas e ficam registadas</span>
        <button type="button" className="btn btn-outline-secondary" onClick={aoFechar}>Fechar</button>
        <button type="button" className="btn btn-theme" disabled={!n || aGerar} onClick={gerar}><i className={`fa ${aGerar ? 'fa-spinner fa-spin' : 'fa-file-pdf'} me-1`} />Gerar {n || ''} documento(s)</button>
      </>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      {declaracoes.length > 0 && (
        <div className="border rounded p-2 mb-3 bg-light">
          <div className="d-flex flex-wrap align-items-center gap-3">
            <b className="small">Número das declarações:</b>
            <label className="form-check mb-0"><input type="radio" className="form-check-input" checked={modoNum === 'automatica'} onChange={() => setModoNum('automatica')} /> <span className="form-check-label">Automático{num?.definida ? ` (a seguinte: Nº${String(num.proximo).padStart(3, '0')}/${String(num.ano).slice(-2)})` : ''}</span></label>
            <label className="form-check mb-0"><input type="radio" className="form-check-input" checked={modoNum === 'manual'} onChange={() => setModoNum('manual')} /> <span className="form-check-label">Em branco (escrever à mão)</span></label>
          </div>
          {modoNum === 'automatica' && num && !num.definida && (
            <div className="d-flex flex-wrap align-items-center gap-2 mt-2">
              <label className="small mb-0" htmlFor="num-inicio">É a primeira vez em {num.ano}: as declarações começam no número</label>
              <input id="num-inicio" type="number" min={1} className="form-control form-control-sm" style={{ width: 110 }} value={inicio} onChange={(e) => setInicio(e.target.value)} placeholder="Ex.: 402" />
              <span className="small text-muted">(depois segue sozinho)</span>
            </div>
          )}
          {pedeSalario && (
            <div className="mt-2">
              <label className="small mb-0" htmlFor="sal-docente"><b>Salário do docente</b> — {grupoSalario}</label>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <input id="sal-docente" type="number" min={0} step="0.01" className="form-control form-control-sm" style={{ width: 180 }} value={salario} onChange={(e) => setSalario(e.target.value)} placeholder="KZ" />
                <span className="small text-muted">{categoria ? `Fica guardado para todos os docentes ${ficha.tipo === 'militar' ? `${ficha.postoNome} · ${categoria}` : `civis · ${categoria}`}: as próximas declarações já o trazem.` : 'A ficha não tem a categoria de docente: o salário vale só para estas declarações (indique a categoria na ficha para ficar guardado).'}</span>
              </div>
            </div>
          )}
          {salarioRegistado && ficha.docente && <div className="small text-muted mt-1">Salário de docente registado ({grupoSalario}): {kwanzas(salarioRegistado)} KZ.</div>}
        </div>
      )}
      <div className="row">
        {GRUPOS_DOC.map(([g, nome]) => {
          const doGrupo = lista.filter((c) => c.grupo === g)
          if (!doGrupo.length) return null
          const tudo = doGrupo.every((c) => sel[c.tipo])
          return (
            <div key={g} className="col-lg-4 mb-3">
              <div className="d-flex align-items-center mb-2">
                <h6 className="mb-0 me-auto fw-bold">{nome}</h6>
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => todos(g, !tudo)}>{tudo ? 'Nenhum' : 'Todos'}</button>
              </div>
              {doGrupo.map((c) => (
                <div key={c.tipo} className={`border rounded p-2 mb-2 ${sel[c.tipo] ? 'border-theme bg-light' : ''}`}>
                  <label className="form-check mb-0">
                    <input type="checkbox" className="form-check-input" checked={Boolean(sel[c.tipo])} onChange={() => alternar(c)} />
                    <span className="form-check-label">{c.nome}</span>
                  </label>
                  {sel[c.tipo] && c.opcoes(p).length > 0 && <div className="mt-2 ps-4">{c.opcoes(p).map((o) => <Opcao key={o.campo} o={o} valor={sel[c.tipo][o.campo]} valores={sel[c.tipo]} aoMudar={(v) => mudar(c.tipo, o.campo, v)} />)}</div>}
                </div>
              ))}
              {g === 'fichas' && (
                <div className={`border rounded p-2 mb-2 ${comSintese ? 'border-theme bg-light' : ''}`}>
                  <label className="form-check mb-0"><input type="checkbox" className="form-check-input" checked={comSintese} onChange={(e) => setComSintese(e.target.checked)} /> <span className="form-check-label">Síntese biográfica <small className="text-muted">(PDF à parte)</small></span></label>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {CATALOGO.length > lista.length && <p className="small text-muted mb-0">Só aparecem os documentos que servem a {p.tipo === 'militar' ? 'um militar' : p.vinculo === 'domiciliar' ? 'uma empregada(o) domiciliar' : 'um funcionário civil'}.</p>}
    </Modal>
  )
}
