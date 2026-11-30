import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { abrirFicheiro, api, urlFoto } from '../api'
import { etiquetaProcesso, referenciaElogiosa } from '../documentos'
import Foto from '../componentes/Foto'
import { reduzirFoto } from '../fotos'
import { useDados } from '../useDados'
import { useArvore } from '../arvore'
import { useSessao } from '../sessao'
import DocumentosPessoais from '../componentes/DocumentosPessoais'
import Familiares from '../componentes/Familiares'
import CartaoMulticaixa from '../componentes/CartaoMulticaixa'
import { BANCOS, bancoDe } from '../bancos'
import Disciplina from '../componentes/Disciplina'
import RegistoBiografico from '../componentes/RegistoBiografico'
import PesquisaGeral from '../componentes/PesquisaGeral'
import Tabela from '../componentes/Tabela'
import Estante from '../componentes/Estante'
import NovaLicenca from '../componentes/NovaLicenca'
import Anexo from '../componentes/Anexo'
import FichaAcessoPortal from '../componentes/FichaAcessoPortal'
import { juntarAoProcesso } from '../anexos'
import JuntarDocumentos from '../componentes/JuntarDocumentos'
import Carregar from '../componentes/Carregar'
import { Campo, Carregando, Condicoes, Erro, Escolha, Estado, InputData, Modal, NaoEncontrado } from '../componentes/Ui'
import { anos, dataPt } from '../formatar'
import { descarregarMeusDados } from '../../utils/meusDados'
import NadaConsta from '../componentes/NadaConsta'

// campo da ficha como no SIGP: rótulo pequeno em maiúsculas e o valor numa caixa
const Dado = ({ r, v, cheio }) => (
  <div className={`pes-campo ${cheio ? 'pes-campo-cheio' : ''}`}>
    <div className="pes-campo-r">{r}</div>
    <div className={`pes-campo-v ${v || v === 0 ? '' : 'pes-campo-vazio'}`}>{v || v === 0 ? v : '—'}</div>
  </div>
)
const Grelha = ({ children }) => <div className="pes-grelha">{children}</div>
const Bloco = ({ titulo, icone, acoes, children, corpo = true }) => (
  <div className="pes-bloco">
    <div className="pes-bloco-t"><span><i className={`fa ${icone} me-2`} />{titulo}</span>{acoes}</div>
    {corpo ? <div className="pes-bloco-c">{children}</div> : children}
  </div>
)
const KZ = (v) => (v || v === 0 ? `${Number(v).toLocaleString('pt-PT', { minimumFractionDigits: 2 })} Kz` : '—')
const iniciais = (n) => { const p = n.trim().split(/\s+/); return `${p[0]?.[0] ?? ''}${p.length > 1 ? p.at(-1)[0] : ''}`.toUpperCase() }
const ABAS = [['identificacao', 'Identificação', 'fa-id-card'], ['militar', 'Militar', 'fa-shield-alt'], ['pessoal', 'Pessoal', 'fa-user'], ['bancario', 'Bancário', 'fa-university'], ['familiares', 'Familiares', 'fa-users'], ['disciplina', 'Disciplina e assiduidade', 'fa-gavel'], ['biografico', 'Registo biográfico', 'fa-address-book'], ['formacao', 'Formação', 'fa-graduation-cap'], ['historico', 'Histórico', 'fa-history'], ['carreira', 'Carreira', 'fa-chevron-up'], ['licencas', 'Licenças', 'fa-plane-departure'], ['processo', 'Processo individual', 'fa-folder-open'], ['propostas', 'Propostas', 'fa-file-signature'], ['emitidos', 'Documentos emitidos', 'fa-file-alt']]

