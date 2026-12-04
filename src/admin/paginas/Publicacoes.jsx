import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, obterFicheiro } from '../api'
import { COLECOES } from '../esquemas'
import { Aviso, CabecalhoPagina, Carregando, Erro, Painel } from '../componentes/Ui'
import { PreVisualizacao } from '../editor/Laterais'
import { dataHora } from '../formatar'
import { t as tx } from '../../i18n/linguas'
import { useSessao } from '../sessaoContexto'
import Delegacoes from './Delegacoes'

// os campos que mudam numa alteração (pelos nomes do formulário)
function camposAlterados(p) {
  if (!p.publicados) return []
  const def = COLECOES[p.colecao]
  const rotulo = (k) => def?.campos?.find((c) => c.nome === k)?.rotulo || k
  return Object.keys({ ...p.publicados, ...p.dados }).filter((k) => !k.startsWith('_') && JSON.stringify(p.publicados[k]) !== JSON.stringify(p.dados[k])).map(rotulo)
}

// o que não é do site: avisos e inquéritos do portal, contas e papéis do painel
const OUTROS = {
  avisos_gerais: { rotulo: tx('Aviso geral do portal'), cor: 'bg-teal', feito: tx('«{0}» aprovado: os estudantes já o recebem.') },
  inqueritos: { rotulo: tx('Inquérito institucional'), cor: 'bg-purple', feito: tx('«{0}» aprovado: o inquérito foi lançado no portal.') },
  utilizadores: { rotulo: tx('Conta do painel de gestão'), cor: 'bg-dark', feito: tx('«{0}»: aprovado.') },
  comentarios: { rotulo: tx('Comentário de um visitante do site'), cor: 'bg-indigo', feito: tx('«{0}» aprovado: já aparece no site.') },
  distribuicao_docente: { rotulo: tx('Distribuição de serviço docente'), cor: 'bg-orange', etiqueta: tx('Docentes nas cadeiras'), feito: tx('«{0}» aprovada: os docentes já têm as cadeiras.') },
  director_curso: { rotulo: tx('Director de Curso'), cor: 'bg-primary', etiqueta: tx('Designação'), feito: tx('«{0}»: aprovado.') },
  ano_letivo: { rotulo: tx('Ano lectivo'), cor: 'bg-dark', etiqueta: tx('Fechar / reabrir'), feito: tx('«{0}»: aprovado.') },
  certificados_curso: { rotulo: tx('Diplomas e certificados de curso'), cor: 'bg-success', etiqueta: tx('Diplomas'), feito: tx('«{0}» aprovados: a Administração Escolar já os pode imprimir.') },
  visitas_biblioteca: { rotulo: tx('Pedido de visita à biblioteca'), cor: 'bg-info', etiqueta: tx('Visita'), feito: tx('«{0}»: deferida; o visitante recebe a resposta.') },
  biblioteca_obras: { rotulo: tx('Obra da biblioteca para o portal'), cor: 'bg-dark', etiqueta: tx('Biblioteca'), feito: tx('«{0}» aprovada: já aparece no portal.') },
  publicacao_notas: { rotulo: tx('Publicação de notas'), cor: 'bg-red', etiqueta: tx('Notas'), feito: tx('«{0}»: notas publicadas, os estudantes já as vêem.') },
}

/*
  A lista dos docentes nas cadeiras: o Comandante aprova (as recomendações são opcionais), manda refazer (os docentes
  propostos ficam, o Ensino corrige pelas recomendações) ou rejeita (os propostos saem das cadeiras e faz-se uma lista
  nova). O Ensino vê as recomendações na Alocação de docentes.
*/
function DecisaoDistribuicao({ aoDecidir }) {
  const [texto, setTexto] = useState('')
  const [a, setA] = useState(false)
  const t = texto.trim()
  const fazer = async (decisao) => { setA(true); try { await aoDecidir(decisao, t || undefined) } finally { setA(false) } }
  return (
    <div className="mt-3">
      <label className="form-label small fw-bold mb-1">{tx('Recomendações ao Ensino')}
        <textarea className="form-control mt-1 mb-2 fw-normal" rows={2} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={tx('Opcional ao aprovar; obrigatório para mandar refazer ou rejeitar')} />
      </label>
      <div className="d-flex flex-wrap gap-2">
        <button type="button" className="btn btn-success" disabled={a} onClick={() => fazer('aprovar')}><i className="fa fa-check me-1" />{tx('Aprovar')}</button>
        <button type="button" className="btn btn-warning" disabled={a || t.length < 3} onClick={() => fazer('refazer')} title={tx('Volta ao Ensino com as recomendações; os docentes propostos ficam para corrigir')}><i className="fa fa-undo me-1" />{tx('Mandar refazer')}</button>
        <button type="button" className="btn btn-danger" disabled={a || t.length < 3} onClick={() => fazer('rejeitar')} title={tx('Os docentes propostos saem das cadeiras; o Ensino faz uma lista nova')}><i className="fa fa-times me-1" />{tx('Rejeitar')}</button>
      </div>
    </div>
  )
}

