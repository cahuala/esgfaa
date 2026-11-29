import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import JanelaFormulario from '../JanelaFormulario'
import { useSessao } from '../sessaoContexto'
import { Bloqueio, Vazio } from '../componentes'
import { dataHora, estadoSessao, faltam, nota, primeiroNome } from '../formatar'
import { lerContinuar, registarContinuar } from '../recentes'
import { concluida, listarAtividades, tipoVisual } from './atividades'
import VerMaterial from './VerMaterial'
import NovaAtividade from './NovaAtividade'
import Trabalhos from './Trabalhos'
import Questionarios from './Questionarios'
import Inquerito from './Inquerito'
import Workshop from './Workshop'
import { t as tx } from '../../i18n/linguas'

/*
  Sala de aula do estudante: os capítulos à direita (cada um abre a lista dos seus itens)
  e, ao meio, o que se escolheu — a entrada da sala, um capítulo ou a aula aberta
  (PDF no leitor, vídeo, página, pasta, trabalho, questionário…), com "anterior / seguinte".
  Endereços: ?capitulo=ID (ou "geral") e ?atividade=material-5, como na página da cadeira.
  O docente pode pré-visualizá-la (?ver=estudante): vê o que os estudantes veem, sem entregar nem responder; e abre
  os seus materiais aqui também (com os capítulos ao lado). Como no YouTube: a aula grande ao meio, a lista dos
  capítulos com o que já se viu à direita, e no canto de cima «Mensagem ao professor» sobre esse conteúdo.
*/
const chaveGrupo = (g) => (g.id === null ? 'geral' : String(g.id))