export default function Perfil() {
  const { id } = useParams()
  const { ref, pode, avisar, utilizador } = useSessao()
  const navegar = useNavigate()
  const { dados: p, erro, naoExiste, recarregar: carregar } = useDados(`/pessoas/${id}`)
  const arvore = useArvore()
  const [foto, setFoto] = useState({ chave: null, url: null })
  const [params] = useSearchParams()
  const [aba, setAba] = useState(params.get('aba') ?? 'identificacao')
  const [modal, setModal] = useState(null)
  const [aGravarFam, setAGravarFam] = useState(false)
  const ficheiro = useRef(null)
  const chaveFoto = p?.fotoId ? `${p.id}/${p.fotoId}` : null
  useEffect(() => {
    if (!chaveFoto) return undefined
    let url = null
    let vivo = true
    urlFoto(chaveFoto.split('/')[0]).then((u) => { url = u; if (vivo) setFoto({ chave: chaveFoto, url: u }) })
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [chaveFoto])
  const urlDaFoto = foto.chave === chaveFoto ? foto.url : null

  async function enviarFoto(e) {
    const f = e.target?.files?.[0] ?? e.dataTransfer?.files?.[0]
    if (!f) return
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { avisar('A fotografia tem de ser JPG, PNG ou WEBP.', 'erro'); return }
    if (f.size > 30 * 1048576) { avisar('Fotografia demasiado grande (máximo 30 MB antes de reduzir).', 'erro'); return }
    const fd = new FormData()
    try {
      fd.append('foto', await reduzirFoto(f))
      await api(`/pessoas/${id}/foto`, { metodo: 'PUT', formulario: fd })
      avisar('Fotografia actualizada.')
      carregar()
    } catch (x) {
      avisar(x.message, 'erro')
    }
    if (e.target?.value) e.target.value = ''
  }

  if (naoExiste) return <NaoEncontrado titulo="Ficha não encontrada" texto={`Não há nenhuma ficha com o número ${id}. Pode ter sido apagada, ou o endereço está errado.`} />
  if (erro) return <Erro texto={erro} aoRepetir={carregar} />
  if (!p) return <Carregando />
  const militar = p.tipo === 'militar'
  const editar = pode('editar')
  const fechar = () => setModal(null)
  const depois = (msg) => { fechar(); avisar(msg); carregar() }
  const graduacaoAtiva = p.graduacoes.find((g) => g.ativa)

  return (
    <>
      <PesquisaGeral grande />
      <div className="pes-ficha-hdr">
        <div className="pes-ficha-avatar">{urlDaFoto ? <img src={urlDaFoto} alt="" /> : iniciais(p.nome)}</div>
        <div className="pes-ficha-info">
          <div className="pes-ficha-nip">{militar ? `NIP ${p.nip || '—'}` : `N.º de agente ${p.numeroAgente || '—'}`}</div>
          <div className="pes-ficha-nome">{p.nome}</div>
          <div className="pes-ficha-badges">
            {militar ? <>
              <span>{p.postoNome}</span><span>{p.fps}</span><span>{p.ramoNome}{p.ramoPorConfirmar ? ' (por confirmar)' : ''}</span>
              <span className={p.situacao === 'activo' ? 'pes-sit-activo' : 'pes-sit-outro'} title={p.situacaoCaminho}>{p.situacao === 'activo' && p.efectividadeNome ? p.efectividadeNome : p.situacaoNome}</span>
              {p.estadoNome && <span>{p.estadoNome}</span>}
            </> : <><span>{p.carreiraNome || 'Pessoal civil'}</span>{p.categoriaCivil && <span>{p.categoriaCivil}</span>}</>}
            <span>{p.vinculoNome}</span>
            {graduacaoAtiva && <span>Graduado em {graduacaoAtiva.postoNome}</span>}
            {p.elegivelPromocao && <span className="pes-sit-activo"><i className="fa fa-medal me-1" />Em condições de {militar ? `promoção a ${p.proximoPostoNome}` : `progressão a ${p.proximaCategoria}`}</span>}
            {!p.ativo && <span className="pes-sit-outro">Já não está na Escola</span>}
            {p.processoPendente && <span className="pes-sit-outro">Processo pendente</span>}
          </div>
        </div>
        <div className="pes-ficha-acoes">
          <button type="button" className="pes-btn-hdr" onClick={() => navegar(-1)}><i className="fa fa-arrow-left" />Voltar</button>
          {editar && <Link to={`/pessoas/${p.id}/editar`} className="pes-btn-hdr pes-btn-ouro"><i className="fa fa-user-edit" />Editar</Link>}
          {editar && <button type="button" className="pes-btn-hdr" onClick={() => setModal({ documentos: true })}><i className="fa fa-file-signature" />Documentos</button>}
          {editar && p.ativo && p.email && (p.docente || p.discente) && <button type="button" className="pes-btn-hdr" onClick={() => setModal({ ficha: true })} title="Palavra-passe inicial do Portal Académico, para imprimir e entregar"><i className="fa fa-key" />Ficha de acesso</button>}
        </div>
      </div>

      {/* «nada consta» da Biblioteca: só aparece se tiver livros por devolver */}
      <NadaConsta pessoaId={p.id} compacto />
      <div className="pes-ficha-tabs" role="tablist">
        {ABAS.map(([k, t, ic]) => (k === 'militar' && !militar ? [k, 'Profissional', 'fa-briefcase'] : [k, t, ic])).map(([k, t, ic]) => <button key={k} type="button" role="tab" aria-selected={aba === k} className={`pes-ftab ${aba === k ? 'active' : ''}`} onClick={() => setAba(k)}><i className={`fa ${ic}`} />{t}{k === 'familiares' && (p.agregado?.length ?? 0) > 0 && <span className="pes-ftab-n">{p.agregado.length}</span>}</button>)}
      </div>

      {aba === 'identificacao' && (
        <div className="pes-ident">
          <div className="text-center">
            <div className="pes-ident-foto" onDragOver={(e) => { if (editar) e.preventDefault() }} onDrop={(e) => { if (editar) { e.preventDefault(); enviarFoto(e) } }} onClick={() => editar && ficheiro.current.click()} title={editar ? 'Clique (ou arraste uma fotografia) para alterar' : ''}>
              {urlDaFoto ? <img src={urlDaFoto} alt={`Fotografia de ${p.nome}`} /> : <span className="pes-ident-iniciais">{iniciais(p.nome)}</span>}
              {editar && <div className="pes-ident-mudar"><i className="fa fa-camera" />Alterar foto</div>}
            </div>
            <input ref={ficheiro} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={enviarFoto} />
            <div className="pes-ident-nip">{militar ? `NIP ${p.nip || '—'}` : `N.º ${p.numeroAgente || '—'}`}</div>
          </div>
          <div>
            <div className="pes-ident-cab">
              <div className="pes-ident-nome">{p.nome}</div>
              <div className="d-flex flex-wrap gap-1">
                {militar && <span className="pes-etq">{p.postoNome}</span>}
                {militar && <span className="pes-etq pes-etq-verde">{p.fpsNome}</span>}
                <span className="pes-etq">{p.vinculoNome}</span>
              </div>
            </div>
            <Grelha>
              <Dado r="Nº de agente" v={p.numeroAgente} /><Dado r="Bilhete de identidade" v={p.bi} />
              <Dado r="Data de nascimento" v={p.dataNascimento && <>{dataPt(p.dataNascimento)} <small className="text-muted">({p.idade} anos)</small></>} />
              <Dado r="Nome do pai" v={p.pai} /><Dado r="Nome da mãe" v={p.mae} />
              {militar && <Dado r="Incorporação" v={dataPt(p.dataIngresso)} />}
              <Dado r="Especialidade" v={militar ? p.especialidade : p.areaFormacao} />
              <Dado r="Unidade" cheio v={p.unidade && <Link to={`/pessoas?unidadeId=${p.unidadeId}`}>{arvore.caminhoCompleto(p.unidadeId) || p.unidade.nome}</Link>} />
              {p.unidadeOrigem && <Dado r="Unidade de origem (fora da ESG)" cheio v={p.unidadeOrigem} />}
              {p.origem === 'policia' && <Dado r="Origem" cheio v={<span className="badge pes-origem-policia"><i className="fa fa-shield-alt me-1" />Polícia Nacional{p.postoExterno ? ` — ${p.postoExterno}` : ''}</span>} />}
              {p.origem === 'estrangeiro' && <Dado r="Origem" cheio v={<span className="badge pes-origem-estrangeiro"><i className="fa fa-globe-africa me-1" />Estrangeiro — {p.paisNascimento || p.nacionalidade}{p.postoExterno ? ` · ${p.postoExterno}` : ''}</span>} />}
              <Dado r="Cargo" cheio v={p.cargo?.nome ? <>{p.cargo.nome}{p.dataCargo && <small className="text-muted ms-2">desde {dataPt(p.dataCargo)}</small>}</> : p.funcaoActual} />
              <Dado r="Na Escola desde" v={dataPt(p.dataEntradaEscola || p.dataCargo || p.dataAdmissao)} />
              {!p.ativo && <Dado r="Saiu da Escola" cheio v={[dataPt(p.dataSaidaEscola), p.motivoSaida, p.destinoSaida && `destino: ${p.destinoSaida}`].filter((x) => x && x !== '—').join(' · ')} />}
              {p.observacoes && <Dado r="Observações" cheio v={p.observacoes} />}
            </Grelha>
            {utilizador.pessoaId === p.id && <div className="mt-3"><OsMeusDados /></div>}
            {p.militarAlocado && <Bloco titulo="Empregada(o) domiciliar de" icone="fa-house-user"><Link to={`/pessoas/${p.militarAlocado.id}`}>{p.militarAlocado.postoNome} {p.militarAlocado.nome}</Link><p className="small text-muted mb-0 mt-1">Não conta como trabalhador civil da Escola.</p></Bloco>}
            {p.vinculo === 'agregado' && p.ativo && (
              <Bloco titulo="Agregado — à espera da nomeação" icone="fa-user-clock">
                <p className="small mb-2">{p.cargo?.nome ? <>Está no cargo <b>{p.cargo.nome}</b>, <b>aguardando a nomeação</b> (não ocupa o lugar do quadro). </> : null}Aparece em todas as listas, no fim dos militares, sob o título <b>«Agregados»</b> (pela hierarquia só entre eles), e pode ter declarações e os outros documentos. Não conta como efectivo (mapas estatísticos, cargos ocupados) até chegar a nomeação.</p>
                {editar && <button type="button" className="btn btn-sm btn-theme" onClick={() => setModal({ nomeacao: true })}><i className="fa fa-file-signature me-1" />Chegou a nomeação: passar a efectivo</button>}
              </Bloco>
            )}
            {p.sincronizacao && (
              <Bloco titulo="Conta no Portal Académico" icone="fa-exchange-alt">
                <Estado estado={p.sincronizacao.estado} texto={{ pendente: 'Por enviar', enviado: 'Enviada', erro: 'Erro no envio' }[p.sincronizacao.estado]} />
                {p.sincronizacao.erro && <div className="small text-danger mt-1">{p.sincronizacao.erro}</div>}
              </Bloco>
            )}
          </div>
        </div>
      )}

      {aba === 'militar' && (
        <div className="row">
          <div className="col-xl-8">
            {militar ? <>
              <Bloco titulo="Situação actual" icone="fa-star">
                <Grelha>
                  <Dado r="Posto" v={<><span className="pes-etq">{p.postoNome}</span>{graduacaoAtiva && <span className="pes-etq pes-etq-roxo ms-1" title="Graduação (arts. 64.º a 67.º): não conta para a antiguidade">graduado: {graduacaoAtiva.postoNome}</span>}{p.processoPendente && <span className="pes-etq pes-etq-vermelho ms-1">processo em curso</span>}</>} />
                  <Dado r="Situação (Lei n.º 13/18)" cheio v={p.situacaoCaminho ? `${p.situacaoCaminho} (${p.situacaoArtigo})` : p.situacaoNome} />
                  <Dado r="Estado" v={p.estadoNome || 'Ao serviço'} />
                  <Dado r="Cargo" cheio v={p.cargo?.nome} /><Dado r="Unidade" cheio v={p.unidadeId ? arvore.caminhoCompleto(p.unidadeId) || p.unidade?.nome : null} />
                </Grelha>
              </Bloco>
              <Bloco titulo="Classificação militar" icone="fa-shield-alt">
                <Grelha>
                  <Dado r="Ramo" v={p.ramoPorConfirmar ? `${p.ramoNome ?? ''} — por confirmar (a lista não dizia o ramo)` : p.ramoNome} /><Dado r="Categoria" v={p.categoriaNome} />
                  <Dado r="FPS" v={`${p.fpsNome} (${ref.formasServico[p.fps]?.carreira})`} /><Dado r="Quadro especial" v={p.quadroNome} />
                  <Dado r="Especialidade" v={p.especialidade} /><Dado r="Anos no posto" v={p.tempoNoPosto !== null && p.tempoNoPosto !== undefined ? anos(p.tempoNoPosto) : 'Falta a data de antiguidade no posto'} />
                  <Dado r="Ingresso nas FAA" v={dataPt(p.dataIngresso)} /><Dado r="Ingresso no QP" v={dataPt(p.dataIngressoQP)} />
                  <Dado r="Antiguidade no posto" v={dataPt(p.dataAntiguidadePosto)} /><Dado r="Tempo de serviço" v={anos(p.tempoServico)} />
                  <Dado r="Local de incorporação" v={p.localIncorporacao} /><Dado r="Condição de incorporação" v={p.voluntario === true ? 'Voluntário' : p.voluntario === false ? 'Não voluntário' : ''} />
                  <Dado r="Avaliação" v={p.avaliacaoFavoravel ? 'Favorável' : 'Desfavorável'} /><Dado r="Aptidão física e psíquica" v={p.aptidaoFisica ? 'Apto' : 'Não apto'} />
                  <Dado r="Processo disciplinar/criminal" v={p.processoPendente ? 'Pendente' : 'Nenhum'} />
                </Grelha>
              </Bloco>
            </> : (
              <Bloco titulo="Situação profissional" icone="fa-briefcase">
                <Grelha>
                  <Dado r="Categoria" v={p.carreiraNome && `${p.nivelCategoria ? `${p.nivelCategoria}. ` : ''}${p.carreiraNome}`} /><Dado r="Classe" v={p.categoriaCivil} /><Dado r="Vínculo" v={p.vinculoCivilNome} />
                  <Dado r="Admissão" v={dataPt(p.dataAdmissao)} /><Dado r="Na classe desde" v={dataPt(p.dataCategoria)} /><Dado r="Tempo de serviço" v={anos(p.tempoServico)} />
                  <Dado r="Avaliação de desempenho" v={p.avaliacaoFavoravel ? 'Favorável' : 'Desfavorável'} />
                  <Dado r="Cargo" cheio v={p.cargo?.nome} /><Dado r="Unidade" cheio v={p.unidadeId ? arvore.caminhoCompleto(p.unidadeId) || p.unidade?.nome : null} />
                </Grelha>
              </Bloco>
            )}
            {p.docente && <Bloco titulo="Docente" icone="fa-chalkboard-teacher"><Grelha><Dado r="Tipo de docente" v={p.tipoDocenteNome} /><Dado r="Categoria do docente" v={p.categoriaDocente} /><Dado r="Função ou cargo actual" cheio v={p.funcaoActual} /></Grelha></Bloco>}
            {p.anosAcademicos?.length > 0 && (
              <Bloco titulo="Anos lectivos na Escola" icone="fa-calendar-alt">
                <ul className="list-unstyled mb-0 small">
                  {p.anosAcademicos.map((a) => <li key={a.id}><b>{a.anoLetivo}</b> — {a.papel === 'docente' ? `docente${a.tipoDocente ? ` ${a.tipoDocente}` : ''}` : 'estudante'}{a.curso ? `: ${a.curso}` : ''}{a.concluido && <span className="badge bg-success ms-1">Terminou</span>}</li>)}
                </ul>
              </Bloco>
            )}
            {p.limiteDomiciliares > 0 && (
              <Bloco titulo="Trabalhadores domiciliares" icone="fa-house-user" acoes={<span className="pes-ftab-n">{p.domiciliares.length}/{p.limiteDomiciliares}</span>}>
                {p.domiciliares.length ? (
                  <table className="table table-sm mb-2"><thead><tr><th>Nome</th><th>Nº de agente</th><th>Telefone</th></tr></thead>
                    <tbody>{p.domiciliares.map((d) => <tr key={d.id}><td><Link to={`/pessoas/${d.id}`} className="pes-pessoa fw-semibold"><Foto pessoaId={d.id} fotoId={d.fotoId} nome={d.nome} tamanho={26} />{d.nome}</Link></td><td>{d.numeroAgente}</td><td>{d.telefone}</td></tr>)}</tbody></table>
                ) : <p className="small text-muted mb-2">Ainda não tem trabalhador(es) domiciliar(es) — tem direito a {p.limiteDomiciliares}, pelo posto actual.</p>}
                {editar && p.domiciliares.length < p.limiteDomiciliares && <Link to={`/pessoas/nova?domiciliar=${p.id}`} className="btn btn-xs btn-outline-theme"><i className="fa fa-user-plus me-1" />Registar empregada(o) domiciliar</Link>}
              </Bloco>
            )}
          </div>
          <div className="col-xl-4">
            {editar && pode('propor') && (
              <Bloco titulo="Acções" icone="fa-bolt">
                <div className="d-grid gap-2">
                  {(militar ? ['promocao', 'graduacao', 'nomeacao', 'curso', 'exoneracao'] : ['progressao', 'nomeacao', 'curso', 'exoneracao']).filter((t) => t !== 'exoneracao' || p.cargoId).map((t) => (
                    <button key={t} type="button" className="btn btn-outline-theme text-start" onClick={() => navegar(`/propostas/nova?tipo=${t}&pessoa=${p.id}`)}><i className="fa fa-file-signature me-2" />{t === 'curso' ? 'Propor para curso' : `Propor ${ref.tiposProposta[t].nome.toLowerCase()}`}</button>
                  ))}
                  <button type="button" className="btn btn-outline-secondary text-start" onClick={() => setModal({ licenca: true })}><i className="fa fa-plane-departure me-2" />Registar licença</button>
                  <button type="button" className="btn btn-outline-secondary text-start" onClick={() => setModal({ evento: true })}><i className="fa fa-plus me-2" />Lançar no histórico (louvor, punição…)</button>
                </div>
              </Bloco>
            )}
          </div>
        </div>
      )}

      {aba === 'pessoal' && (
        <>
          <Bloco titulo="Filiação" icone="fa-users"><Grelha><Dado r="Nome do pai" v={p.pai} /><Dado r="Nome da mãe" v={p.mae} /></Grelha></Bloco>
          <Bloco titulo="Dados pessoais" icone="fa-user">
            <Grelha>
              <Dado r="Nome completo" v={p.nome} /><Dado r="Nome de guerra" v={p.nomeGuerra} />
              <Dado r="Data de nascimento" v={p.dataNascimento && `${dataPt(p.dataNascimento)} (${p.idade} anos)`} /><Dado r="Género" v={p.generoNome} />
              <Dado r="Estado civil" v={ref.estadosCivis[p.estadoCivil]} /><Dado r="Naturalidade" v={[p.naturalidade, p.provincia].filter(Boolean).join(', ')} />
              <Dado r="Nacionalidade" v={p.nacionalidade} /><Dado r="Grupo sanguíneo" v={p.grupoSanguineo} />
              <Dado r="Habilitações" v={p.habilitacaoNome} /><Dado r="Área de formação" v={p.areaFormacao} />
            </Grelha>
          </Bloco>
          <Bloco titulo="Bilhete de identidade" icone="fa-id-badge">
            <Grelha><Dado r="Número" v={p.bi} /><Dado r="Emitido em" v={[p.biLocalEmissao, dataPt(p.biEmitidoEm)].filter(Boolean).join(', ')} /><Dado r="Válido até" v={dataPt(p.biValidade)} /></Grelha>
          </Bloco>
          <Bloco titulo="Contactos e residência" icone="fa-map-marker-alt">
            <Grelha>
              <Dado r="Telefone" v={p.telefone} /><Dado r="Telefone alternativo" v={p.telefoneAlternativo} /><Dado r="E-mail da Escola" v={p.email} /><Dado r="E-mail pessoal" v={p.emailPessoal} />
              <Dado r="Morada" v={p.morada} /><Dado r="Província" v={p.provinciaMorada} /><Dado r="Município" v={p.municipio} /><Dado r="Comuna" v={p.comuna} /><Dado r="Bairro" v={p.bairro} />
              <Dado r="Rua" v={p.rua} /><Dado r="Casa n.º" v={p.casa} /><Dado r="Caixa postal" v={p.caixaPostal} />
            </Grelha>
          </Bloco>
        </>
      )}

      {aba === 'bancario' && (
        <>
          <Bloco titulo="Dados bancários" icone="fa-university">
            {!p.banco && !p.iban && !p.numeroConta ? <p className="small text-muted mb-0"><i className="fa fa-info-circle me-1" />Sem dados bancários registados.</p> : (
              <div className="row g-4 align-items-center">
                <div className="col-md-5"><CartaoMulticaixa p={p} /></div>
                <div className="col-md-7">
                  <Grelha><Dado r="Banco" v={[p.banco, BANCOS[bancoDe(p.banco)]?.nome].filter((x, i, l) => x && l.indexOf(x) === i).join(' — ')} /><Dado r="IBAN" v={p.iban && <span className="font-monospace">{p.iban}</span>} /><Dado r="Número de conta" v={p.numeroConta && <span className="font-monospace">{p.numeroConta}</span>} /></Grelha>
                </div>
              </div>
            )}
          </Bloco>
          <Bloco titulo="Vencimento" icone="fa-coins">
            <Grelha>
              <Dado r="Vencimento mensal (folha)" v={p.vencimento ? KZ(p.vencimento) : ''} />
              {militar && p.vencimentoTabela && <><Dado r="Tabela salarial — vencimento base" v={KZ(p.vencimentoTabela.base)} /><Dado r="Tabela salarial — ilíquido" v={KZ(p.vencimentoTabela.iliquido)} /><Dado r="Tabela salarial — líquido" v={KZ(p.vencimentoTabela.liquido)} /></>}
              {!militar && p.remuneracao && <><Dado r="Vencimento base da categoria" v={KZ(p.remuneracao.vencimentoBase)} /><Dado r="Subsídios (alimentação + transporte)" v={KZ(p.remuneracao.subsidioAlimentacao + p.remuneracao.subsidioTransporte)} /><Dado r={`Líquido de referência (SS ${p.remuneracao.percSegSocial}% · IRT ${p.remuneracao.percIrt}%)`} v={KZ(p.remuneracao.liquido)} /></>}
              <Dado r="N.º de segurança social (INSS)" v={p.inss} />
            </Grelha>
            {militar && <p className="small text-muted mb-0 mt-3"><Link to="/tabela-salarial">Ver a tabela salarial por posto</Link></p>}
          </Bloco>
        </>
      )}

      {aba === 'familiares' && <>
        {(p.conjuge || p.conjugeLocalServico) && <Bloco titulo="Cônjuge" icone="fa-ring"><Grelha><Dado r="Cônjuge" v={p.conjuge} /><Dado r="Local de serviço do cônjuge" v={p.conjugeLocalServico} /></Grelha></Bloco>}
        <Familiares lista={p.agregado ?? []} editar={editar} aGravar={aGravarFam} aoMudar={async (agregado) => {
          setAGravarFam(true)
          try {
            await api(`/pessoas/${p.id}`, { metodo: 'PUT', corpo: { agregado: agregado.map((x) => Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== '' && v !== null && k !== 'idade'))) } })
            avisar('Familiares actualizados.')
            carregar()
          } catch (x) {
            avisar(x.message, 'erro')
          } finally {
            setAGravarFam(false)
          }
        }} />
      </>}

      {aba === 'disciplina' && <Disciplina p={p} editar={editar} aoMudar={carregar} />}
      {aba === 'biografico' && <RegistoBiografico p={p} editar={editar} aoMudar={carregar} />}

      {aba === 'emitidos' && <DocumentosEmitidos pessoaId={p.id} />}

      {modal?.documentos && <DocumentosPessoais p={p} aoFechar={fechar} aoEmitir={(n) => { fechar(); avisar(`${n} documento(s) gerado(s).`); if (aba === 'emitidos') setAba('identificacao') }} />}

      {aba === 'carreira' && (
        <div className="row">
          <div className="col-xl-7">
            {militar ? (
              <Bloco titulo={p.promocao.postoProposto ? `Promoção a ${p.promocao.postoPropostoNome}` : 'Promoção'} icone="fa-medal">
                {p.promocao.postoProposto ? <>
                  <p className="mb-2">Modalidade da lei: <strong>{ref.modalidades[p.promocao.modalidadeLegal]}</strong> · {p.promocao.elegivel ? <span className="text-success fw-bold">reúne as condições</span> : <span className="text-danger fw-bold">não reúne as condições</span>}</p>
                  <Condicoes condicoes={p.promocao.condicoes} />
                </> : <p className="text-muted mb-0">{p.promocao.condicoes?.[0]?.detalhe || 'Não há posto acima a que possa ser promovido na sua forma de prestação de serviço.'}</p>}
              </Bloco>
            ) : (
              <Bloco titulo={p.progressao.categoriaProposta ? `Progressão a ${p.progressao.categoriaProposta}` : 'Progressão'} icone="fa-medal">
                <Condicoes condicoes={p.progressao.condicoes} />
              </Bloco>
            )}
          </div>
          <div className="col-xl-5">
            {militar && p.reservaReforma && (
              <Bloco titulo="Reserva e reforma" icone="fa-hourglass-half">
                <div className="row">
                  <Dado r="Idade" v={`${p.reservaReforma.idade} anos`} /><Dado r="Tempo de serviço" v={`${p.reservaReforma.tempoServico} anos`} />
                  <Dado r={`Reserva por idade${p.reservaReforma.reserva ? ` (${p.reservaReforma.reserva.idadeLimite} anos)` : ''}`} v={p.reservaReforma.reserva ? `${dataPt(p.reservaReforma.reserva.data)} · ${p.reservaReforma.reserva.artigo}` : 'Sem limite fixado para o posto'} />
                  <Dado r={`Reforma (${p.reservaReforma.reforma?.idadeLimite} anos)`} v={p.reservaReforma.reforma && `${dataPt(p.reservaReforma.reforma.data)} · ${p.reservaReforma.reforma.artigo}`} />
                  {p.reservaReforma.reformaPorTempo && <Dado r="Reforma por 35 anos de serviço" v={dataPt(p.reservaReforma.reformaPorTempo.data)} />}
                  {p.reservaReforma.podeRequererReserva && <Dado r="Pode requerer a reserva" v={`Sim (${p.reservaReforma.podeRequererReserva.artigo})`} />}
                </div>
              </Bloco>
            )}
            {militar && (
              <Bloco titulo="Graduações (arts. 64.º a 67.º)" icone="fa-star-half-alt" corpo={false}>
                <table className="table mb-0">
                  <tbody>
                    {p.graduacoes.map((g) => (
                      <tr key={g.id}>
                        <td><strong>{g.postoNome}</strong><div className="small text-muted">{g.motivo}</div></td>
                        <td>{dataPt(g.inicio)} – {g.fim ? dataPt(g.fim) : '…'}</td>
                        <td className="text-end">{g.ativa ? <>{editar && <button type="button" className="btn btn-xs btn-outline-danger" onClick={() => setModal({ terminar: g })}>Terminar</button>}</> : <span className="badge bg-secondary">Terminada</span>}</td>
                      </tr>
                    ))}
                    {!p.graduacoes.length && <tr><td className="text-muted">Nunca foi graduado.</td></tr>}
                  </tbody>
                </table>
              </Bloco>
            )}
          </div>
        </div>
      )}

      {aba === 'historico' && (
        <Bloco titulo="Histórico da carreira" icone="fa-history" acoes={editar && <button type="button" className="btn btn-xs btn-theme" onClick={() => setModal({ evento: true })}><i className="fa fa-plus me-1" />Lançar</button>}>
          <Tabela titulo={`Histórico — ${p.nome}`} linhas={p.eventos} colunas={[
            { chave: 'data', titulo: 'Data', valor: (e) => e.data?.slice(0, 10), mostrar: (e) => dataPt(e.data) },
            { chave: 'tipo', titulo: 'Registo', valor: (e) => e.tipoNome, mostrar: (e) => <span className="badge bg-light text-dark border">{e.tipoNome}</span> },
            { chave: 'desc', titulo: 'Descrição', valor: (e) => [e.postoNovoNome && `${e.postoAnteriorNome ? `${e.postoAnteriorNome} → ` : ''}${e.postoNovoNome}`, e.cargoNome, e.descricao].filter(Boolean).join(' · ') },
            { chave: 'doc', titulo: 'Documento', valor: (e) => e.documento, mostrar: (e) => <>{e.documento}{e.tipo === 'referencia_elogiosa' && <button type="button" className="btn btn-xs btn-outline-danger ms-1" title="Documento da referência elogiosa (PDF)" onClick={(x) => { x.stopPropagation(); referenciaElogiosa(p, e).catch((er) => avisar(er.message, 'erro')) }}><i className="fa fa-file-pdf" /> PDF</button>}</> },
            { chave: 'proposta', titulo: 'Proposta', valor: (e) => (e.propostaId ? `#${e.propostaId}` : ''), mostrar: (e) => (e.propostaId ? <Link to={`/propostas/${e.propostaId}`} onClick={(x) => x.stopPropagation()}>#{e.propostaId}</Link> : '') },
            ...(editar ? [{ chave: 'apagar', titulo: '', exportar: false, valor: () => '', mostrar: (e) => ref.eventosManuais.includes(e.tipo) && <button type="button" className="btn btn-xs btn-outline-danger" title="Apagar" onClick={() => api(`/pessoas/${p.id}/eventos/${e.id}`, { metodo: 'DELETE' }).then(() => depois('Registo apagado.')).catch((x) => avisar(x.message, 'erro'))}><i className="fa fa-trash" /></button> }] : []),
          ]} />
        </Bloco>
      )}

      {aba === 'formacao' && (
        <Bloco titulo="Cursos militares e outros (art. 48.º)" icone="fa-graduation-cap" acoes={editar && <button type="button" className="btn btn-xs btn-theme" onClick={() => setModal({ curso: {} })}><i className="fa fa-plus me-1" />Adicionar curso</button>}>
          <Tabela titulo={`Cursos — ${p.nome}`} linhas={p.cursos} aoClicar={editar ? (c) => setModal({ curso: c }) : undefined} colunas={[
            { chave: 'nome', titulo: 'Curso', valor: (c) => c.nome, mostrar: (c) => <><strong>{c.nome}</strong>{c.chaveNome && <div className="small text-success"><i className="fa fa-medal me-1" />Condição de promoção: {c.chaveNome}</div>}</> },
            { chave: 'tipo', titulo: 'Tipo', valor: (c) => c.tipo },
            { chave: 'local', titulo: 'Local', valor: (c) => c.local },
            { chave: 'inicio', titulo: 'Início', valor: (c) => c.inicio?.slice(0, 10), mostrar: (c) => dataPt(c.inicio) },
            { chave: 'fim', titulo: 'Fim', valor: (c) => c.fim?.slice(0, 10), mostrar: (c) => dataPt(c.fim) },
            { chave: 'res', titulo: 'Resultado', valor: (c) => (c.aproveitamento === false ? 'Sem aproveitamento' : c.classificacao ? `${c.classificacao} valores` : 'Com aproveitamento') },
          ]} />
        </Bloco>
      )}

      {aba === 'licencas' && (
        <Bloco titulo="Licenças" icone="fa-plane-departure" acoes={editar && <button type="button" className="btn btn-xs btn-theme" onClick={() => setModal({ licenca: true })}><i className="fa fa-plus me-1" />Registar licença</button>}>
          <Tabela titulo={`Licenças — ${p.nome}`} linhas={p.licencas} colunas={[
            { chave: 'tipo', titulo: 'Tipo', valor: (l) => ref.tiposLicenca[l.tipo] ?? l.tipo },
            { chave: 'inicio', titulo: 'Início', valor: (l) => l.inicio.slice(0, 10), mostrar: (l) => dataPt(l.inicio) },
            { chave: 'fim', titulo: 'Fim', valor: (l) => l.fim.slice(0, 10), mostrar: (l) => dataPt(l.fim) },
            { chave: 'dias', titulo: 'Dias', valor: (l) => l.dias, alinhar: 'end' },
            { chave: 'despacho', titulo: 'Despacho', valor: (l) => l.despacho },
          ]} />
        </Bloco>
      )}

      {aba === 'processo' && <ProcessoIndividual p={p} editar={editar} aoMudar={carregar} />}

      {aba === 'propostas' && (
        <Bloco titulo="Propostas em que entrou" icone="fa-file-signature">
          <Tabela titulo={`Propostas — ${p.nome}`} linhas={p.itens} aoClicar={(i) => navegar(`/propostas/${i.proposta.id}`)} colunas={[
            { chave: 'n', titulo: 'N.º', valor: (i) => i.proposta.id },
            { chave: 'titulo', titulo: 'Proposta', valor: (i) => i.proposta.titulo },
            { chave: 'tipo', titulo: 'Tipo', valor: (i) => ref.tiposProposta[i.proposta.tipo]?.nome },
            { chave: 'estado', titulo: 'Estado', valor: (i) => ref.estadosProposta[i.proposta.estado], mostrar: (i) => <Estado estado={i.proposta.estado} texto={ref.estadosProposta[i.proposta.estado]} /> },
            { chave: 'doc', titulo: 'Documento', valor: (i) => i.proposta.documento },
            { chave: 'data', titulo: 'Criada', valor: (i) => i.proposta.criadoEm.slice(0, 10), mostrar: (i) => dataPt(i.proposta.criadoEm) },
          ]} />
        </Bloco>
      )}

      {modal?.ficha && <FichaAcessoPortal p={p} aoFechar={fechar} />}
      {modal?.nomeacao && <Nomeacao p={p} aoFechar={fechar} aoGuardar={() => depois(`${p.nome} passou a efectivo da Escola.`)} />}
      {modal?.licenca && <NovaLicenca pessoa={p} aoFechar={fechar} aoGuardar={() => depois('Licença registada.')} />}
      {modal?.evento && <NovoEvento p={p} aoFechar={fechar} aoGuardar={() => depois('Registado no histórico.')} />}
      {modal?.curso && <FormCurso p={p} curso={modal.curso} aoFechar={fechar} aoGuardar={(m) => depois(m)} />}
      {modal?.terminar && <TerminarGraduacao p={p} g={modal.terminar} aoFechar={fechar} aoGuardar={() => depois('Graduação terminada.')} />}
    </>
  )
}

const TIPOS_PEDIDO = { rectificacao: 'Rectificação (corrigir dados)', acesso: 'Acesso aos meus dados', oposicao: 'Oposição a um tratamento', eliminacao: 'Eliminação de dados', outro: 'Outro assunto sobre dados pessoais' }
const ESTADOS_PEDIDO = { pendente: 'Por responder', respondido: 'Respondido', recusado: 'Recusado' }

// direitos do titular (Lei n.º 22/11): descarregar a própria ficha e pedir correcções
function OsMeusDados() {
  const { avisar } = useSessao()
  const { dados: pedidos, recarregar } = useDados('/eu/pedidos-dados')
  const [f, setF] = useState({ tipo: 'rectificacao', texto: '' })
  async function descarregar() {
    try {
      // em Excel, uma folha por tipo de dados (utils/meusDados.js)
      await descarregarMeusDados(await api('/eu/dados'), { sistema: 'Sistema de Gestão de Pessoal — Escola Superior de Guerra' })
    } catch (e) { avisar(e.message, 'erro') }
  }
  const pedir = () => api('/eu/pedidos-dados', { metodo: 'POST', corpo: f }).then(() => { setF({ ...f, texto: '' }); avisar('Pedido enviado à Repartição de Pessoal e Quadros.'); recarregar() }).catch((e) => avisar(e.message, 'erro'))
  return (
    <Bloco titulo="Os meus dados" icone="fa-user-shield">
      <p className="small">Os seus dados são tratados segundo a Lei n.º 22/11. <Link to="/privacidade">Política de privacidade</Link></p>
      <button type="button" className="btn btn-sm btn-outline-secondary mb-2" onClick={descarregar}><i className="fa fa-file-excel me-1 text-success" />Descarregar os meus dados (Excel)</button>
      <Escolha valor={f.tipo} aoMudar={(v) => setF({ ...f, tipo: v })} opcoes={TIPOS_PEDIDO} vazio={null} aria-label="Tipo de pedido" />
      <textarea className="form-control form-control-sm my-2" rows={3} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} placeholder="Diga o que pretende (ex.: a minha data de ingresso está errada)" aria-label="Descrição do pedido" />
      <button type="button" className="btn btn-sm btn-theme" disabled={f.texto.trim().length < 5} onClick={pedir}><i className="fa fa-paper-plane me-1" />Enviar pedido</button>
      {pedidos?.length > 0 && <ul className="list-unstyled small mt-3 mb-0">{pedidos.map((x) => <li key={x.id} className="border-top pt-2 mt-2"><span className={`badge ${x.estado === 'pendente' ? 'bg-warning text-dark' : x.estado === 'respondido' ? 'bg-success' : 'bg-secondary'} me-1`}>{ESTADOS_PEDIDO[x.estado]}</span><strong>{TIPOS_PEDIDO[x.tipo]}</strong><div className="text-muted">{x.texto}</div>{x.resposta && <div><i className="fa fa-reply me-1" />{x.resposta}</div>}</li>)}</ul>}
    </Bloco>
  )
}

