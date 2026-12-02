import { Link } from 'react-router-dom'
import { t as tx, localAtual } from '../../i18n/linguas'

/*
  As peças do painel inicial, todas clicáveis: o cartão inteiro (não só o rodapé) leva à página do número, e cada
  barra dos gráficos à página do que representa (a turma, a cadeira, o dia das estatísticas…).
*/

const numero = (v) => (typeof v === 'number' ? v.toLocaleString(localAtual()) : v ?? '—')

// o cartão grande (Color Admin «widget-stats»), clicável por inteiro; com «aoClicar» em vez de «para», é um botão
export function CartaoNumero({ cor, icone, titulo, valor, extra, para, aoClicar, coluna = 'col-xl-3 col-md-6' }) {
  const corpo = (
    <div className={`widget widget-stats ${cor} mb-0 h-100`}>
      <div className="stats-icon"><i className={`fa ${icone}`} /></div>
      <div className="stats-info"><h4>{titulo}</h4><p>{numero(valor)}</p></div>
      <div className="stats-link"><span>{extra} <i className="fa fa-arrow-alt-circle-right" /></span></div>
    </div>
  )
  return (
    <div className={`${coluna} mb-3`}>
      {aoClicar
        ? <button type="button" className="esg-cartao-link w-100 border-0 p-0 bg-transparent text-start" onClick={aoClicar}>{corpo}</button>
        : <Link to={para} className="esg-cartao-link">{corpo}</Link>}
    </div>
  )
}

// o cartão pequeno do estado do ano (um número, uma cor de alerta), clicável
export function CartaoEstado({ icone, titulo, valor, sufixo = '', alerta = false, bom = false, para, dica, coluna = 'col-xl-2 col-md-4 col-6' }) {
  return (
    <div className={`${coluna} mb-3`}>
      <Link to={para} className={`esg-cartao-estado ${alerta ? 'alerta' : bom ? 'bom' : ''}`} title={dica}>
        <i className={`fa ${icone}`} />
        <span className="valor">{valor === null || valor === undefined ? '—' : `${numero(valor)}${sufixo}`}</span>
        <span className="titulo">{titulo}</span>
      </Link>
    </div>
  )
}

/*
  Barras horizontais clicáveis: linhas [{ chave, nome, valor, para, cor?, detalhe? }]; o máximo é o maior valor
  (ou «maximo», p. ex. 100 para percentagens). Sem linhas, diz-o.
*/
export function BarrasClicaveis({ linhas, maximo, sufixo = '', vazio }) {
  if (!linhas.length) return <p className="text-muted mb-0">{vazio ?? tx('Sem dados.')}</p>
  const max = maximo ?? Math.max(1, ...linhas.map((l) => Number(l.valor) || 0))
  return (
    <div className="esg-barras">
      {linhas.map((l) => (
        <Link key={l.chave} to={l.para} className="esg-barra-linha" title={l.detalhe ? `${l.nome} — ${l.detalhe}` : l.nome}>
          <span className="nome text-truncate">{l.nome}</span>
          <span className="trilho"><span className="enchimento" style={{ width: `${Math.max(2, ((Number(l.valor) || 0) / max) * 100)}%`, background: l.cor ?? '#861d0c' }} /></span>
          <span className="valor">{l.valor === null || l.valor === undefined ? '—' : `${numero(l.valor)}${sufixo}`}</span>
        </Link>
      ))}
    </div>
  )
}

// colunas verticais clicáveis (uma por ano, por dia…): colunas [{ chave, rotulo, valor, para, dica }]
export function ColunasClicaveis({ colunas, cor = '#861d0c' }) {
  const max = Math.max(1, ...colunas.map((c) => Number(c.valor) || 0))
  return (
    <div className="esg-colunas">
      {colunas.map((c) => (
        <Link key={c.chave} to={c.para} className="esg-coluna" title={c.dica ?? `${c.rotulo}: ${numero(c.valor)}`}>
          <span className="valor">{numero(c.valor)}</span>
          <span className="pilha"><span className="barra" style={{ height: `${((Number(c.valor) || 0) / max) * 100}%`, background: cor }} /></span>
          <span className="rotulo">{c.rotulo}</span>
        </Link>
      ))}
    </div>
  )
}
