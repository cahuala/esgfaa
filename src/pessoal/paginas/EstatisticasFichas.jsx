import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useDados } from '../useDados'
import Tabela from '../componentes/Tabela'
import { useSessao } from '../sessao'
import { Cabecalho, Carregando, Erro, InputData, Painel } from '../componentes/Ui'
import { documentoExcel, documentoPdf } from '../exportar'
import { dataHoraPt, dataPt } from '../formatar'

/*
  Estatísticas das alterações feitas nas fichas, num período (por omissão, os últimos 12 meses): fichas criadas
  e alteradas por mês, quem alterou, os dados que mais mudam, em que fichas (militares, civis, agregados…, por
  unidade), as fichas mais alteradas e os movimentos da carreira. Sai em PDF e Excel.
*/
// atalhos do filtro de datas (o dia de hoje no fuso de Luanda chega: só a data)
const dia = (d) => d.toISOString().slice(0, 10)
function periodo(k) {
  const h = new Date()
  const y = h.getFullYear()
  if (k === 'hoje') return { de: dia(h), ate: dia(h) }
  if (k === '7') return { de: dia(new Date(Date.now() - 6 * 864e5)), ate: dia(h) }
  if (k === '30') return { de: dia(new Date(Date.now() - 29 * 864e5)), ate: dia(h) }
  if (k === 'mes') return { de: `${dia(h).slice(0, 7)}-01`, ate: dia(h) }
  if (k === 'ano') return { de: `${y}-01-01`, ate: dia(h) }
  return { de: '', ate: '' }
}
const ATALHOS = [['hoje', 'Hoje'], ['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês'], ['ano', 'Este ano'], ['12', '12 meses']]

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const nomeMes = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`
const CORES = { criadas: 'var(--bs-success, #1f8b4c)', alteradas: 'var(--bs-primary, #2a6db0)', outras: 'var(--bs-warning, #d39e00)' }

function Cartao({ icone, titulo, valor, detalhe }) {
  return (
    <div className="col-xl-2 col-md-4 col-6">
      <div className="border rounded p-3 h-100">
        <div className="small text-muted"><i className={`fa ${icone} me-1`} />{titulo}</div>
        <div className="fs-3 fw-bold">{valor.toLocaleString('pt-PT')}</div>
        {detalhe && <div className="small text-muted">{detalhe}</div>}
      </div>
    </div>
  )
}

// barras horizontais: rótulo, barra proporcional e o número
function Barras({ itens, vazio = 'Nada no período.' }) {
  if (!itens.length) return <div className="text-muted small">{vazio}</div>
  const max = Math.max(...itens.map((x) => x.valor))
  return (
    <table className="table table-sm table-borderless mb-0 small">
      <tbody>{itens.map((x) => (
        <tr key={x.chave}>
          <td className="text-nowrap" style={{ width: '40%' }}>{x.rotulo}</td>
          <td><div className="bg-theme rounded" style={{ width: `${Math.max(2, (x.valor / max) * 100)}%`, height: 10 }} aria-hidden="true" /></td>
          <td className="text-end fw-bold" style={{ width: 50 }}>{x.valor}</td>
        </tr>
      ))}</tbody>
    </table>
  )
}

function PorMes({ meses }) {
  const max = Math.max(1, ...meses.map((m) => m.criadas + m.alteradas + m.outras))
  return (
    <>
      <div className="d-flex align-items-end gap-1" style={{ height: 180 }} role="img" aria-label="Alterações por mês">
        {meses.map((m) => (
          <div key={m.mes} className="flex-fill d-flex flex-column justify-content-end" style={{ height: '100%' }} title={`${nomeMes(m.mes)}: ${m.criadas} criadas, ${m.alteradas} alterações, ${m.outras} outras · ${m.fichas} ficha(s)`}>
            {['outras', 'alteradas', 'criadas'].map((k) => m[k] > 0 && <div key={k} style={{ height: `${(m[k] / max) * 100}%`, background: CORES[k] }} />)}
          </div>
        ))}
      </div>
      <div className="d-flex gap-1 small text-muted mt-1">{meses.map((m) => <div key={m.mes} className="flex-fill text-center" style={{ fontSize: 10 }}>{nomeMes(m.mes)}</div>)}</div>
      <div className="small mt-2 d-flex gap-3 flex-wrap">
        {[['criadas', 'Fichas criadas'], ['alteradas', 'Dados alterados'], ['outras', 'Fotografias, história, processo…']].map(([k, t]) => <span key={k}><span className="d-inline-block rounded me-1" style={{ width: 10, height: 10, background: CORES[k] }} />{t}</span>)}
      </div>
    </>
  )
}

export default function EstatisticasFichas() {
  const { avisar } = useSessao()
  const [f, setF] = useState({ de: '', ate: '' })
  const filtro = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
  const { dados: e, erro, recarregar } = useDados('/auditoria/estatisticas-fichas', filtro)
  if (erro) return <Erro texto={erro} aoRepetir={recarregar} />

  const documento = () => {
    const t = (x) => [{ titulo: 'Item', valor: (l) => l.rotulo }, { titulo: x, valor: (l) => l.valor, alinhar: 'right' }]
    return {
      titulo: 'Estatísticas das alterações das fichas',
      subtitulo: `de ${dataPt(e.periodo.de)} a ${dataPt(e.periodo.ate)}`,
      orientacao: 'portrait',
      seccoes: [
        { titulo: 'Resumo', colunas: t('Total'), linhas: [['Registos de alteração', e.totais.registos], ['Fichas criadas', e.totais.criadas], ['Fichas alteradas (diferentes)', e.totais.fichasAlteradas], ['Fichas com fotografia (hoje)', e.fotografias.comFotografia], ['Fichas sem fotografia (hoje)', e.fotografias.semFotografia + e.fotografias.semFicheiro], ['Fotografias postas pelos utilizadores no período', e.totais.fotografiasMudadas], ['Fotografias postas pela carga no período', e.totais.fotografiasDaCarga], ['Utilizadores que alteraram', e.totais.utilizadores], ['Movimentos na carreira', e.totais.movimentos]].map(([rotulo, valor]) => ({ rotulo, valor })), contar: false },
        { titulo: 'Fotografias nas fichas (hoje)', colunas: [{ titulo: 'Fichas', valor: (l) => l.grupo }, { titulo: 'Total', valor: (l) => l.total, alinhar: 'right' }, { titulo: 'Com fotografia', valor: (l) => l.comFotografia, alinhar: 'right' }, { titulo: 'Sem fotografia', valor: (l) => l.semFotografia + l.semFicheiro, alinhar: 'right' }], linhas: e.fotografias.grupos, contar: false },
        { titulo: 'Fotografias dos militares, por posto', colunas: [{ titulo: 'Posto', valor: (l) => l.postoNome }, { titulo: 'Militares', valor: (l) => l.total, alinhar: 'right' }, { titulo: 'Com fotografia', valor: (l) => l.comFotografia, alinhar: 'right' }, { titulo: 'Sem fotografia', valor: (l) => l.semFotografia, alinhar: 'right' }], linhas: e.fotografias.militaresPorPosto, contar: false },
        { titulo: 'Militares sem fotografia', colunas: [{ titulo: 'Posto', valor: (l) => l.postoAbreviatura || l.postoNome }, { titulo: 'Nome', valor: (l) => l.nome }, { titulo: 'NIP', valor: (l) => l.nip }, { titulo: 'Unidade', valor: (l) => l.unidade }], linhas: e.fotografias.militaresSemFotografia },
        { titulo: 'Fichas alteradas no período', colunas: [{ titulo: 'Posto', valor: (l) => l.postoNome }, { titulo: 'Nome', valor: (l) => l.nome }, { titulo: 'Alterações', valor: (l) => l.vezes, alinhar: 'right' }, { titulo: 'Última', valor: (l) => dataHoraPt(l.ultima) }, { titulo: 'O que mudou', valor: (l) => l.campos }, { titulo: 'Por', valor: (l) => l.por }], linhas: e.fichasAlteradas },
        { titulo: 'Por mês', colunas: [{ titulo: 'Mês', valor: (l) => nomeMes(l.mes) }, { titulo: 'Criadas', valor: (l) => l.criadas, alinhar: 'right' }, { titulo: 'Alterações', valor: (l) => l.alteradas, alinhar: 'right' }, { titulo: 'Outras', valor: (l) => l.outras, alinhar: 'right' }, { titulo: 'Fichas', valor: (l) => l.fichas, alinhar: 'right' }], linhas: e.porMes, contar: false },
        { titulo: 'Dados que mais mudaram', colunas: t('Vezes'), linhas: e.porCampo },
        { titulo: 'Por utilizador', colunas: [{ titulo: 'Utilizador', valor: (l) => l.nome }, { titulo: 'Total', valor: (l) => l.total, alinhar: 'right' }, { titulo: 'Criadas', valor: (l) => l.criadas, alinhar: 'right' }, { titulo: 'Alterações', valor: (l) => l.alteradas, alinhar: 'right' }, { titulo: 'Fichas', valor: (l) => l.fichas, alinhar: 'right' }], linhas: e.porUtilizador },
        { titulo: 'Por tipo de ficha', colunas: t('Alterações'), linhas: e.porTipo },
        { titulo: 'Por unidade', colunas: t('Alterações'), linhas: e.porUnidade },
        { titulo: 'Por tipo de alteração', colunas: t('Vezes'), linhas: e.porAcao },
        { titulo: 'Fichas mais alteradas', colunas: [{ titulo: 'Nome', valor: (l) => l.nome }, { titulo: 'Função', valor: (l) => l.vinculo }, { titulo: 'Unidade', valor: (l) => l.unidade }, { titulo: 'Alterações', valor: (l) => l.valor, alinhar: 'right' }], linhas: e.maisAlteradas },
        { titulo: 'Movimentos na carreira (história das fichas)', colunas: t('Quantos'), linhas: e.movimentos },
      ],
    }
  }
  const exportar = (fn) => fn(documento()).catch((x) => avisar(`Não foi possível exportar: ${x.message}`, 'erro'))

  return (
    <>
      <Cabecalho titulo="Estatísticas das alterações das fichas" subtitulo="o que se criou e alterou nas fichas, quando, por quem e em que dados" migalhas={[['Administração'], ['Auditoria', '/auditoria'], ['Estatísticas das fichas']]} />
      <Painel>
        <div className="row g-2 align-items-end">
          <div className="col-md-3"><label className="small text-muted">De</label><InputData className="form-control form-control-sm" value={f.de} onChange={(x) => setF({ ...f, de: x.target.value })} /></div>
          <div className="col-md-3"><label className="small text-muted">Até</label><InputData className="form-control form-control-sm" value={f.ate} onChange={(x) => setF({ ...f, ate: x.target.value })} /></div>
          <div className="col-md-6 text-md-end">
            <div className="btn-group btn-group-sm me-2 mb-1" role="group" aria-label="Período">
              {ATALHOS.map(([k, t]) => <button key={k} type="button" className="btn btn-white" onClick={() => setF(periodo(k))}>{t}</button>)}
            </div>
            {e && <span className="small text-muted me-2">Período: {dataPt(e.periodo.de)} a {dataPt(e.periodo.ate)}</span>}
            <button type="button" className="btn btn-sm btn-white me-1" disabled={!e} onClick={() => exportar(documentoPdf)}><i className="fa fa-file-pdf me-1" />PDF</button>
            <button type="button" className="btn btn-sm btn-white" disabled={!e} onClick={() => exportar(documentoExcel)}><i className="fa fa-file-excel me-1" />Excel</button>
          </div>
        </div>
      </Painel>
      {!e ? <Carregando /> : <>
        <div className="row g-2 mb-3">
          <Cartao icone="fa-edit" titulo="Registos" valor={e.totais.registos} detalhe="alterações no período" />
          <Cartao icone="fa-user-plus" titulo="Fichas criadas" valor={e.totais.criadas} />
          <Cartao icone="fa-id-card" titulo="Fichas alteradas" valor={e.totais.fichasAlteradas} detalhe="fichas diferentes" />
          <Cartao icone="fa-camera" titulo="Com fotografia" valor={e.fotografias.comFotografia} detalhe={`de ${e.fotografias.total} fichas activas`} />
          <Cartao icone="fa-users-cog" titulo="Utilizadores" valor={e.totais.utilizadores} detalhe="que alteraram" />
          <Cartao icone="fa-chevron-up" titulo="Movimentos" valor={e.totais.movimentos} detalhe="promoções, nomeações…" />
        </div>
        <Painel titulo="Por mês" icone="fa-chart-bar"><PorMes meses={e.porMes} /></Painel>
        <Painel titulo="Fotografias nas fichas (hoje)" icone="fa-camera">
          <p className="small text-muted">As fichas activas que têm mesmo a fotografia ligada (e o ficheiro guardado). No período, {e.totais.fotografiasMudadas} fotografia(s) foram postas ou mudadas pelos utilizadores{e.totais.fotografiasDaCarga ? ` e ${e.totais.fotografiasDaCarga} pela carga das relações nominais` : ''}.</p>
          <table className="table table-sm small mb-0"><thead><tr><th>Fichas</th><th className="text-end">Total</th><th className="text-end">Com fotografia</th><th className="text-end">Sem fotografia</th></tr></thead>
            <tbody>{e.fotografias.grupos.map((g) => <tr key={g.grupo}><td>{g.grupo}</td><td className="text-end">{g.total}</td><td className="text-end fw-bold">{g.comFotografia}</td><td className="text-end">{g.semFotografia + g.semFicheiro}{g.semFicheiro ? <span className="text-danger ms-1" title="Ligada à ficha, mas o ficheiro não está guardado: ponha a fotografia de novo">({g.semFicheiro} sem ficheiro)</span> : null}</td></tr>)}</tbody>
            <tfoot><tr className="fw-bold"><td>Total</td><td className="text-end">{e.fotografias.total}</td><td className="text-end">{e.fotografias.comFotografia}</td><td className="text-end">{e.fotografias.semFotografia + e.fotografias.semFicheiro}</td></tr></tfoot>
          </table>
        </Painel>
        <Painel titulo="Fotografias dos militares, por posto" icone="fa-user-tie">
          <p className="small text-muted">O efectivo e os agregados (fichas activas), do posto mais alto ao mais baixo. «Com fotografia» conta só quem tem a fotografia ligada e o ficheiro guardado.</p>
          <div className="table-responsive">
            <table className="table table-sm small mb-0"><thead><tr><th>Posto</th><th className="text-end">Militares</th><th className="text-end">Com fotografia</th><th className="text-end">Sem fotografia</th><th style={{ width: '30%' }}></th></tr></thead>
              <tbody>{e.fotografias.militaresPorPosto.map((x) => <tr key={x.posto || 'sem'}><td>{x.postoNome}</td><td className="text-end">{x.total}</td><td className="text-end fw-bold">{x.comFotografia}</td><td className={`text-end ${x.semFotografia ? 'text-danger' : ''}`}>{x.semFotografia}</td><td><div className="progress" style={{ height: 8 }} title={`${Math.round((x.comFotografia / x.total) * 100)}% com fotografia`}><div className="progress-bar bg-success" style={{ width: `${(x.comFotografia / x.total) * 100}%` }} /></div></td></tr>)}</tbody>
              <tfoot><tr className="fw-bold"><td>Total</td><td className="text-end">{e.fotografias.militaresPorPosto.reduce((n, x) => n + x.total, 0)}</td><td className="text-end">{e.fotografias.militaresPorPosto.reduce((n, x) => n + x.comFotografia, 0)}</td><td className="text-end">{e.fotografias.militaresPorPosto.reduce((n, x) => n + x.semFotografia, 0)}</td><td></td></tr></tfoot>
            </table>
          </div>
        </Painel>
        {e.fotografias.militaresSemFotografia.length > 0 && (
          <Painel titulo={`Militares sem fotografia (${e.fotografias.militaresSemFotografia.length})`} icone="fa-user-slash" corpo={false}>
            <Tabela titulo="Militares sem fotografia" colunas={[
              { chave: 'posto', titulo: 'Posto', valor: (x) => x.postoNome },
              { chave: 'nome', titulo: 'Nome', valor: (x) => x.nome, mostrar: (x) => <Link to={`/pessoas/${x.id}`}>{x.nome}</Link> },
              { chave: 'nip', titulo: 'NIP', valor: (x) => x.nip },
              { chave: 'unidade', titulo: 'Unidade', valor: (x) => x.unidade },
              { chave: 'semFicheiro', titulo: 'Nota', valor: (x) => (x.semFicheiro ? 'ligada, mas sem o ficheiro' : '') },
            ]} linhas={e.fotografias.militaresSemFotografia} porPagina={25} />
          </Painel>
        )}
        <Painel titulo={`Fichas alteradas no período (${e.fichasAlteradas.length})`} icone="fa-id-card" corpo={false}>
          <Tabela titulo="Fichas alteradas" subtitulo={`de ${dataPt(e.periodo.de)} a ${dataPt(e.periodo.ate)}`} vazio="Nenhuma ficha alterada no período." colunas={[
            { chave: 'posto', titulo: 'Posto', valor: (x) => x.postoNome },
            { chave: 'nome', titulo: 'Nome', valor: (x) => x.nome, mostrar: (x) => <Link to={`/pessoas/${x.id}`}>{x.nome}</Link> },
            { chave: 'nip', titulo: 'NIP / n.º', valor: (x) => x.nip },
            { chave: 'vinculoNome', titulo: 'Função', valor: (x) => x.vinculoNome },
            { chave: 'unidade', titulo: 'Unidade', valor: (x) => x.unidade },
            { chave: 'vezes', titulo: 'Alterações', valor: (x) => x.vezes, alinhar: 'end' },
            { chave: 'ultima', titulo: 'Última', valor: (x) => x.ultima, mostrar: (x) => dataHoraPt(x.ultima) },
            { chave: 'campos', titulo: 'O que mudou', valor: (x) => x.campos },
            { chave: 'por', titulo: 'Por', valor: (x) => x.por },
          ]} linhas={e.fichasAlteradas} porPagina={25} />
        </Painel>
        <div className="row">
          <div className="col-lg-6"><Painel titulo="Dados que mais mudaram" icone="fa-list-ol"><Barras itens={e.porCampo.slice(0, 15)} /></Painel></div>
          <div className="col-lg-6">
            <Painel titulo="Por utilizador" icone="fa-user-edit">
              {!e.porUtilizador.length ? <div className="text-muted small">Nada no período.</div> : (
                <table className="table table-sm small mb-0"><thead><tr><th>Utilizador</th><th className="text-end">Total</th><th className="text-end">Criadas</th><th className="text-end">Alterações</th><th className="text-end">Fichas</th></tr></thead>
                  <tbody>{e.porUtilizador.map((q) => <tr key={q.utilizador}><td>{q.nome}</td><td className="text-end fw-bold">{q.total}</td><td className="text-end">{q.criadas}</td><td className="text-end">{q.alteradas}</td><td className="text-end">{q.fichas}</td></tr>)}</tbody>
                </table>
              )}
            </Painel>
          </div>
          <div className="col-lg-6"><Painel titulo="Por tipo de ficha" icone="fa-users"><Barras itens={e.porTipo} /></Painel></div>
          <div className="col-lg-6"><Painel titulo="Por tipo de alteração" icone="fa-tasks"><Barras itens={e.porAcao} /></Painel></div>
          <div className="col-lg-6"><Painel titulo="Por unidade" icone="fa-sitemap"><Barras itens={e.porUnidade.slice(0, 15)} /></Painel></div>
          <div className="col-lg-6"><Painel titulo="Movimentos na carreira" icone="fa-chevron-up"><Barras itens={e.movimentos} vazio="Sem promoções, nomeações ou outros movimentos no período." /></Painel></div>
        </div>
        <Painel titulo="Fichas mais alteradas" icone="fa-fire">
          {!e.maisAlteradas.length ? <div className="text-muted small">Nada no período.</div> : (
            <table className="table table-sm small mb-0"><thead><tr><th>Nome</th><th>Função</th><th>Unidade</th><th className="text-end">Alterações</th></tr></thead>
              <tbody>{e.maisAlteradas.map((x) => <tr key={x.id}><td>{x.nome}</td><td>{x.vinculo}</td><td>{x.unidade}</td><td className="text-end fw-bold">{x.valor}</td></tr>)}</tbody>
            </table>
          )}
        </Painel>
      </>}
    </>
  )
}