// processo individual: n.º, onde está a pasta, documentos digitalizados e o que falta actualizar
function ProcessoIndividual({ p, editar, aoMudar }) {
  const { ref, avisar } = useSessao()
  const [loc, setLoc] = useState({ estante: p.processo?.estante ?? '', prateleira: p.processo?.prateleira ?? '', posicao: p.processo?.posicao ?? '', estado: p.processo?.estado ?? 'activo', observacoes: p.processo?.observacoes ?? '' })
  // os ficheiros arrastados (um, vários ou a pasta do militar), a ler e conferir em JuntarDocumentos
  const [juntar, setJuntar] = useState(null)
  const falta = []
  const tem = (v, t) => { if (!v) falta.push(t) }
  tem(p.bi, 'N.º do BI'); tem(p.dataNascimento, 'Data de nascimento'); tem(p.fotoId, 'Fotografia'); tem(p.telefone, 'Telefone'); tem(p.habilitacao, 'Habilitações'); tem(p.unidadeId, 'Unidade')
  if (p.tipo === 'militar') { tem(p.dataIngresso, 'Data de ingresso'); tem(p.dataAntiguidadePosto, 'Antiguidade no posto'); tem(p.documentos.some((d) => d.tipo === 'extracto_promocao'), 'Extracto de promoção ao posto actual') }
  tem(p.documentos.some((d) => d.tipo === 'bi'), 'Cópia do BI digitalizada')
  const guardar = () => api(`/processos/${p.id}`, { metodo: 'PUT', corpo: loc }).then(() => { avisar(p.processo ? 'Processo actualizado.' : 'Processo aberto e numerado.'); aoMudar() }).catch((e) => avisar(e.message, 'erro'))
  return (
    <div className="row">
      <div className="col-xl-4">
        <Bloco titulo={p.processo ? `Processo ${p.processo.numero}` : 'Processo por abrir'} icone="fa-folder" acoes={<button type="button" className="btn btn-xs btn-secondary" onClick={() => etiquetaProcesso(p)}><i className="fa fa-tag me-1" />Etiqueta da lombada</button>}>
          <div className="row">
            <Campo rotulo="Estante" col="col-4"><input className="form-control form-control-sm" value={loc.estante} disabled={!editar} onChange={(e) => setLoc({ ...loc, estante: e.target.value })} /></Campo>
            <Campo rotulo="Prateleira" col="col-4"><input className="form-control form-control-sm" value={loc.prateleira} disabled={!editar} onChange={(e) => setLoc({ ...loc, prateleira: e.target.value })} /></Campo>
            <Campo rotulo="Posição" col="col-4"><input className="form-control form-control-sm" value={loc.posicao} disabled={!editar} onChange={(e) => setLoc({ ...loc, posicao: e.target.value })} /></Campo>
            <Campo rotulo="Estado da pasta" col="col-12"><Escolha valor={loc.estado} aoMudar={(v) => setLoc({ ...loc, estado: v })} opcoes={ref.estadosProcesso} vazio={null} disabled={!editar} /></Campo>
            <Campo rotulo="Observações" col="col-12"><input className="form-control form-control-sm" value={loc.observacoes} disabled={!editar} onChange={(e) => setLoc({ ...loc, observacoes: e.target.value })} /></Campo>
          </div>
          {editar && <button type="button" className="btn btn-sm btn-theme" onClick={guardar}>{p.processo ? 'Guardar' : 'Abrir processo (n.º automático)'}</button>}
        </Bloco>
        {p.processo?.estante && <OndeEsta p={p} />}
        <Bloco titulo={falta.length ? `Por actualizar (${falta.length})` : 'Processo actualizado'} icone={falta.length ? 'fa-exclamation-triangle' : 'fa-check-circle'}>
          {falta.length ? <ul className="small mb-0 text-danger">{falta.map((f) => <li key={f}>{f}</li>)}</ul> : <p className="small text-success mb-0">Tem todos os dados e documentos essenciais.</p>}
        </Bloco>
      </div>
      <div className="col-xl-8">
        <Bloco titulo={`Documentos digitalizados (${p.documentos.length})`} icone="fa-file-alt">
          {editar && (
            <div className="border-bottom pb-2 mb-2">
              <Carregar aceitar="application/pdf,image/*,.docx,.xlsx" multiplo pasta maxMb={25} compacto icone="fa-folder-plus" titulo="Juntar documentos: arraste os ficheiros ou a pasta do militar" aoEscolher={(l) => setJuntar(l.map((f) => ({ pessoaId: p.id, ficheiro: f })))} ajuda="PDF, imagens ou Word · o sistema reconhece cada documento (BI, extractos, louvores…) e separa um PDF que tenha vários" />
            </div>
          )}
          {juntar && <JuntarDocumentos itens={juntar} aoFechar={() => setJuntar(null)} aoTerminar={() => { setJuntar(null); avisar('Documentos juntos ao processo.'); aoMudar() }} />}
          <Tabela titulo={`Processo individual — ${p.nome}`} linhas={p.documentos.map((d) => ({ ...d, tipoNome: ref.tiposDocumento[d.tipo] ?? d.tipo }))} aoClicar={(d) => abrirFicheiro(`/documentos/${d.id}/ficheiro`, d.nomeOriginal).catch((e) => avisar(e.message, 'erro'))} vazio="Sem documentos digitalizados." colunas={[
            { chave: 'data', titulo: 'Data', valor: (d) => d.data?.slice(0, 10) ?? '', mostrar: (d) => dataPt(d.data) },
            { chave: 'tipo', titulo: 'Tipo', valor: (d) => d.tipoNome },
            { chave: 'titulo', titulo: 'Documento', valor: (d) => d.titulo, mostrar: (d) => <><i className={`fa ${d.mime === 'application/pdf' ? 'fa-file-pdf text-danger' : 'fa-file-image text-info'} me-1`} />{d.titulo}{d.extractoId && <Link to={`/extractos/${d.extractoId}`} className="small ms-2" onClick={(e) => e.stopPropagation()}>ver extracto</Link>}</> },
            { chave: 'por', titulo: 'Junto por', valor: (d) => d.criadoPor },
            ...(editar ? [{ chave: 'x', titulo: '', exportar: false, valor: () => '', mostrar: (d) => <button type="button" className="btn btn-xs btn-outline-danger" title="Apagar" onClick={(e) => { e.stopPropagation(); if (window.confirm('Apagar este documento do processo?')) api(`/documentos/${d.id}`, { metodo: 'DELETE' }).then(aoMudar).catch((x) => avisar(x.message, 'erro')) }}><i className="fa fa-trash" /></button> }] : []),
          ]} />
        </Bloco>
      </div>
    </div>
  )
}

