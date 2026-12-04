import { useCallback, useEffect, useState } from 'react'
import PermissoesConta from './PermissoesConta'
import { Link } from 'react-router-dom'
import { api, comSessao } from '../api'
import { API_URL } from '../../conteudo/api'
import { useSessao } from '../sessaoContexto'
import { Aviso, CabecalhoPagina, Carregando, Confirmar, Erro, Painel, Janela } from '../componentes/Ui'
import { dataHora } from '../formatar'
import { t as tx } from '../../i18n/linguas'

const VAZIO = { nome: '', email: '', papel: 'redator', senha: '' }
const VAZIO_REVISTA = { ...VAZIO, papel: 'avaliador_revista' }
const CORES_PAPEIS = { administrador: 'bg-danger', editor_chefe: 'bg-primary', redator: 'bg-teal', moderador: 'bg-warning text-dark', analista: 'bg-indigo' }

// palavra-passe aleatória e forte para novos utilizadores
function gerarSenha() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz'
  const numeros = '23456789'
  const valores = crypto.getRandomValues(new Uint32Array(14))
  const s = Array.from(valores, (v, i) => (i % 4 === 3 ? numeros[v % numeros.length] : letras[v % letras.length]))
  return s.join('')
}

function Utilizadores() {
  const { utilizador: eu, pode } = useSessao()
  const [lista, setLista] = useState(null)
  const [papeis, setPapeis] = useState([])
  const [erro, setErro] = useState('')
  const [form, setForm] = useState(null) // { ...dados, id? }
  const [aGuardar, setAGuardar] = useState(false)
  const [erroForm, setErroForm] = useState('')
  const [confirmar, setConfirmar] = useState(null)
  const [aviso, setAviso] = useState(null)
  // a revisão das contas: as activas sem entrar há mais de 90 dias (ou criadas há mais de 90 e nunca usadas)
  const [agora] = useState(() => Date.now())
  const [soRever, setSoRever] = useState(false)
  // o Comandante escolhe o que a conta pode fazer
  const [permissoes, setPermissoes] = useState(null)
  // o novo utilizador escolhe-se do efectivo do Sistema de Pessoal (como lá)
  const [doPessoal, setDoPessoal] = useState(false)
  const [criada, setCriada] = useState(null)

  const carregar = useCallback(() => {
    api('/utilizadores').then((r) => { setErro(''); setLista(r) }).catch((e) => setErro(e.message))
  }, [])
  useEffect(carregar, [carregar])
  useEffect(() => { api('/papeis').then((r) => setPapeis(r.papeis)).catch(() => {}) }, [])

  const papel = (id) => papeis.find((p) => p.id === id)
  // só quem gere papéis pode dar o papel de Administrador
  // no Sistema da Revista só os papéis da revista (e o Administrador); nos outros, os papéis da revista não aparecem
  const daRevista = (p) => (p.permissoes ?? []).some((x) => x.startsWith('revista.')) && !(p.permissoes ?? []).some((x) => !x.startsWith('revista.'))
  const papeisAtribuiveis = papeis.filter((p) => p.id !== 'administrador' || pode('papeis.gerir'))
    .filter((p) => p.id === 'administrador' || (eu?.sistema === 'revista' ? daRevista(p) : !daRevista(p) || !eu?.sistema || eu.sistema === 'completo'))

  async function guardar(e) {
    e.preventDefault()
    setErroForm('')
    setAGuardar(true)
    try {
      const corpo = { nome: form.nome, email: form.email, papel: form.papel }
      if (form.senha) corpo.senha = form.senha
      const r = form.id ? await api(`/utilizadores/${form.id}`, { metodo: 'PUT', corpo }) : await api('/utilizadores', { metodo: 'POST', corpo })
      // as contas novas e as mudanças de papel esperam o Comandante (quem aprova decide logo)
      const espera = r.aprovacao && (!form.id || r.aprovacao.tipo === 'papel')
      setAviso({ texto: espera
        ? (form.id ? tx('A mudança de papel fica à espera da aprovação do Comandante.') : tx('Conta criada: fica à espera da aprovação do Comandante. Depois, comunique a palavra-passe a {0} por um canal seguro.', { 0: form.nome }))
        : (form.id ? tx('Utilizador actualizado.') : tx('Utilizador criado. Comunique a palavra-passe a {0} por um canal seguro.', { 0: form.nome })) })
      setForm(null)
      carregar()
    } catch (falha) {
      setErroForm(falha.message)
    } finally {
      setAGuardar(false)
    }
  }

  // quem perdeu o telemóvel e os códigos de recuperação: volta a ligar a verificação ao entrar
  function reporDoisFatores(u) {
    setConfirmar({
      titulo: tx('Repor a verificação em dois passos'),
      texto: <><b>{u.nome}</b> {tx('passa a entrar só com a palavra-passe e terá de ligar de novo a verificação em dois passos. Confirme a identidade da pessoa antes de o fazer.')}</>,
      botao: tx('Repor'),
      perigo: true,
      confirmar: async () => {
        setConfirmar(null)
        try {
          await api(`/utilizadores/${u.id}/2fa/repor`, { metodo: 'POST' })
          setAviso({ texto: tx('Verificação em dois passos reposta.') })
        } catch (e) {
          setAviso({ tipo: 'erro', texto: e.message })
        }
      },
    })
  }

  function alternarAtivo(u) {
    setConfirmar({
      titulo: u.ativo ? tx('Desactivar utilizador') : tx('Reativar utilizador'),
      texto: u.ativo
        ? <><b>{u.nome}</b> {tx('deixa de conseguir entrar no painel. O histórico das suas acções mantém-se.')}</>
        : <><b>{u.nome}</b> {tx('volta a poder entrar no painel.')}</>,
      botao: u.ativo ? tx('Desactivar') : tx('Reativar'),
      perigo: u.ativo,
      confirmar: async () => {
        setConfirmar(null)
        try {
          await api(`/utilizadores/${u.id}`, { metodo: 'PUT', corpo: { ativo: !u.ativo } })
          setAviso({ texto: u.ativo ? tx('Utilizador desactivado.') : tx('Utilizador reativado.') })
          carregar()
        } catch (e) {
          setAviso({ tipo: 'erro', texto: e.message })
        }
      },
    })
  }

  const DIAS = 90 * 86_400_000
  const porRever = (u) => u.ativo && !u.aprovacao && u.papel !== 'comandante' && u.id !== eu?.id && (u.ultimoAcesso ? agora - new Date(u.ultimoAcesso).getTime() > DIAS : u.criadoEm && agora - new Date(u.criadoEm).getTime() > DIAS)
  const rever = lista?.filter(porRever) ?? []
  const vistas = soRever ? rever : lista
  return (
    <>
      <CabecalhoPagina titulo={tx('Utilizadores')} subtitulo={tx('quem pode entrar no painel')} migalhas={[{ rotulo: tx('Utilizadores') }]}>
        {pode('utilizadores.criar') && (
          <button className="btn btn-theme" onClick={() => (eu?.sistema === 'revista' ? (setErroForm(''), setForm({ ...VAZIO_REVISTA, senha: gerarSenha() })) : setDoPessoal(true))}>
            <i className="fa fa-user-plus me-1" /> {tx('Novo utilizador')}
          </button>
        )}
      </CabecalhoPagina>
      {erro && <Erro texto={erro} onRepetir={() => { setErro(''); carregar() }} />}
      {rever.length > 0 && pode('utilizadores.editar') && (
        <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2">
          <i className="fa fa-user-clock" />
          <span>{soRever ? tx('Contas por rever: desactive as de quem já saiu da Escola.') : tx('{0} conta(s) activa(s) sem entrar há mais de 90 dias. Quem saiu da Escola deve ser desactivado.', { 0: rever.length })}</span>
          <button type="button" className="btn btn-sm btn-warning ms-auto" onClick={() => setSoRever(!soRever)}>{soRever ? tx('Ver todas') : tx('Rever agora')}</button>
        </div>
      )}

      <div className="row">
        <div className="col-12">
          <Painel titulo={tx('Contas')} corpo={false}>
            {!lista && !erro ? <Carregando /> : (
              <div className="table-responsive">
                <table className="table table-striped align-middle mb-0">
                  <thead>
                    <tr><th>{tx('Nome')}</th><th>{tx('Papel')}</th><th>{tx('Estado')}</th><th>{tx('Último acesso')}</th><th className="text-center">{tx('Acções')}</th><th className="text-end" /></tr>
                  </thead>
                  <tbody>
                    {vistas?.map((u) => (
                      <tr key={u.id} className={u.ativo ? '' : 'text-muted'}>
                        <td>
                          <div className="d-flex align-items-center">
                            <span className="admin-avatar me-2">{u.nome.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>
                            <div>
                              <div className="fw-bold">{u.nome} {u.id === eu.id && <span className="badge bg-gray-300 text-gray-800">{tx('eu')}</span>} {u.geridaPeloPessoal && <span className="badge bg-info" title={tx('A mesma conta do Sistema de Gestão de Pessoal: muda-se lá')}>{tx('conta do Pessoal')}</span>}</div>
                              <div className="small">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${CORES_PAPEIS[u.papel] || 'bg-secondary'}`}>{tx(papel(u.papel)?.nome || u.papel)}</span>
                          {u.aprovacao?.tipo === 'papel' && <div className="small text-warning-emphasis mt-1"><i className="fa fa-hourglass-half me-1" />{tx('Pedido: {0} (à espera do Comandante)', { 0: tx(papel(u.aprovacao.papel)?.nome || u.aprovacao.papel) })}</div>}
                        </td>
                        <td>{u.aprovacao?.tipo === 'criar' ? <span className="badge bg-warning text-dark">{tx('À espera do Comandante')}</span> : u.ativo ? <span className="text-success"><i className="fa fa-circle fs-8px me-1" />{tx('Activo')}</span> : <span><i className="fa fa-circle fs-8px me-1" />{tx('Desactivado')}</span>}</td>
                        <td className="text-nowrap">{u.ultimoAcesso ? dataHora(u.ultimoAcesso) : tx('Nunca entrou')}{porRever(u) && <span className="badge bg-warning text-dark ms-1">{tx('por rever')}</span>}</td>
                        <td className="text-center"><Link to={`/atividades?utilizador=${u.id}`}>{u.atividades}</Link></td>
                        <td className="text-end text-nowrap">
                          {pode('utilizadores.aprovar') && (
                            <button className="btn btn-sm btn-default me-1" onClick={() => setPermissoes(u)} title={tx('O que pode fazer')}><i className="fa fa-user-shield" /></button>
                          )}
                          {pode('utilizadores.editar') && !u.geridaPeloPessoal && (u.papel !== 'administrador' || pode('papeis.gerir')) && (
                            <button className="btn btn-sm btn-primary me-1" onClick={() => { setErroForm(''); setForm({ ...u, senha: '' }) }} title={tx('Editar')}><i className="fa fa-pencil-alt" /></button>
                          )}
                          {u.id !== eu.id && pode('utilizadores.editar') && (u.papel !== 'administrador' || pode('papeis.gerir')) && (
                            <button className="btn btn-sm btn-default me-1" onClick={() => reporDoisFatores(u)} title={tx('Repor a verificação em dois passos')}><i className="fa fa-mobile-alt" /></button>
                          )}
                          {u.id !== eu.id && pode('utilizadores.editar') && !u.geridaPeloPessoal && u.aprovacao?.tipo !== 'criar' && (u.papel !== 'administrador' || pode('papeis.gerir')) && (
                            <button className={`btn btn-sm ${u.ativo ? 'btn-warning' : 'btn-success'}`} onClick={() => alternarAtivo(u)} title={u.ativo ? tx('Desactivar') : tx('Reativar')}>
                              <i className={`fa ${u.ativo ? 'fa-user-slash' : 'fa-user-check'}`} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Painel>
        </div>

        {form && (
          <Janela titulo={form.id ? tx('Editar utilizador') : tx('Novo utilizador')} onFechar={() => setForm(null)}>
              <form onSubmit={guardar}>
                {erroForm && <div className="alert alert-danger py-2">{erroForm}</div>}
                <div className="mb-3">
                  <label className="form-label fw-bold" htmlFor="u-nome">{tx('Nome')}</label>
                  <input id="u-nome" className="form-control" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} required />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-bold" htmlFor="u-email">{tx('E-mail')}</label>
                  <input id="u-email" type="email" className="form-control" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-bold">{tx('Papel')}</label>
                  {papeisAtribuiveis.map((p) => (
                    <div key={p.id} className="form-check mb-1">
                      <input id={`u-papel-${p.id}`} type="radio" className="form-check-input" name="papel" checked={form.papel === p.id} disabled={form.id === eu.id} onChange={() => setForm({ ...form, papel: p.id })} />
                      <label htmlFor={`u-papel-${p.id}`} className="form-check-label"><b>{p.nome}</b> — <span className="text-muted">{p.descricao}</span></label>
                    </div>
                  ))}
                  {form.id === eu.id && <div className="form-text">{tx('Não pode mudar o seu próprio papel.')}</div>}
                </div>
                <div className="mb-3">
                  <label className="form-label fw-bold" htmlFor="u-senha">{form.id ? tx('Nova palavra-passe (opcional)') : tx('Palavra-passe inicial')}</label>
                  <div className="input-group">
                    <input id="u-senha" className="form-control font-monospace" value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} required={!form.id} placeholder={form.id ? tx('Deixe vazio para manter') : ''} />
                    <button type="button" className="btn btn-default" onClick={() => setForm({ ...form, senha: gerarSenha() })} title={tx('Gerar')}><i className="fa fa-dice" /></button>
                  </div>
                  <div className="form-text">{tx('Mínimo 10 caracteres, com letras e números. A pessoa terá de a mudar ao entrar.')}</div>
                </div>
                <div className="d-flex gap-2 justify-content-end">
                  <button type="button" className="btn btn-white" onClick={() => setForm(null)}>{tx('Cancelar')}</button>
                  <button type="submit" className="btn btn-theme" disabled={aGuardar}>{aGuardar ? tx('A guardar…') : tx('Guardar')}</button>
                </div>
              </form>
          </Janela>
        )}
      </div>

      {doPessoal && (
        <NovoDoPessoal papeis={papeisAtribuiveis} onFechar={() => setDoPessoal(false)}
          aMao={() => { setDoPessoal(false); setErroForm(''); setForm({ ...VAZIO, senha: gerarSenha() }) }}
          onFeito={(r) => { setDoPessoal(false); carregar(); setCriada(r) }} />
      )}
      {criada && (
        <Janela titulo={tx('Conta criada')} onFechar={() => setCriada(null)} rodape={<button type="button" className="btn btn-theme" onClick={() => setCriada(null)}>{tx('Fechar')}</button>}>
          {criada.aprovacao && <div className="alert alert-warning py-2">{tx('Fica à espera da aprovação do Comandante.')}</div>}
          <p className="mb-2"><b>{criada.nome}</b></p>
          <table className="table table-sm mb-2"><tbody>
            <tr><th>{tx('Entra com')}</th><td>{criada.entraCom === 'BI' ? tx('o seu BI') : <>{criada.entraCom === 'AGENTE' ? tx('o n.º de agente') : tx('o NIP')} <b>{criada.identificador}</b></>}</td></tr>
            <tr><th>{tx('Palavra-passe inicial')}</th><td className="font-monospace fs-5">{criada.senha}</td></tr>
          </tbody></table>
          <p className="small text-muted mb-0">{tx('Mostra-se só agora: anote-a e entregue-a à pessoa por um canal seguro. Na primeira entrada o sistema pede uma palavra-passe nova.')}</p>
        </Janela>
      )}
      {permissoes && <Janela titulo={tx('Permissões de {0}', { 0: permissoes.nome })} onFechar={() => setPermissoes(null)} larga><PermissoesConta u={permissoes} eu={eu} aoFechar={() => setPermissoes(null)} aoGuardar={(m) => { setPermissoes(null); setAviso({ texto: m }); carregar() }} /></Janela>}
      <Confirmar pedido={confirmar} onCancelar={() => setConfirmar(null)} />
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  )
}

// a fotografia da pessoa do efectivo (vem do Pessoal), pequena e redonda como no Pessoal; sem ela, as iniciais
function AvatarEfectivo({ e, tamanho = 34 }) {
  const [url, setUrl] = useState(null)
  const id = Number(String(e.ref).replace('pessoal-', ''))
  useEffect(() => {
    if (!e.temFoto || !id) return undefined
    let u = null
    let vivo = true
    fetch(`${API_URL}/api/admin/utilizadores/efectivo/${id}/foto`, comSessao()).then((x) => (x.ok ? x.blob() : null)).then((b) => { if (b && vivo) { u = URL.createObjectURL(b); setUrl(u) } }).catch(() => {})
    return () => { vivo = false; if (u) URL.revokeObjectURL(u) }
  }, [id, e.temFoto])
  const iniciais = e.nome.split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase()
  const estilo = { width: tamanho, height: tamanho, flex: 'none', fontSize: Math.round(tamanho * 0.38) }
  return url
    ? <img src={url} alt="" className="rounded-circle object-fit-cover border" style={estilo} />
    : <span className="rounded-circle d-inline-flex align-items-center justify-content-center fw-bold" style={{ ...estilo, background: '#e8ecef', color: '#5b6670' }} aria-hidden="true">{iniciais}</span>
}

/*
  Novo utilizador como no Sistema de Pessoal: escolhe-se a pessoa do efectivo (vem do Pessoal: o nome, o posto, o
  NIP, a unidade) e o papel neste sistema; a conta entra com o NIP (os civis, com o BI) e a palavra-passe inicial
  gerada aqui. À mão só para quem não tem ficha no Pessoal.
*/
/*
  Novo utilizador, como no Sistema de Pessoal: «Militar ou civil da Escola» (escolhe-se a pessoa com ficha no Pessoal:
  o militar entra com o NIP, o civil com o n.º de agente, e a palavra-passe inicial é esse número) ou «Outra conta
  (e-mail)» para quem não tem ficha. Depois o papel neste sistema.
*/
function NovoDoPessoal({ papeis, onFechar, onFeito, aMao }) {
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [q, setQ] = useState('')
  const [pessoa, setPessoa] = useState(null)
  const [papel, setPapel] = useState('')
  const [aGravar, setAGravar] = useState(false)
  useEffect(() => { api('/utilizadores/efectivo').then(setLista).catch((e) => setErro(e.message)) }, [])
  const termos = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const ident = (e) => (e.entraCom === 'AGENTE' ? `${tx('Agente')} ${e.identificador || e.numeroAgente}` : e.nip ? `NIP ${e.nip}` : '')
  // os que ainda não têm conta primeiro; a lista inteira, com a sua barra de deslocação
  const achados = (lista ?? []).filter((e) => termos.every((t) => `${e.nome} ${e.nip} ${e.numeroAgente ?? ''} ${e.posto} ${e.unidade} ${e.cargo}`.toLowerCase().includes(t)))
    .sort((a, b) => Boolean(a.conta) - Boolean(b.conta))
  const nomeIdent = pessoa?.entraCom === 'AGENTE' ? tx('n.º de agente') : tx('NIP')
  async function criar() {
    setAGravar(true); setErro('')
    try { onFeito(await api('/utilizadores/do-pessoal', { metodo: 'POST', corpo: { ref: pessoa.ref, papel } })) } catch (e) { setErro(e.message) } finally { setAGravar(false) }
  }
  return (
    <Janela titulo={tx('Novo utilizador')} onFechar={onFechar} larga
      rodape={<><button type="button" className="btn btn-white" onClick={onFechar}>{tx('Cancelar')}</button><button type="button" className="btn btn-theme" disabled={!pessoa || !papel || aGravar} onClick={criar}><i className="fa fa-user-plus me-1" />{aGravar ? tx('A criar…') : tx('Guardar')}</button></>}>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      <div className="btn-group btn-group-sm mb-3" role="group" aria-label={tx('De quem é a conta')}>
        <button type="button" className="btn btn-theme"><i className="fa fa-id-card me-1" />{tx('Militar ou civil da Escola')}</button>
        <button type="button" className="btn btn-white" onClick={aMao}><i className="fa fa-envelope me-1" />{tx('Outra conta (e-mail)')}</button>
      </div>
      {!pessoa ? (
        <>
          <input className="form-control mb-2" autoFocus placeholder={tx('Procurar por nome, NIP, n.º de agente, posto ou unidade…')} value={q} onChange={(e) => setQ(e.target.value)} />
          {lista === null && !erro ? <Carregando /> : (
            <div className="list-group" style={{ maxHeight: '55vh', overflowY: 'auto' }}>
              {achados.map((e) => (
                <button key={e.ref} type="button" className="list-group-item list-group-item-action d-flex align-items-center gap-2" disabled={Boolean(e.conta) || !e.podeEntrar} onClick={() => setPessoa(e)}>
                  <AvatarEfectivo e={e} />
                  <span className="flex-grow-1 text-truncate"><strong>{e.postoAbreviatura ? `${e.postoAbreviatura} ` : e.tipo === 'civil' ? `${tx('Civil')} ` : ''}{e.nome}</strong>{e.agregado && <span className="badge bg-secondary ms-2">{tx('agregado')}</span>}<div className="small text-muted text-truncate">{[ident(e), e.cargo, e.unidade].filter(Boolean).join(' · ')}</div></span>
                  {e.conta ? <span className="small text-muted">{tx('já tem conta')}</span> : !e.podeEntrar ? <span className="small text-muted">{e.tipo === 'civil' ? tx('sem n.º de agente no Pessoal') : tx('sem NIP no Pessoal')}</span> : <i className="fa fa-chevron-right text-muted" />}
                </button>
              ))}
              {lista && !achados.length && <div className="text-muted small p-2">{tx('Ninguém encontrado. Se ainda não tem ficha, registe-o primeiro no Sistema de Pessoal (ou use «Outra conta (e-mail)»).')}</div>}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="d-flex align-items-center gap-2 mb-3">
            <AvatarEfectivo e={pessoa} tamanho={48} />
            <span className="flex-grow-1"><strong>{pessoa.postoAbreviatura ? `${pessoa.postoAbreviatura} ` : pessoa.tipo === 'civil' ? `${tx('Civil')} ` : ''}{pessoa.nome}</strong><div className="small text-muted">{[ident(pessoa), pessoa.cargo, pessoa.unidade].filter(Boolean).join(' · ')}</div></span>
            <button type="button" className="btn btn-sm btn-white" onClick={() => setPessoa(null)}>{tx('Outra pessoa')}</button>
          </div>
          <div className="mb-3">
            <label className="form-label fw-bold" htmlFor="np-papel">{tx('Papel')}</label>
            <select id="np-papel" className="form-select" value={papel} onChange={(e) => setPapel(e.target.value)}>
              <option value="">{tx('Escolha o papel…')}</option>
              {papeis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
            {papel && <div className="form-text">{papeis.find((p) => p.id === papel)?.descricao}</div>}
          </div>
          <div className="alert alert-info py-2 small mb-0"><i className="fa fa-key me-1" />{tx('Entra com o {0}', { 0: nomeIdent })} <b>{pessoa.identificador || pessoa.nip}</b> {tx('e a palavra-passe inicial é também o {0}. Na primeira entrada tem de escolher uma nova.', { 0: nomeIdent })}</div>
        </>
      )}
    </Janela>
  )
}

export default Utilizadores