/*
  À espera do Comandante: notícias, artigos, eventos, revistas, banners, cursos, pessoas e páginas do site que
  alguém quer publicar ou alterar; os avisos gerais e os inquéritos institucionais do portal; as contas novas e as
  mudanças de papel do painel. Pré-visualizar mostra como fica no site; numa alteração, o site continua com a versão
  aprovada até se decidir. Recusar pede o motivo, que quem pediu vê.
*/
// quem decide por delegação do Comandante vê-o em cada pedido
const PorDelegacao = ({ p }) => (p.porDelegacao ? <div className="small mt-1"><span className="badge bg-light text-dark border"><i className="fa fa-user-tie me-1" />{tx('Por delegação do Comandante: {0}', { 0: tx(p.porDelegacao) })}</span></div> : null)

function Publicacoes() {
  const { utilizador } = useSessao()
  const eComandante = utilizador?.papel === 'comandante'
  const [delegar, setDelegar] = useState(false)
  const [papeis, setPapeis] = useState({})
  useEffect(() => { api('/papeis').then((r) => setPapeis(Object.fromEntries(r.papeis.map((p) => [p.id, p.nome])))).catch(() => {}) }, [])
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  const [previa, setPrevia] = useState(null)
  const [recusar, setRecusar] = useState(null) // { p, motivo }
  const carregar = useCallback(() => api('/publicacoes').then((r) => { setErro(''); setLista(r) }).catch((e) => setErro(e.message)), [])
  useEffect(() => { carregar() }, [carregar])
  // chega logo o que outros pedem entretanto (avisos instantâneos)
  useEffect(() => {
    window.addEventListener('esg-tempo-real', carregar)
    return () => window.removeEventListener('esg-tempo-real', carregar)
  }, [carregar])

  async function decidir(p, decisao, motivo) {
    try {
      const r = await api(`/publicacoes/${p.colecao}/${encodeURIComponent(p.id)}/decisao`, { metodo: 'POST', corpo: { decisao, ...(motivo ? { motivo } : {}) } })
      const outro = OUTROS[p.colecao]
      // distribuição aprovada: os docentes novos recebem a conta por e-mail (sem servidor de e-mail, a ficha de acesso)
      const contas = p.colecao === 'distribuicao_docente' && decisao === 'aprovar' && r?.contasNovas
        ? ` ${r.semEmail ? tx('{0} docente(s) novo(s): sem servidor de e-mail, a Repartição de Pessoal e Quadros entrega a ficha de acesso.', { 0: r.contasNovas }) : tx('{0} docente(s) novo(s) receberam a conta por e-mail.', { 0: r.emails })}`
        : ''
      const dist = { refazer: tx('«{0}» devolvida ao Ensino para refazer, com as suas recomendações.', { 0: p.titulo }), rejeitar: tx('«{0}» rejeitada: os docentes propostos saíram das cadeiras e o Ensino faz uma lista nova.', { 0: p.titulo }) }[decisao]
      setAviso({ texto: dist ?? (decisao === 'aprovar'
        ? (outro ? outro.feito.replace('{0}', p.titulo) + contas : tx('«{0}» aprovado: já está no site.', { 0: p.titulo }))
        : (outro ? tx('«{0}» recusado.', { 0: p.titulo }) : tx('«{0}» recusado. Quem o escreveu vê o motivo no editor.', { 0: p.titulo }))) })
      setRecusar(null)
      carregar()
      window.dispatchEvent(new Event('esg-publicacoes'))
    } catch (e) {
      setAviso({ tipo: 'erro', texto: e.message })
    }
  }

  return (
    <>
      <CabecalhoPagina titulo={tx('Por aprovar')} subtitulo={tx('o site, os comentários dos visitantes, os avisos e inquéritos do portal, os docentes nas cadeiras, as notas e as contas do painel só avançam com a aprovação do Comandante')} migalhas={[{ rotulo: tx('Por aprovar') }]}>
        {eComandante && <button type="button" className="btn btn-white" onClick={() => setDelegar(true)}><i className="fa fa-user-tie me-1" />{tx('O que delego')}</button>}
      </CabecalhoPagina>
      {delegar && <Delegacoes onFechar={() => { setDelegar(false); carregar() }} />}
      {erro && <Erro texto={erro} onRepetir={carregar} />}
      {!lista && !erro && <Carregando />}
      {lista?.length === 0 && <div className="alert alert-success"><i className="fa fa-check-circle me-2" />{tx('Não há nada à espera de aprovação.')}</div>}
      {lista?.map((p) => {
        const outro = OUTROS[p.colecao]
        if (outro) {
          const conta = p.colecao === 'utilizadores'
          return (
            <Painel key={`${p.colecao}/${p.id}`} titulo={<><span className={`badge ${outro.cor} me-2`}>{conta ? (p.tipo === 'conta' ? tx('Conta nova') : tx('Mudança de papel')) : outro.etiqueta ?? tx('Nova publicação')}</span>{outro.rotulo}</>}>
              <div className="d-flex flex-wrap gap-3 align-items-start">
                <div className="flex-grow-1" style={{ minWidth: 240 }}>
                  <h4 className="mb-1">{p.titulo}</h4>
                  {conta
                    ? <p className="mb-2">{p.email} · {p.tipo === 'conta' ? tx('papel: {0}', { 0: papeis[p.papel] || p.papel }) : tx('de {0} para {1}', { 0: papeis[p.de] || p.de, 1: papeis[p.papel] || p.papel })}</p>
                    : <p className="text-muted mb-2" style={{ whiteSpace: 'pre-wrap' }}>{p.resumo}</p>}
                  {(p.anexos ?? []).map((a) => <div key={a.caminho} className="small mb-1"><button type="button" className="btn btn-xs btn-white" onClick={() => obterFicheiro(`${a.caminho}?ver=1`, a.nome, { abrir: true }).catch(() => {})}><i className="fa fa-id-card me-1 text-danger" />{tx('Abrir: {0}', { 0: a.nome })}</button></div>)}
                  {p.destino && <div className="small mb-1"><b>{p.colecao === 'comentarios' ? tx('Em:') : tx('Para:')}</b> {p.destino}</div>}
                  {p.ligacao && <div className="small mb-1"><Link to={p.ligacao}><i className={`fa ${p.colecao === 'distribuicao_docente' ? 'fa-print' : p.colecao === 'biblioteca_obras' ? 'fa-book' : p.colecao === 'visitas_biblioteca' ? 'fa-calendar-check' : 'fa-table'} me-1`} />{p.colecao === 'distribuicao_docente' ? tx('Ver e imprimir a lista') : p.colecao === 'biblioteca_obras' ? tx('Ver a ficha da obra') : p.colecao === 'visitas_biblioteca' ? tx('Ver as visitas marcadas') : tx('Ver a pauta completa')}</Link></div>}
                  <div className="small text-muted">{p.colecao === 'comentarios'
                    ? tx('Revisto pela equipa de comunicação ({0}), {1}.', { 0: p.pedidoPor || '—', 1: dataHora(p.pedidoEm) })
                    : tx('Pedido por {0}, {1}.', { 0: p.pedidoPor || '—', 1: dataHora(p.pedidoEm) })}</div>
                  <PorDelegacao p={p} />
                </div>
                {p.colecao !== 'distribuicao_docente' && <div className="d-flex flex-wrap gap-2">
                  <button type="button" className="btn btn-success" onClick={() => decidir(p, 'aprovar')}><i className="fa fa-check me-1" />{p.colecao === 'visitas_biblioteca' ? tx('Deferir') : tx('Aprovar')}</button>
                  <button type="button" className="btn btn-danger" onClick={() => setRecusar({ p, motivo: '' })}><i className="fa fa-times me-1" />{p.colecao === 'visitas_biblioteca' ? tx('Indeferir') : tx('Recusar')}</button>
                </div>}
              </div>
              {p.colecao === 'distribuicao_docente' && <DecisaoDistribuicao aoDecidir={(decisao, texto) => decidir(p, decisao, texto)} />}
              {recusar?.p === p && (
                <div className="d-flex flex-wrap gap-2 mt-3">
                  <input className="form-control flex-grow-1" style={{ minWidth: 240 }} autoFocus value={recusar.motivo} onChange={(e) => setRecusar({ ...recusar, motivo: e.target.value })} placeholder={tx('Motivo da recusa')} aria-label={tx('Motivo da recusa')} />
                  <button type="button" className="btn btn-danger" disabled={recusar.motivo.trim().length < 3} onClick={() => decidir(p, 'recusar', recusar.motivo.trim())}>{tx('Confirmar recusa')}</button>
                  <button type="button" className="btn btn-white" onClick={() => setRecusar(null)}>{tx('Cancelar')}</button>
                </div>
              )}
            </Painel>
          )
        }
        const def = COLECOES[p.colecao]
        const mudam = camposAlterados(p)
        return (
          <Painel key={`${p.colecao}/${p.id}`} titulo={<>{p.tipo === 'alterar' ? <span className="badge bg-warning text-dark me-2">{tx('Alteração')}</span> : <span className="badge bg-info me-2">{tx('Nova publicação')}</span>}{def?.singular ? tx(def.singular).replace(/^./, (c) => c.toUpperCase()) : tx('Página do site')}</>}>
            <div className="d-flex flex-wrap gap-3 align-items-start">
              {def?.documento?.capa && p.dados[def.documento.capa] && <img src={p.dados[def.documento.capa]} alt="" style={{ width: 160, height: 100, objectFit: 'cover', borderRadius: 8 }} />}
              <div className="flex-grow-1" style={{ minWidth: 240 }}>
                <h4 className="mb-1">{p.titulo || tx('Sem título')}</h4>
                {def?.documento?.entrada && p.dados[def.documento.entrada] && <p className="text-muted mb-2">{p.dados[def.documento.entrada]}</p>}
                <div className="small text-muted">{tx('Pedido por {0}, {1}.', { 0: p.pedidoPor || '—', 1: dataHora(p.pedidoEm) })}</div>
                <PorDelegacao p={p} />
                {p.tipo === 'alterar' && <div className="small mt-1"><b>{tx('O que muda:')}</b> {mudam.length ? mudam.join(', ') : tx('(sem diferenças visíveis)')} <span className="text-muted">— {tx('o site mostra a versão aprovada até decidir.')}</span></div>}
              </div>
              <div className="d-flex flex-wrap gap-2">
                {def?.documento && <button type="button" className="btn btn-white" onClick={() => setPrevia({ item: p.dados, doc: def.documento })}><i className="fa fa-eye me-1" />{tx('Pré-visualizar')}</button>}
                <button type="button" className="btn btn-success" onClick={() => decidir(p, 'aprovar')}><i className="fa fa-check me-1" />{tx('Aprovar e publicar')}</button>
                <button type="button" className="btn btn-danger" onClick={() => setRecusar({ p, motivo: '' })}><i className="fa fa-times me-1" />{tx('Recusar')}</button>
              </div>
            </div>
            {recusar?.p === p && (
              <div className="d-flex flex-wrap gap-2 mt-3">
                <input className="form-control flex-grow-1" style={{ minWidth: 240 }} autoFocus value={recusar.motivo} onChange={(e) => setRecusar({ ...recusar, motivo: e.target.value })} placeholder={tx('Motivo da recusa (quem escreveu vê-o no editor)')} aria-label={tx('Motivo da recusa')} />
                <button type="button" className="btn btn-danger" disabled={recusar.motivo.trim().length < 3} onClick={() => decidir(p, 'recusar', recusar.motivo.trim())}>{tx('Confirmar recusa')}</button>
                <button type="button" className="btn btn-white" onClick={() => setRecusar(null)}>{tx('Cancelar')}</button>
              </div>
            )}
          </Painel>
        )
      })}
      {previa && <PreVisualizacao item={previa.item} doc={previa.doc} onFechar={() => setPrevia(null)} />}
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

export default Publicacoes