// a estante onde está a pasta, com ela destacada
function OndeEsta({ p }) {
  const navegar = useNavigate()
  const { dados } = useDados(p.processo?.estante ? '/processos' : null)
  const daEstante = (dados ?? []).filter((x) => x.estante === p.processo.estante)
  return (
    <Bloco titulo={`Onde está a pasta: estante ${p.processo.estante}`} icone="fa-archive">
      {!dados ? <Carregando /> : <Estante processos={daEstante} pesquisa={p.processo.numero} aoAbrir={(x) => navegar(`/pessoas/${x.id}?aba=processo`)} minimoPosicoes={Number(p.processo.posicao) || 10} />}
    </Bloco>
  )
}

function NovoEvento({ p, aoFechar, aoGuardar }) {
  const { ref } = useSessao()
  const { avisar } = useSessao()
  const [d, setD] = useState({ tipo: 'louvor', data: new Date().toISOString().slice(0, 10), descricao: '', documento: '', entidade: '' })
  const [erro, setErro] = useState('')
  const [ficheiro, setFicheiro] = useState(null)
  async function guardar() {
    try {
      const { condecoracao, ...resto } = d
      // a condecoração (da lista do SIGP-FAN) e o motivo ficam juntos na descrição
      const descricao = d.tipo === 'condecoracao' && condecoracao ? [condecoracao, d.descricao].filter(Boolean).join(' — ') : d.descricao
      await api(`/pessoas/${p.id}/eventos`, { metodo: 'POST', corpo: { ...resto, descricao, data: d.data || null, postoNovo: ['promocao', 'graduacao', 'despromocao'].includes(d.tipo) && d.postoNovo ? d.postoNovo : undefined, cargoNome: ['nomeacao', 'exoneracao'].includes(d.tipo) ? d.cargoNome || undefined : undefined } })
    } catch (e) {
      setErro(e.message)
      return
    }
    const tipo = { louvor: 'louvor', referencia_elogiosa: 'louvor', condecoracao: 'louvor', punicao: 'punicao' }[d.tipo] ?? 'outro'
    await juntarAoProcesso(p.id, ficheiro, { tipo, titulo: `${ref.tiposEvento[d.tipo] ?? 'Documento'}${d.documento ? ` — ${d.documento}` : ''}`, data: d.data }).catch((e) => avisar(`Lançado, mas o documento não foi enviado: ${e.message}`, 'erro'))
    aoGuardar()
  }
  return (
    <Modal titulo="Lançar no histórico" aoFechar={aoFechar} rodape={<><button type="button" className="btn btn-outline-secondary" onClick={aoFechar}>Cancelar</button><button type="button" className="btn btn-theme" onClick={guardar}>Guardar</button></>}>
      {erro && <div className="alert alert-danger">{erro}</div>}
      <p className="small text-muted">As propostas aprovadas entram sozinhas no histórico. Aqui lança-se também o histórico de antes (promoções, nomeações, louvores, condecorações…): não muda o posto nem o cargo actuais. A data é opcional.</p>
      <div className="row">
        <Campo rotulo="Tipo"><Escolha valor={d.tipo} aoMudar={(v) => setD({ ...d, tipo: v })} opcoes={ref.eventosManuais.map((k) => [k, ref.tiposEvento[k]])} vazio={null} /></Campo>
        <Campo rotulo="Data (opcional)"><InputData className="form-control form-control-sm" value={d.data} onChange={(e) => setD({ ...d, data: e.target.value })} /></Campo>
        {['promocao', 'graduacao', 'despromocao'].includes(d.tipo) && <Campo rotulo="Posto"><Escolha valor={d.postoNovo ?? ''} aoMudar={(v) => setD({ ...d, postoNovo: v })} opcoes={(ref.postos[p.ramo] ?? []).map((x) => [x.id, x.nome])} vazio="—" /></Campo>}
        {['nomeacao', 'exoneracao'].includes(d.tipo) && <Campo rotulo="Cargo" col="col-12"><input className="form-control form-control-sm" value={d.cargoNome ?? ''} onChange={(e) => setD({ ...d, cargoNome: e.target.value })} placeholder="Por extenso, como na ordem de serviço" /></Campo>}
        {d.tipo === 'condecoracao' && (
          <Campo rotulo="Condecoração (escolha ou escreva)" col="col-12">
            <input className="form-control form-control-sm" list="lista-condecoracoes" value={d.condecoracao ?? ''} onChange={(e) => setD({ ...d, condecoracao: e.target.value })} />
            <datalist id="lista-condecoracoes">{(ref.condecoracoes ?? []).map((c) => <option key={c} value={c} />)}</datalist>
          </Campo>
        )}
        <Campo rotulo={d.tipo === 'condecoracao' ? 'Motivo' : d.tipo === 'referencia_elogiosa' ? 'Texto do elogio (continua «… refere elogiosamente o … , »)' : 'Descrição'} col="col-12"><textarea className="form-control form-control-sm" rows={d.tipo === 'referencia_elogiosa' ? 4 : 2} value={d.descricao} placeholder={d.tipo === 'referencia_elogiosa' ? 'pela elevada competência, zelo e dedicação demonstrados na organização do ano académico 2026/2027' : ''} onChange={(e) => setD({ ...d, descricao: e.target.value })} /></Campo>
        <Campo rotulo="Documento (ordem, despacho…)"><input className="form-control form-control-sm" value={d.documento} onChange={(e) => setD({ ...d, documento: e.target.value })} /></Campo>
        <Campo rotulo={['condecoracao', 'louvor'].includes(d.tipo) ? 'Entidade concedente' : 'Entidade'}><input className="form-control form-control-sm" value={d.entidade} placeholder={d.tipo === 'condecoracao' ? 'Ex.: Presidente da República, CEMGFAA…' : undefined} onChange={(e) => setD({ ...d, entidade: e.target.value })} /></Campo>
        <Campo rotulo="Documento digitalizado" col="col-12"><Anexo ficheiro={ficheiro} aoMudar={setFicheiro} /></Campo>
      </div>
    </Modal>
  )
}