function SalaAula(props) {
  const { c, progresso, irPara, especie, atividadeId, capitulo, previsualizar } = props
  const { conta } = useSessao()
  const topo = useRef(null)
  const [alternados, setAlternados] = useState({}) // capítulos abertos/fechados à mão no índice
  const [indiceMovel, setIndiceMovel] = useState(false) // no telemóvel o índice abre-se por cima

  // só o que o estudante pode ver (os questionários por publicar não contam)
  // (na pré-visualização do docente tiram-se também as atividades e os capítulos escondidos)
  const atividades = useMemo(() => listarAtividades(c).filter((a) => !(a.especie === 'questionario' && a.publicado === false) && !(previsualizar && a.visivel === false)), [c, previsualizar])
  const grupos = useMemo(() => [
    { id: null, titulo: tx('Geral'), resumo: '', itens: atividades.filter((a) => (a.secaoId ?? null) === null) },
    ...c.secoes.filter((s) => !previsualizar || s.visivel !== false).map((s) => ({ ...s, itens: atividades.filter((a) => a.secaoId === s.id) })),
  ].filter((g) => g.id !== null || g.itens.length > 0), [c.secoes, atividades, previsualizar])
  const ordem = grupos.flatMap((g) => g.itens)
  const atual = especie ? ordem.find((a) => a.chave === `${especie}-${atividadeId}`) : null
  const grupoAtual = atual ? grupos.find((g) => g.itens.includes(atual)) : capitulo ? grupos.find((g) => chaveGrupo(g) === capitulo) : null
  const feita = (a) => concluida(a, progresso)
  // o docente (fora da pré-visualização) não tem progresso: no índice vê só quantas actividades há
  const comProgresso = !props.eDocente || previsualizar
  // o docente carrega matéria em cada capítulo a partir daqui: { secaoId }
  const docente = props.eDocente && !previsualizar
  const [nova, setNova] = useState(null)
  const feitas = ordem.filter(feita).length
  // "continuar": a última aula aberta nesta cadeira; senão a primeira por fazer dos capítulos (a secção geral fica para o fim)
  const ultima = lerContinuar(conta.id)
  const daUltima = ultima?.cadeiraId === c.id ? ordem.find((a) => a.chave === ultima.chave && !a.bloqueio) : null
  const proxima = daUltima || [...ordem.filter((a) => a.secaoId), ...ordem.filter((a) => !a.secaoId)].find((a) => !a.bloqueio && !feita(a))

  // "Continuar onde parou" na página da turma
  useEffect(() => {
    if (atual && !previsualizar) registarContinuar(conta.id, { cadeiraId: c.id, cadeira: c.nome, chave: atual.chave, titulo: atual.titulo })
  }, [atual, conta.id, c.id, c.nome, previsualizar])

  // ir para outro sítio da sala e mostrar o topo da sala (não o da página)
  function ir(destino) {
    setIndiceMovel(false)
    irPara(previsualizar ? { ...destino, ver: 'estudante' } : destino)
    requestAnimationFrame(() => {
      const y = (topo.current?.getBoundingClientRect().top || 0) + window.scrollY - 80
      window.scrollTo({ top: Math.max(0, y) })
    })
  }
  const abrirItem = (a) => ir({ atividade: a.chave })
  const abrirGrupo = (g) => ir({ capitulo: chaveGrupo(g) })

  // os itens de um capítulo só aparecem no índice quando se clica nele (ou se é o da aula/capítulo à vista)
  const aberto = (g) => (chaveGrupo(g) in alternados ? alternados[chaveGrupo(g)] : g === grupoAtual)
  function clicarCapitulo(g) {
    const k = chaveGrupo(g)
    if (docente) { setAlternados((x) => ({ ...x, [k]: !aberto(g) })); return }
    if (aberto(g) && g === grupoAtual) { setAlternados((x) => ({ ...x, [k]: false })); return }
    setAlternados({ [k]: true })
    abrirGrupo(g)
  }

  let meio
  if (atual) meio = <Aula {...props} irPara={ir} carregarNoCapitulo={docente ? () => setNova({ secaoId: grupoAtual?.id ?? null }) : null} abrirComoDocente={(a) => irPara({ atividade: a.chave })} a={atual} grupo={grupoAtual} ordem={ordem} feita={feita} abrirItem={abrirItem} abrirGrupo={abrirGrupo} />
  else if (docente) meio = <EntradaDocente grupos={grupos} abrirCapitulo={(g) => setAlternados({ [chaveGrupo(g)]: true })} carregar={(g) => setNova({ secaoId: g.id })} />
  else if (grupoAtual) meio = <Capitulo g={grupoAtual} feita={feita} abrirItem={abrirItem} />
  else if (capitulo || especie) meio = <Vazio>{tx('Este conteúdo já não está disponível.')}</Vazio>
  else meio = <Entrada c={c} grupos={grupos} feita={feita} feitas={feitas} total={ordem.length} proxima={proxima} abrirItem={abrirItem} abrirGrupo={abrirGrupo} conta={conta} />

  return (
    <div className="row p-sala" ref={topo}>
      {previsualizar && (
        <div className="col-12">
          <div className="alert alert-info d-flex flex-wrap align-items-center gap-2 p-sala-previa">
            <i className="fa fa-user-graduate fa-lg" />
            <span className="flex-grow-1">{tx('Está a ver a sala de aula como os estudantes a vêem. Não aparecem as actividades escondidas; as datas de abertura e as condições não se aplicam a si.')}</span>
            <button type="button" className="btn btn-sm btn-white" onClick={() => irPara({})}><i className="fa fa-pen me-1" />{tx('Voltar ao modo de docente')}</button>
          </div>
        </div>
      )}
      <div className="col-12 d-lg-none mb-3">
        <button type="button" className="btn btn-white w-100 d-flex align-items-center gap-2 p-sala-abrir-indice" onClick={() => setIndiceMovel((x) => !x)} aria-expanded={indiceMovel} aria-controls="sala-indice">
          <i className="fa fa-list-ol" />
          <span className="flex-grow-1 text-start text-truncate">{atual ? atual.titulo : grupoAtual ? grupoAtual.titulo : tx('Índice da cadeira')}</span>
          {ordem.length > 0 && <span className="small text-muted">{feitas}/{ordem.length}</span>}
          <i className={`fa fa-chevron-${indiceMovel ? 'up' : 'down'}`} />
        </button>
      </div>
      <div className={`col-lg-8 col-xxl-9 p-sala-meio ${indiceMovel ? 'd-none d-lg-block' : ''}`}>{meio}</div>
      <aside id="sala-indice" className={`col-lg-4 col-xxl-3 ${indiceMovel ? '' : 'd-none d-lg-block'}`} aria-label={tx('Capítulos da cadeira')}>
        <div className="p-sala-indice">
          <div className="p-sala-indice-topo">
            <button type="button" className={`p-sala-inicio ${!atual && !grupoAtual ? 'ativo' : ''}`} onClick={() => ir({})}>
              <i className="fa fa-chalkboard me-2" />{tx('Sala de aula')}
            </button>
            {ordem.length > 0 && comProgresso && (
              <div className="p-sala-progresso" title={tx('{0} de {1} actividades concluídas', { 0: feitas, 1: ordem.length })}>
                <div className="progress"><div className="progress-bar bg-success" style={{ width: `${Math.round((feitas / ordem.length) * 100)}%` }} /></div>
                <span>{feitas}/{ordem.length}</span>
              </div>
            )}
          </div>
          {grupos.length === 0 && <div className="p-3 small text-muted">{tx('O docente ainda não organizou a matéria em capítulos.')}</div>}
          <ol className="p-sala-capitulos">
            {grupos.map((g, i) => {
              const k = chaveGrupo(g)
              const n = g.itens.filter(feita).length
              const estaAberto = aberto(g)
              const completo = g.itens.length > 0 && n === g.itens.length
              return (
                <li key={k} className={`p-sala-capitulo ${g === grupoAtual ? 'atual' : ''}`}>
                  <button type="button" className="p-sala-capitulo-cab" onClick={() => clicarCapitulo(g)} aria-expanded={estaAberto} aria-controls={`sala-cap-${k}`}>
                    <span className={`p-sala-num ${completo ? 'completo' : ''}`}>{completo ? <i className="fa fa-check" /> : g.id === null ? <i className="fa fa-home" /> : (grupos[0].id === null ? i : i + 1)}</span>
                    <span className="p-sala-capitulo-titulo">
                      <span>{g.titulo}</span>
                      <small>{g.fechado ? <><i className="fa fa-lock me-1" />{tx('Abre')} {dataHora(g.disponivelDe)}</> : comProgresso ? tx('{0} de {1} concluídas', { 0: n, 1: g.itens.length }) : tx('{0} actividade(s)', { 0: g.itens.length })}</small>
                    </span>
                    <i className={`fa fa-chevron-${estaAberto ? 'up' : 'down'} p-sala-seta`} aria-hidden="true" />
                  </button>
                  {estaAberto && (
                    <ul id={`sala-cap-${k}`} className="p-sala-itens">
                      {g.itens.length === 0 && !docente && <li className="p-sala-item vazio">{tx('Sem actividades neste capítulo.')}</li>}
                      {g.itens.map((a) => {
                        const t = tipoVisual(a)
                        return (
                          <li key={a.chave}>
                            <button type="button" className={`p-sala-item ${a === atual ? 'ativo' : ''} ${a.bloqueio ? 'fechado' : ''}`} onClick={() => abrirItem(a)} aria-current={a === atual ? 'page' : undefined}>
                              <span className={`p-sala-item-icone ${a.bloqueio ? 'bg-gray-400' : t.cor}`}><i className={`fa ${a.bloqueio ? 'fa-lock' : t.icone}`} /></span>
                              <span className="p-sala-item-titulo">{a.titulo}</span>
                              {comProgresso && <Marca a={a} feita={feita(a)} />}
                            </button>
                          </li>
                        )
                      })}
                      {docente && !g.fechado && (
                        <li>
                          <button type="button" className="p-sala-item p-sala-adicionar" onClick={() => setNova({ secaoId: g.id })}>
                            <span className="p-sala-item-icone"><i className="fa fa-plus" /></span>
                            <span className="p-sala-item-titulo">{tx('Carregar material neste capítulo')}</span>
                          </button>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      </aside>
      {nova && <NovaAtividade c={c} secaoId={nova.secaoId} fechar={() => setNova(null)} avisar={props.avisar}
        criada={(destino) => { setNova(null); props.recarregar(); if (destino) ir(destino) }} />}
    </div>
  )
}

// marca à direita de cada item no índice: feito, fechado ou por fazer
function Marca({ a, feita }) {
  if (a.bloqueio) return <i className="fa fa-lock text-muted p-sala-marca" title={tx('Fechada')} />
  if (feita) return <i className="fa fa-check-circle text-success p-sala-marca" title={tx('Concluído')} />
  if (a.especie === 'trabalho' && a.estado !== 'fechado') return <span className="badge bg-warning text-dark p-sala-marca" title={tx('Por entregar')}>{faltam(a.prazo)}</span>
  return <i className="far fa-circle text-gray-400 p-sala-marca" title={tx('Por fazer')} />
}

// uma linha de texto sobre a atividade (tipo, prazo, duração…)
function meta(a) {
  const t = tipoVisual(a)
  if (a.especie === 'trabalho') return tx('Trabalho · entrega até {0}', { 0: dataHora(a.prazo) })
  if (a.especie === 'questionario') return tx('Questionário · {0} pergunta(s){1}', { 0: a.numeroPerguntas, 1: a.fecha ? ` · ${tx('fecha')} ${dataHora(a.fecha)}` : '' })
  if (a.tipo === 'videoconferencia') return tx('Videoconferência · {0} · {1} min', { 0: dataHora(a.inicio), 1: a.duracao })
  if (a.tipo === 'pasta') return tx('Pasta · {0} ficheiro(s)', { 0: a.ficheiros.length })
  return t.nome
}

function estado(a, feita) {
  if (a.bloqueio) return <span className="badge bg-light text-dark border"><i className="fa fa-lock me-1" />{tx('Fechada')}</span>
  if (a.especie === 'trabalho' && a.entrega) return a.entrega.nota !== null ? <span className="badge bg-success">{tx('Nota')} {nota(a.entrega.nota)}</span> : <span className="badge bg-success"><i className="fa fa-check me-1" />{tx('Entregue')}</span>
  if (a.tipo === 'videoconferencia') {
    const e = estadoSessao(a)
    if (e === 'a_decorrer' || e === 'abre') return <span className="badge bg-danger">{tx('A decorrer')}</span>
  }
  if (feita) return <span className="badge bg-success"><i className="fa fa-check me-1" />{tx('Concluído')}</span>
  if (a.especie === 'trabalho') return a.estado === 'fechado' ? <span className="badge bg-danger">{tx('Não entregue')}</span> : <span className="badge bg-warning text-dark">{tx('Por entregar')}</span>
  return null
}

// lista grande das atividades (entrada de um capítulo)
function ListaItens({ itens, feita, abrirItem }) {
  if (!itens.length) return <Vazio>{tx('Sem actividades neste capítulo.')}</Vazio>
  return (
    <div className="list-group list-group-flush p-sala-lista">
      {itens.map((a, i) => {
        const t = tipoVisual(a)
        return (
          <button key={a.chave} type="button" className={`list-group-item list-group-item-action d-flex align-items-center gap-3 py-3 ${a.bloqueio ? 'p-atividade-fechada' : ''}`} onClick={() => abrirItem(a)}>
            <span className="p-sala-ordem">{i + 1}</span>
            <span className={`p-atividade-icone ${a.bloqueio ? 'bg-gray-400' : t.cor}`}><i className={`fa ${a.bloqueio ? 'fa-lock' : t.icone}`} /></span>
            <span className="flex-grow-1 min-w-0 text-start">
              <span className="d-block fw-bold text-body">{a.titulo}</span>
              <span className="d-block small text-muted">{meta(a)}</span>
              {a.bloqueio ? <Bloqueio motivos={a.bloqueio} compacto /> : a.descricao && <span className="d-block small p-recorte">{a.descricao}</span>}
            </span>
            <span className="flex-shrink-0">{estado(a, feita(a))}</span>
            <i className="fa fa-chevron-right text-muted flex-shrink-0" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}

// entrada da sala: boas-vindas, continuar, e os capítulos em cartões
function Entrada({ c, grupos, feita, feitas, total, proxima, abrirItem, abrirGrupo, conta }) {
  const pct = total ? Math.round((feitas / total) * 100) : 0
  const prazos = c.trabalhos.filter((t) => !t.entrega && t.estado !== 'fechado' && t.prazo).sort((a, b) => a.prazo.localeCompare(b.prazo)).slice(0, 3)
  return (
    <>
      <div className="panel p-sala-boasvindas">
        <div className="panel-body">
          <div className="d-flex flex-wrap align-items-center gap-3">
            <div className="flex-grow-1 min-w-0">
              <div className="small text-uppercase fw-bold text-muted">{tx('Sala de aula')}</div>
              <h2 className="h4 mt-1 mb-1">{tx('Bem-vindo, {0}', { 0: primeiroNome(conta.nome) })}</h2>
              <p className="text-muted mb-0">{total ? tx('Escolha um capítulo à direita ou continue onde ficou. Concluiu {0} de {1} actividades.', { 0: feitas, 1: total }) : tx('O docente ainda não publicou actividades nesta cadeira.')}</p>
            </div>
            {total > 0 && (
              <div className="p-sala-anel" aria-label={tx('{0}% concluído', { 0: pct })}>
                <svg viewBox="0 0 80 80" width="80" height="80" aria-hidden="true">
                  <circle cx="40" cy="40" r="32" fill="none" strokeWidth="8" className="p-anel-fundo" />
                  <circle cx="40" cy="40" r="32" fill="none" strokeWidth="8" stroke="#1e7d4b" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 201} 201`} transform="rotate(-90 40 40)" />
                </svg>
                <strong>{pct}%</strong>
              </div>
            )}
          </div>
          {proxima && (
            <button type="button" className="p-sala-continuar mt-3" onClick={() => abrirItem(proxima)}>
              <span className={`p-atividade-icone ${tipoVisual(proxima).cor}`}><i className={`fa ${tipoVisual(proxima).icone}`} /></span>
              <span className="flex-grow-1 min-w-0 text-start">
                <span className="d-block small text-muted">{feitas ? tx('Continuar') : tx('Começar')}</span>
                <span className="d-block fw-bold text-truncate">{proxima.titulo}</span>
              </span>
              <span className="btn btn-theme btn-sm">{feitas ? tx('Continuar') : tx('Começar')} <i className="fa fa-arrow-right ms-1" /></span>
            </button>
          )}
        </div>
      </div>

      {prazos.length > 0 && (
        <div className="alert alert-warning d-flex flex-column gap-1">
          <strong><i className="fa fa-hourglass-half me-1" />{tx('Trabalhos por entregar')}</strong>
          {prazos.map((t) => (
            <button key={t.id} type="button" className="btn btn-link p-0 text-start text-body" onClick={() => abrirItem({ chave: `trabalho-${t.id}` })}>
              {t.titulo} — {tx('até {0} ({1})', { 0: dataHora(t.prazo), 1: faltam(t.prazo) })}
            </button>
          ))}
        </div>
      )}

      <h3 className="h5 mb-3">{tx('Capítulos')}</h3>
      {grupos.length === 0 && <Vazio>{tx('O docente ainda não organizou a matéria em capítulos.')}</Vazio>}
      <div className="row g-3 mb-4">
        {grupos.map((g, i) => {
          const n = g.itens.filter(feita).length
          return (
            <div key={chaveGrupo(g)} className="col-md-6">
              <button type="button" className="p-sala-cartao" onClick={() => abrirGrupo(g)}>
                <span className="p-sala-cartao-num">{g.id === null ? <i className="fa fa-home" /> : (grupos[0].id === null ? i : i + 1)}</span>
                <span className="flex-grow-1 min-w-0 text-start">
                  <span className="d-block fw-bold text-body">{g.titulo}</span>
                  {g.resumo && <span className="d-block small text-muted p-recorte">{g.resumo}</span>}
                  <span className="d-flex align-items-center gap-2 small mt-2">
                    <span className="progress flex-grow-1" style={{ height: 6 }}><span className="progress-bar bg-success" style={{ width: `${g.itens.length ? (n / g.itens.length) * 100 : 0}%` }} /></span>
                    <span className="text-muted text-nowrap">{g.fechado ? <><i className="fa fa-lock me-1" />{tx('Fechado')}</> : tx('{0}/{1}', { 0: n, 1: g.itens.length })}</span>
                  </span>
                </span>
              </button>
            </div>
          )
        })}
      </div>
    </>
  )
}

// a sala do docente sem aula aberta: cada capítulo com o que tem e «Carregar material» (também no índice à direita)
function EntradaDocente({ grupos, abrirCapitulo, carregar }) {
  return (
    <div className="panel panel-inverse">
      <div className="panel-heading"><h2 className="panel-title"><i className="fa fa-chalkboard-teacher me-2" />{tx('Sala de aula — carregar a matéria')}</h2></div>
      <div className="panel-body">
        <p className="text-muted">{tx('Escolha o capítulo e carregue a matéria (PDF, vídeo, página, pasta…). Para ver um item, abra-o no índice à direita.')}</p>
        {grupos.length === 0 && <p className="mb-0">{tx('Ainda não há capítulos: crie-os na página da cadeira (a partir do programa).')}</p>}
        <div className="list-group">
          {grupos.map((g) => (
            <div key={chaveGrupo(g)} className="list-group-item d-flex flex-wrap align-items-center gap-2">
              <button type="button" className="btn btn-link p-0 text-start fw-bold flex-grow-1 text-reset" onClick={() => abrirCapitulo(g)}>{g.titulo}</button>
              <span className="small text-muted">{tx('{0} actividade(s)', { 0: g.itens.length })}</span>
              <button type="button" className="btn btn-sm btn-white" onClick={() => carregar(g)}><i className="fa fa-upload me-1 text-theme" />{tx('Carregar material')}</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// um capítulo aberto ao meio: o resumo e os itens, por ordem
function Capitulo({ g, feita, abrirItem }) {
  const n = g.itens.filter(feita).length
  const proxima = g.itens.find((a) => !a.bloqueio && !feita(a)) || g.itens.find((a) => !a.bloqueio)
  return (
    <div className="panel panel-inverse">
      <div className="panel-heading">
        <h2 className="panel-title"><i className="fa fa-folder-open me-2" />{g.titulo}</h2>
        <div className="panel-heading-btn text-white small">{tx('{0} de {1} concluídas', { 0: n, 1: g.itens.length })}</div>
      </div>
      {(g.resumo || g.fechado || proxima) && (
        <div className="panel-body d-flex flex-wrap align-items-center gap-3 border-bottom">
          <div className="flex-grow-1 text-muted">{g.resumo}{g.fechado && <div><i className="fa fa-lock me-1" />{tx('Este capítulo abre a {0}.', { 0: dataHora(g.disponivelDe) })}</div>}</div>
          {proxima && <button type="button" className="btn btn-theme" onClick={() => abrirItem(proxima)}>{n ? tx('Continuar') : tx('Começar o capítulo')} <i className="fa fa-arrow-right ms-1" /></button>}
        </div>
      )}
      <ListaItens itens={g.itens} feita={feita} abrirItem={abrirItem} />
    </div>
  )
}

// pré-visualização: trabalhos, questionários e inquéritos respondem-se só como estudante
function Previa({ a, abrirComoDocente }) {
  const t = tipoVisual(a)
  return (
    <div className="panel panel-inverse">
      <div className="panel-heading"><h2 className="panel-title"><i className={`fa ${t.icone} me-2`} />{a.titulo}</h2></div>
      <div className="panel-body">
        <p className="text-muted mb-2">{meta(a)}</p>
        {a.descricao && <p>{a.descricao}</p>}
        <div className="alert alert-light border d-flex flex-wrap align-items-center gap-2 mb-0">
          <span className="flex-grow-1">{tx('Aqui o estudante entrega ou responde. Na pré-visualização não se entrega nem se responde.')}</span>
          <button type="button" className="btn btn-sm btn-theme" onClick={() => abrirComoDocente(a)}><i className="fa fa-pen me-1" />{tx('Abrir como docente')}</button>
        </div>
      </div>
    </div>
  )
}

// a aula aberta: o conteúdo do item e a navegação para o anterior e o seguinte
function Aula(props) {
  const { a, grupo, ordem, abrirItem, abrirGrupo, irPara } = props
  const [mensagem, setMensagem] = useState(false)
  const i = ordem.indexOf(a)
  const anterior = ordem[i - 1]
  const seguinte = ordem[i + 1]
  return (
    <>
      <div className="p-sala-aula-topo">
        <nav className="p-sala-migalhas" aria-label={tx('Localização na sala')}>
          <button type="button" onClick={() => irPara({})}>{tx('Sala de aula')}</button>
          <i className="fa fa-chevron-right" aria-hidden="true" />
          {grupo && <button type="button" onClick={() => abrirGrupo(grupo)}>{grupo.titulo}</button>}
          <i className="fa fa-chevron-right" aria-hidden="true" />
          <span aria-current="page">{a.titulo}</span>
        </nav>
        <div className="p-sala-aula-acoes">
          {props.carregarNoCapitulo && <button type="button" className="btn btn-sm btn-theme" onClick={props.carregarNoCapitulo}><i className="fa fa-upload me-1" />{tx('Carregar material neste capítulo')}</button>}
          {!props.eDocente && (props.feita(a)
            ? <span className="badge bg-success"><i className="fa fa-check me-1" />{tx('Visto')}</span>
            : <span className="badge bg-light text-dark border"><i className="far fa-circle me-1" />{tx('Por ver')}</span>)}
          {!props.eDocente && !props.previsualizar && props.c.docentes.length > 0 && <button type="button" className="btn btn-sm btn-theme" onClick={() => setMensagem(true)} title={tx('Enviar uma mensagem ao professor sobre este conteúdo')}><i className="fa fa-comment-dots me-1" />{tx('Mensagem ao professor')}</button>}
        </div>
      </div>
      {mensagem && <MensagemProfessor c={props.c} a={a} grupo={grupo} avisar={props.avisar} aoFechar={() => setMensagem(false)} />}

      {a.especie === 'material' && <VerMaterial {...props} so={a.id} />}
      {props.previsualizar && a.especie !== 'material' ? <Previa a={a} abrirComoDocente={props.abrirComoDocente} /> : (
        <>
          {a.especie === 'trabalho' && <Trabalhos {...props} so={a.id} />}
          {a.especie === 'questionario' && <Questionarios {...props} so={a.id} semVoltar voltar={() => (grupo ? abrirGrupo(grupo) : irPara({}))} />}
          {a.especie === 'inquerito' && <Inquerito {...props} so={a.id} />}
          {a.especie === 'workshop' && <Workshop {...props} so={a.id} />}
        </>
      )}

      <div className="p-sala-navegar">
        {anterior ? (
          <button type="button" className="btn btn-white" onClick={() => abrirItem(anterior)}>
            <i className="fa fa-arrow-left me-2" /><span className="text-start"><small className="d-block text-muted">{tx('Anterior')}</small><span className="d-block text-truncate">{anterior.titulo}</span></span>
          </button>
        ) : <span />}
        {seguinte && (
          <button type="button" className="btn btn-theme" onClick={() => abrirItem(seguinte)}>
            <span className="text-end"><small className="d-block opacity-75">{tx('Seguinte')}</small><span className="d-block text-truncate">{seguinte.titulo}</span></span><i className="fa fa-arrow-right ms-2" />
          </button>
        )}
      </div>
    </>
  )
}

/*
  Mensagem ao professor sobre o conteúdo aberto: vai para as Mensagens do docente escolhido (o regente, por omissão),
  com a referência da aula (cadeira, capítulo e título) no início; o docente recebe a notificação.
*/
function MensagemProfessor({ c, a, grupo, avisar, aoFechar }) {
  const docentes = [...c.docentes].sort((x, y) => (x.papel === 'regente' ? -1 : 0) - (y.papel === 'regente' ? -1 : 0))
  const [para, setPara] = useState(docentes[0]?.id)
  const [texto, setTexto] = useState('')
  const [aEnviar, setAEnviar] = useState(false)
  const [enviada, setEnviada] = useState(null)
  const referencia = `${tx('Sobre')} «${a.titulo}» (${c.codigo} ${c.nome}${grupo?.id ? ` · ${grupo.titulo}` : ''}):`
  async function enviar(e) {
    e.preventDefault()
    setAEnviar(true)
    try {
      await api(`/mensagens/${para}`, { metodo: 'POST', corpo: { texto: `${referencia}\n\n${texto.trim()}` } })
      setEnviada(para)
    } catch (falha) {
      avisar({ tipo: 'erro', texto: falha.message })
    } finally { setAEnviar(false) }
  }
  return (
    <JanelaFormulario titulo={tx('Mensagem ao professor')} aoFechar={aoFechar}>
      {enviada ? (
        <div className="text-center py-2">
          <i className="fa fa-check-circle fa-3x text-success mb-2" />
          <p className="fw-bold mb-1">{tx('Mensagem enviada.')}</p>
          <p className="small text-muted">{tx('A resposta do professor aparece nas suas Mensagens.')}</p>
          <div className="d-flex justify-content-center gap-2">
            <Link to={`/mensagens/${enviada}`} className="btn btn-white"><i className="fa fa-envelope me-1" />{tx('Ver a conversa')}</Link>
            <button type="button" className="btn btn-theme" onClick={aoFechar}>{tx('Voltar à aula')}</button>
          </div>
        </div>
      ) : (
        <form className="p-formulario" onSubmit={enviar}>
          {docentes.length > 1 && (
            <div className="mb-2">
              <label htmlFor="msg-para" className="form-label">{tx('Para')}</label>
              <select id="msg-para" className="form-select" value={para} onChange={(e) => setPara(Number(e.target.value))}>
                {docentes.map((d) => <option key={d.id} value={d.id}>{d.nome} — {d.papel === 'regente' ? tx('Regente') : tx('Assistente')}</option>)}
              </select>
            </div>
          )}
          {docentes.length === 1 && <p className="small mb-2"><i className="fa fa-chalkboard-teacher me-1" />{tx('Para')}: <strong>{docentes[0].nome}</strong></p>}
          <div className="p-msg-referencia small mb-2"><i className="fa fa-quote-left me-1" />{referencia}</div>
          <label htmlFor="msg-texto" className="form-label">{tx('A sua pergunta ou comentário')}</label>
          <textarea id="msg-texto" className="form-control" rows={5} maxLength={5000} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus required placeholder={tx('Ex.: Na página 12 não percebi…')} />
          <div className="d-flex justify-content-end gap-2 mt-3">
            <button type="button" className="btn btn-white" onClick={aoFechar}>{tx('Cancelar')}</button>
            <button type="submit" className="btn btn-theme" disabled={aEnviar || !texto.trim() || !para}><i className={`fa ${aEnviar ? 'fa-spinner fa-spin' : 'fa-paper-plane'} me-1`} />{tx('Enviar')}</button>
          </div>
        </form>
      )}
    </JanelaFormulario>
  )
}

export default SalaAula
