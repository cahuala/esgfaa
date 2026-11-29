import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { useSessao } from '../../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Janela, Painel } from '../../componentes/Ui'
import { imprimirCartoes, lerTabela, nomeTipo } from './comum'
import { t as tx, localAtual } from '../../../i18n/linguas'

const TIPOS = { efectivo: tx('Pessoal da Escola'), externo: tx('Leitor externo'), visitante: tx('Visitante') }
const VAZIO = { tipo: 'efectivo', nome: '', nip: '', documento: '', instituicao: '', contacto: '', email: '', validoAte: '', observacoes: '', ativo: true }
const COLUNAS = { nome: /^nome|nome completo/, nip: /^nip$|n\.?\s*i\.?\s*p/, documento: /^bi$|bilhete|documento|passaporte/, instituicao: /unidade|institui|ramo|orgao|empresa/, contacto: /telefone|telemovel|contacto|celular/, email: /e-?mail|correio/, tipo: /^tipo/ }

/*
  Leitores da biblioteca sem conta no portal: o pessoal da Escola (militares e civis), leitores externos (de outras
  instituições, com validade) e visitantes (só lêem nas salas). Cada um tem cartão de leitor (L-000001), que se
  imprime com QR. Os estudantes e docentes usam a conta do portal (o n.º de estudante ou docente).
  O pessoal da Escola vem sozinho do Sistema de Pessoal (só o nome, NIP, posto e unidade): não se edita aqui, e a
  ficha (telefone, nascimento, habilitação…) consulta-se lá, ao vivo. Quem sai da Escola fica inactivo.
*/
export default function Leitores() {
  const gere = useSessao().pode('biblioteca.gerir')
  const [filtro, setFiltro] = useState({ q: '', tipo: '' })
  const [l, setL] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [editar, setEditar] = useState(null)
  const [importar, setImportar] = useState(false)
  const falhou = useCallback((e) => setAviso({ tipo: 'erro', texto: e.message }), [])
  const carregar = useCallback(() => api(`/biblioteca/leitores-biblioteca?q=${encodeURIComponent(filtro.q)}&tipo=${filtro.tipo}`).then(setL).catch(falhou), [filtro, falhou])
  useEffect(() => { const t = setTimeout(carregar, 250); return () => clearTimeout(t) }, [carregar])

  return (
    <>
      <CabecalhoPagina titulo={tx('Leitores da biblioteca')} subtitulo={tx('pessoal da Escola, leitores externos e visitantes, com cartão de leitor')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Leitores') }]}>
        {gere && <button type="button" className="btn btn-white me-2" onClick={() => setImportar(true)}><i className="fa fa-file-excel me-1 text-success" />{tx('Importar do Excel')}</button>}
        {gere && <button type="button" className="btn btn-theme" onClick={() => setEditar(VAZIO)}><i className="fa fa-user-plus me-1" />{tx('Novo leitor')}</button>}
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <Painel titulo={l ? tx('Leitores ({0})', { 0: l.length }) : tx('Leitores')} corpo={false}
        acoes={l?.length > 0 && <button type="button" className="btn btn-xs btn-white" onClick={() => imprimirCartoes(l.filter((x) => x.ativo)).catch(falhou)}><i className="fa fa-id-card me-1" />{tx('Imprimir os cartões')}</button>}>
        <div className="p-3 d-flex flex-wrap gap-2 border-bottom">
          <input className="form-control" style={{ maxWidth: 340 }} placeholder={tx('Nome, cartão, BI, NIP ou unidade')} value={filtro.q} onChange={(e) => setFiltro({ ...filtro, q: e.target.value })} aria-label={tx('Pesquisar leitores')} />
          <select className="form-select w-auto" value={filtro.tipo} onChange={(e) => setFiltro({ ...filtro, tipo: e.target.value })} aria-label={tx('Tipo de leitor')}>
            <option value="">{tx('Todos os tipos')}</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {!l ? <Carregando /> : (
          <div className="table-responsive">
            <table className="table table-striped align-middle mb-0">
              <thead><tr><th>{tx('Cartão')}</th><th>{tx('Nome')}</th><th>{tx('Tipo')}</th><th>{tx('Documento / NIP')}</th><th>{tx('Contacto')}</th><th>{tx('Empréstimos')}</th><th /></tr></thead>
              <tbody>
                {l.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-4">{tx('Nenhum leitor. Registe-os em «Novo leitor» ou importe a lista do Excel.')}</td></tr>}
                {l.map((x) => (
                  <tr key={x.id} className={!x.ativo ? 'text-muted' : ''}>
                    <td className="font-monospace">{x.numero}</td>
                    <td className="fw-bold">{x.posto ? `${x.posto} ` : ''}{x.nome}{x.refPessoal && <span className="badge bg-light text-dark border ms-1 fw-normal" title={tx('Vem do Sistema de Pessoal: actualiza-se lá')}><i className="fa fa-sync-alt me-1" />{tx('Sistema de Pessoal')}</span>}{x.instituicao && <div className="small text-muted fw-normal">{x.instituicao}</div>}</td>
                    <td>{nomeTipo(x.tipo)}{!x.ativo && <span className="badge bg-secondary ms-1">{tx('inactivo')}</span>}{x.caducado && <span className="badge bg-danger ms-1">{tx('cartão caducado')}</span>}</td>
                    <td className="small">{x.documento}{x.documento && x.nip && ' · '}{x.nip && `NIP ${x.nip}`}</td>
                    <td className="small">{x.contacto}{x.email && <div>{x.email}</div>}</td>
                    <td>{x.tipo === 'visitante' ? <span className="small text-muted">{tx('só na sala')}</span> : <span className={`badge ${x.atrasados ? 'bg-danger' : 'bg-light text-dark border'}`}>{x.atrasados ? tx('{0} em atraso', { 0: x.atrasados }) : x.emprestados}</span>}</td>
                    <td className="text-end text-nowrap">
                      <button type="button" className="btn btn-xs btn-white me-1" onClick={() => imprimirCartoes([x]).catch(falhou)} title={tx('Imprimir o cartão de leitor')}><i className="fa fa-id-card" /></button>
                      {x.refPessoal && <Link to={`/biblioteca/leitores/${x.id}/ficha`} className="btn btn-xs btn-white"><i className="fa fa-id-badge me-1" />{tx('Ficha')}</Link>}
                      {gere && !x.refPessoal && <button type="button" className="btn btn-xs btn-white" onClick={() => setEditar({ ...VAZIO, ...x, validoAte: x.validoAte ? x.validoAte.slice(0, 10) : '' })}><i className="fa fa-pen me-1" />{tx('Editar')}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Painel>
      {editar && <EditarLeitor inicial={editar} fechar={() => setEditar(null)} feito={(x, novo) => { setEditar(null); setAviso({ texto: novo ? tx('Leitor registado com o cartão {0}.', { 0: x.numero }) : tx('Leitor guardado.') }); carregar(); if (novo) imprimirCartoes([x]).catch(() => {}) }} falhou={falhou} />}
      {importar && <ImportarLeitores fechar={() => setImportar(false)} feito={(t) => { setImportar(false); setAviso({ texto: t }); carregar() }} falhou={falhou} />}
    </>
  )
}

function EditarLeitor({ inicial, fechar, feito, falhou }) {
  const [f, setF] = useState(inicial)
  const [aEnviar, setAEnviar] = useState(false)
  const campo = (k) => ({ value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) })
  async function enviar(e) {
    e.preventDefault()
    setAEnviar(true)
    try {
      const corpo = { tipo: f.tipo, nome: f.nome, nip: f.nip, documento: f.documento, instituicao: f.instituicao, contacto: f.contacto, email: f.email, validoAte: f.validoAte || null, observacoes: f.observacoes, ativo: f.ativo }
      const x = await api(inicial.id ? `/biblioteca/leitores-biblioteca/${inicial.id}` : '/biblioteca/leitores-biblioteca', { metodo: inicial.id ? 'PUT' : 'POST', corpo })
      feito(x, !inicial.id)
    } catch (falha) { falhou(falha) } finally { setAEnviar(false) }
  }
  return (
    <Janela larga titulo={inicial.id ? tx('Leitor {0}', { 0: inicial.numero }) : tx('Novo leitor')} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="submit" form="form-leitor" className="btn btn-theme" disabled={aEnviar}>{inicial.id ? tx('Guardar') : tx('Registar e imprimir o cartão')}</button></>}>
      <form id="form-leitor" onSubmit={enviar} className="row g-2">
        <div className="col-md-4"><label className="form-label" htmlFor="l-tipo">{tx('Tipo')}</label>
          <select id="l-tipo" className="form-select" {...campo('tipo')}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div className="col-md-8"><label className="form-label" htmlFor="l-nome">{tx('Nome completo')}</label><input id="l-nome" className="form-control" {...campo('nome')} required minLength={3} /></div>
        <div className="col-md-4"><label className="form-label" htmlFor="l-doc">{tx('BI ou passaporte')}</label><input id="l-doc" className="form-control" {...campo('documento')} required={f.tipo === 'externo'} /></div>
        <div className="col-md-4"><label className="form-label" htmlFor="l-nip">{tx('NIP (militares)')}</label><input id="l-nip" className="form-control" {...campo('nip')} inputMode="numeric" /></div>
        <div className="col-md-4"><label className="form-label" htmlFor="l-val">{tx('Cartão válido até (opcional)')}</label><input id="l-val" type="date" className="form-control" {...campo('validoAte')} /></div>
        <div className="col-md-6"><label className="form-label" htmlFor="l-inst">{tx('Unidade ou instituição')}</label><input id="l-inst" className="form-control" {...campo('instituicao')} /></div>
        <div className="col-md-3"><label className="form-label" htmlFor="l-cont">{tx('Telefone')}</label><input id="l-cont" className="form-control" {...campo('contacto')} /></div>
        <div className="col-md-3"><label className="form-label" htmlFor="l-mail">{tx('E-mail')}</label><input id="l-mail" type="email" className="form-control" {...campo('email')} /></div>
        <div className="col-12"><label className="form-label" htmlFor="l-obs">{tx('Observações')}</label><input id="l-obs" className="form-control" {...campo('observacoes')} /></div>
        {inicial.id && <div className="col-12 form-check ms-1"><input id="l-ativo" type="checkbox" className="form-check-input" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /><label className="form-check-label" htmlFor="l-ativo">{tx('Cartão activo')}</label></div>}
        <div className="col-12 small text-muted">{f.tipo === 'visitante' ? tx('O visitante lê nas salas de leitura; não leva livros para casa.') : f.tipo === 'externo' ? tx('Leitor externo: até 2 livros por 14 dias.') : tx('Pessoal da Escola: até 3 livros por 21 dias.')}</div>
      </form>
    </Janela>
  )
}

function ImportarLeitores({ fechar, feito, falhou }) {
  const [tabela, setTabela] = useState(null)
  const [tipo, setTipo] = useState('efectivo')
  const [simulado, setSimulado] = useState(null)
  const [aEnviar, setAEnviar] = useState(false)
  async function escolher(ficheiro) {
    if (!ficheiro) return
    try {
      const t = await lerTabela(ficheiro, COLUNAS)
      if (!t.colunas.includes('nome')) throw new Error(tx('A folha tem de ter a coluna «Nome».'))
      setTabela(t)
      setSimulado(await api('/biblioteca/leitores-biblioteca/importar', { metodo: 'POST', corpo: { linhas: t.linhas, tipo, simular: true } }))
    } catch (e) { falhou(e) }
  }
  async function importar() {
    setAEnviar(true)
    try {
      const r = await api('/biblioteca/leitores-biblioteca/importar', { metodo: 'POST', corpo: { linhas: tabela.linhas, tipo, simular: false } })
      feito(tx('{0} leitor(es) registado(s); {1} já existiam.', { 0: r.novos, 1: r.existentes }))
    } catch (e) { falhou(e) } finally { setAEnviar(false) }
  }
  return (
    <Janela larga titulo={<><i className="fa fa-file-excel me-2 text-success" />{tx('Importar leitores do Excel')}</>} onFechar={fechar}
      rodape={<><button type="button" className="btn btn-white" onClick={fechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={!simulado?.novos || aEnviar} onClick={importar}>{tx('Importar {0} leitor(es)', { 0: simulado?.novos ?? 0 })}</button></>}>
      <p className="small text-muted">{tx('Uma linha por pessoa, com o cabeçalho na primeira linha. Colunas reconhecidas: Nome (obrigatória), NIP, BI/Documento, Unidade/Instituição, Telefone, E-mail, Tipo. Quem já existe (o mesmo NIP ou documento) não se repete.')}</p>
      <div className="row g-2 mb-2">
        <div className="col-md-6"><label className="form-label" htmlFor="imp-tipo">{tx('Tipo (quando a folha não diz)')}</label>
          <select id="imp-tipo" className="form-select" value={tipo} onChange={(e) => { setTipo(e.target.value); setSimulado(null); setTabela(null) }}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div className="col-md-6"><label className="form-label" htmlFor="imp-fich">{tx('Folha (.xlsx ou .csv)')}</label><input id="imp-fich" type="file" accept=".xlsx,.csv" className="form-control" onChange={(e) => escolher(e.target.files?.[0])} /></div>
      </div>
      {simulado && (
        <div className="alert alert-info mb-0">
          {tx('{0} linha(s) lida(s): {1} novo(s), {2} já existente(s).', { 0: tabela.linhas.length, 1: simulado.novos, 2: simulado.existentes })}
          {simulado.erros.length > 0 && <ul className="mb-0 mt-2 small text-danger">{simulado.erros.slice(0, 8).map((e) => <li key={e}>{e}</li>)}{simulado.erros.length > 8 && <li>… {simulado.erros.length - 8}</li>}</ul>}
          <div className="small mt-1 text-muted">{tx('Colunas encontradas')}: {tabela.colunas.join(', ')} · {new Date().toLocaleDateString(localAtual())}</div>
        </div>
      )}
    </Janela>
  )
}