// as condecorações militares (como no SIGP-FAN); escreve-se outra se não estiver na lista

function FormCurso({ p, curso, aoFechar, aoGuardar }) {
  const { ref, avisar } = useSessao()
  const [d, setD] = useState({ chave: curso.chave ?? '', nome: curso.nome ?? '', tipo: curso.tipo ?? 'formacao', local: curso.local ?? '', inicio: curso.inicio?.slice(0, 10) ?? '', fim: curso.fim?.slice(0, 10) ?? '', aproveitamento: curso.aproveitamento ?? true, classificacao: curso.classificacao ?? '' })
  const [erro, setErro] = useState('')
  const corpo = { ...d, chave: d.chave || null, classificacao: d.classificacao === '' ? null : Number(d.classificacao) }
  const guardar = () => api(`/pessoas/${p.id}/cursos${curso.id ? `/${curso.id}` : ''}`, { metodo: curso.id ? 'PUT' : 'POST', corpo }).then(() => aoGuardar(curso.id ? 'Curso actualizado.' : 'Curso adicionado.')).catch((e) => setErro(e.message))
  const apagar = () => api(`/pessoas/${p.id}/cursos/${curso.id}`, { metodo: 'DELETE' }).then(() => aoGuardar('Curso apagado.')).catch((e) => avisar(e.message, 'erro'))
  return (
    <Modal titulo={curso.id ? 'Editar curso' : 'Adicionar curso'} aoFechar={aoFechar} rodape={<>{curso.id && <button type="button" className="btn btn-outline-danger me-auto" onClick={apagar}>Apagar</button>}<button type="button" className="btn btn-outline-secondary" onClick={aoFechar}>Cancelar</button><button type="button" className="btn btn-theme" onClick={guardar}>Guardar</button></>}>
      {erro && <div className="alert alert-danger">{erro}</div>}
      <div className="row">
        <Campo rotulo="Nome do curso" obrigatorio col="col-12"><input className="form-control form-control-sm" value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} /></Campo>
        <Campo rotulo="É condição de promoção (art. 52.º)?" col="col-12" ajuda="Escolha o curso da lei a que corresponde, para contar na verificação da promoção."><Escolha valor={d.chave} aoMudar={(v) => setD({ ...d, chave: v, tipo: v ? 'promocao' : d.tipo })} opcoes={ref.cursosPromocao} vazio="Não" /></Campo>
        <Campo rotulo="Tipo"><Escolha valor={d.tipo} aoMudar={(v) => setD({ ...d, tipo: v })} opcoes={ref.tiposCurso ?? {}} vazio={null} /></Campo>
        <Campo rotulo="Local"><input className="form-control form-control-sm" value={d.local} onChange={(e) => setD({ ...d, local: e.target.value })} /></Campo>
        <Campo rotulo="Início" col="col-md-3"><InputData className="form-control form-control-sm" value={d.inicio} onChange={(e) => setD({ ...d, inicio: e.target.value })} /></Campo>
        <Campo rotulo="Fim" col="col-md-3"><InputData className="form-control form-control-sm" value={d.fim} onChange={(e) => setD({ ...d, fim: e.target.value })} /></Campo>
        <Campo rotulo="Aproveitamento" col="col-md-3"><Escolha valor={String(d.aproveitamento)} aoMudar={(v) => setD({ ...d, aproveitamento: v === 'true' })} opcoes={[['true', 'Com aproveitamento'], ['false', 'Sem aproveitamento']]} vazio={null} /></Campo>
        <Campo rotulo="Classificação (0–20)" col="col-md-3"><input type="number" min="0" max="20" step="0.01" className="form-control form-control-sm" value={d.classificacao} onChange={(e) => setD({ ...d, classificacao: e.target.value })} /></Campo>
      </div>
    </Modal>
  )
}

function TerminarGraduacao({ p, g, aoFechar, aoGuardar }) {
  const [d, setD] = useState({ fim: new Date().toISOString().slice(0, 10), motivo: '' })
  const [erro, setErro] = useState('')
  const guardar = () => api(`/pessoas/${p.id}/graduacoes/${g.id}/terminar`, { metodo: 'POST', corpo: d }).then(aoGuardar).catch((e) => setErro(e.message))
  return (
    <Modal titulo={`Terminar a graduação em ${g.postoNome}`} aoFechar={aoFechar} rodape={<><button type="button" className="btn btn-outline-secondary" onClick={aoFechar}>Cancelar</button><button type="button" className="btn btn-danger" onClick={guardar}>Terminar</button></>}>
      {erro && <div className="alert alert-danger">{erro}</div>}
      <p className="small text-muted">A graduação cessa com o fim do cargo que a justificou, a promoção ou por despacho (art. 67.º).</p>
      <div className="row">
        <Campo rotulo="Data de fim"><InputData className="form-control form-control-sm" value={d.fim} onChange={(e) => setD({ ...d, fim: e.target.value })} /></Campo>
        <Campo rotulo="Motivo"><input className="form-control form-control-sm" value={d.motivo} onChange={(e) => setD({ ...d, motivo: e.target.value })} /></Campo>
      </div>
    </Modal>
  )
}

// documentos já emitidos desta pessoa (declarações numeradas, guias, fichas): quem e quando
function DocumentosEmitidos({ pessoaId }) {
  const { dados } = useDados(`/pessoas/${pessoaId}/documentos-emitidos`)
  if (!dados) return <Carregando />
  return (
    <Bloco titulo="Documentos emitidos" icone="fa-file-alt">
      {dados.length === 0 ? <p className="text-muted mb-0">Ainda não foi emitido nenhum documento. Use o botão «Documentos», em cima.</p> : (
        <table className="table table-sm mb-0">
          <thead><tr><th>Documento</th><th>N.º</th><th>Opções</th><th>Emitido por</th><th>Data</th></tr></thead>
          <tbody>{dados.map((d) => (
            <tr key={d.id}>
              <td>{d.nome}</td>
              <td>{d.numero ? `${String(d.numero).padStart(3, '0')}/${String(d.ano).slice(-2)}` : '—'}</td>
              <td className="small text-muted">{Object.entries(d.dados ?? {}).filter(([, v]) => v !== '' && v !== null).map(([k, v]) => `${k}: ${v}`).join(' · ')}</td>
              <td className="small">{d.emitidoPor}</td>
              <td className="small">{new Date(d.criadoEm).toLocaleString('pt-PT')}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </Bloco>
  )
}

/*
  O militar agregado passa a efectivo quando chega a nomeação: a data e o documento (ordem ou despacho) ficam na
  história da ficha; a partir daí conta no efectivo.
*/
function Nomeacao({ p, aoFechar, aoGuardar }) {
  const [d, setD] = useState({ data: new Date().toISOString().slice(0, 10), documento: '' })
  const [erro, setErro] = useState('')
  const [aGravar, setAGravar] = useState(false)
  async function gravar() {
    if (!d.data) return setErro('Indique a data da nomeação.')
    setAGravar(true)
    try { await api(`/pessoas/${p.id}/nomeacao`, { metodo: 'POST', corpo: { data: d.data, documento: d.documento } }); aoGuardar() } catch (e) { setErro(e.message) } finally { setAGravar(false) }
  }
  return (
    <Modal titulo="Nomeação do militar agregado" aoFechar={aoFechar}
      rodape={<><button type="button" className="btn btn-white" onClick={aoFechar}>Cancelar</button><button type="button" className="btn btn-theme" disabled={aGravar} onClick={gravar}><i className="fa fa-check me-1" />{aGravar ? 'A gravar…' : 'Passar a efectivo'}</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      <p><b>{p.postoNome} {p.nome}</b> deixa de estar agregado e passa a contar no efectivo da Escola.</p>
      <div className="row gx-3">
        <Campo rotulo="Data da nomeação" obrigatorio col="col-md-5"><InputData value={d.data} onChange={(e) => setD({ ...d, data: e.target.value })} /></Campo>
        <Campo rotulo="Documento" col="col-md-7" ajuda="Ordem ou despacho de nomeação (n.º e data)."><input className="form-control form-control-sm" value={d.documento} maxLength={200} onChange={(e) => setD({ ...d, documento: e.target.value })} placeholder="ex.: Ordem de Serviço n.º 12/2026" /></Campo>
      </div>
    </Modal>
  )
}
