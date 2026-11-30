import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, comSessao } from '../../api'
import { API_URL } from '../../../conteudo/api'
import { Carregando, Erro } from '../../componentes/Ui'
import '../pessoal/ficha.css'

/*
  A ficha do militar ou civil da Escola na Biblioteca: a mesma da do Sistema de Gestão de Pessoal (o cabeçalho com
  a fotografia, os separadores e as caixas), com os separadores que a Escola autorizou — Identificação, Militar (ou
  Serviço, nos civis), Formação e Carreira — e os empréstimos. Não tem o BI, a morada, os pais, o bancário, os
  familiares, a disciplina, a saúde nem o processo individual. Tudo vem ao vivo do Pessoal: aqui nada se guarda.
*/
const data = (v) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-PT') : '')
const Dado = ({ r, v, cheio }) => (
  <div className={cheio ? 'fc-campo-cheio' : ''}>
    <div className="fc-campo-r">{r}</div>
    <div className={`fc-campo-v ${v ? '' : 'fc-campo-vazio'}`}>{v || '—'}</div>
  </div>
)
const Bloco = ({ titulo, icone, children }) => (
  <div className="fc-bloco">
    <div className="fc-bloco-t"><i className={`fa ${icone} me-2`} />{titulo}</div>
    <div className="fc-bloco-c">{children}</div>
  </div>
)
const tempo = (t) => (t && typeof t === 'object' ? [t.anos && `${t.anos} ano(s)`, t.meses && `${t.meses} mês(es)`, t.dias && `${t.dias} dia(s)`].filter(Boolean).join(', ') : t || '')

export default function FichaLeitorPessoal() {
  const { id } = useParams()
  const navegar = useNavigate()
  const [r, setR] = useState(null)
  const [erro, setErro] = useState('')
  const [foto, setFoto] = useState(null)
  const [aba, setAba] = useState('identificacao')
  useEffect(() => { api(`/biblioteca/leitores-biblioteca/${id}/ficha`).then(setR).catch((e) => setErro(e.message)) }, [id])
  // a fotografia vem do Pessoal pela Biblioteca (com a sessão), só para mostrar
  useEffect(() => {
    if (!r?.ficha?.temFoto) return undefined
    let url = null
    let vivo = true
    fetch(`${API_URL}/api/admin/biblioteca/leitores-biblioteca/${id}/foto`, comSessao()).then((x) => (x.ok ? x.blob() : null)).then((b) => {
      if (!b || !vivo) return
      url = URL.createObjectURL(b)
      setFoto(url)
    }).catch(() => {})
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [id, r?.ficha?.temFoto])
  if (erro) return <Erro texto={erro} />
  if (!r) return <Carregando />
  const p = r.ficha
  const militar = p.tipo === 'militar'
  const ativos = r.emprestimos.filter((e) => !e.devolvidoEm)
  const abas = [['identificacao', 'Identificação', 'fa-id-card'], ['servico', militar ? 'Militar' : 'Serviço', militar ? 'fa-shield-alt' : 'fa-briefcase'], ['formacao', 'Formação', 'fa-graduation-cap'], ['carreira', 'Carreira', 'fa-chevron-up'], ['biblioteca', `Biblioteca (${ativos.length})`, 'fa-book']]
  const iniciais = p.nome.split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('')
  const retrato = (tamanho) => (foto
    ? <img src={foto} alt={p.nome} style={{ width: tamanho, height: tamanho, objectFit: 'cover', borderRadius: '50%' }} />
    : <span className="d-inline-grid align-items-center justify-content-center bg-secondary text-white fw-bold" style={{ width: tamanho, height: tamanho, borderRadius: '50%', fontSize: tamanho / 3, display: 'inline-grid', placeItems: 'center' }}>{iniciais}</span>)

  return (
    <>
      <div className="fc-hdr">
        <span className="fc-avatar">{retrato(76)}</span>
        <div className="fc-info">
          <div className="fc-nip">{p.nip ? `NIP ${p.nip}` : p.numeroAgente ? `N.º de agente ${p.numeroAgente}` : ''} · Cartão de leitor {r.leitor.numero}</div>
          <div className="fc-nome">{p.nome}</div>
          <div className="fc-badges">
            {p.postoNome && <span>{p.postoNome}</span>}
            {p.ramoNome && <span>{p.ramoNome}</span>}
            {p.vinculoNome && <span>{p.vinculoNome}</span>}
            <span className={p.ativo ? 'fc-activo' : 'fc-outro'}>{p.ativo ? 'Na Escola' : 'Já não está na Escola'}</span>
          </div>
        </div>
        <div className="fc-acoes">
          <button type="button" className="fc-btn" onClick={() => navegar(-1)}><i className="fa fa-arrow-left" />Voltar</button>
          <button type="button" className="fc-btn" onClick={() => window.print()}><i className="fa fa-print" />Imprimir</button>
        </div>
      </div>
      <div className="alert alert-light border small py-2 no-print"><i className="fa fa-sync-alt me-2" />Consultado agora no Sistema de Gestão de Pessoal (não fica guardado na Biblioteca). Para corrigir algum dado, é no Pessoal.</div>

      <div className="fc-tabs" role="tablist">
        {abas.map(([k, t, ic]) => <button key={k} type="button" role="tab" aria-selected={aba === k} className={`fc-tab ${aba === k ? 'active' : ''}`} onClick={() => setAba(k)}><i className={`fa ${ic} me-1`} />{t}</button>)}
      </div>

      {aba === 'identificacao' && (
        <div className="fc-ident">
          <div className="fc-foto">{retrato(160)}</div>
          <div>
            <Bloco titulo="Identificação" icone="fa-id-card">
              <div className="fc-grelha">
                <Dado r="Nome completo" v={p.nome} cheio />
                {p.nomeGuerra && <Dado r="Nome de guerra" v={p.nomeGuerra} />}
                <Dado r={militar ? 'NIP' : 'N.º de agente'} v={militar ? p.nip : p.numeroAgente || p.nip} />
                <Dado r="Data de nascimento" v={[data(p.dataNascimento), p.idade && `${p.idade} anos`].filter(Boolean).join(' · ')} />
                <Dado r="Nacionalidade" v={p.nacionalidade || p.paisNascimento} />
                <Dado r="Unidade" v={p.unidadeNome || p.unidadeOrigem} cheio />
                <Dado r="Cargo" v={p.cargoNome || p.funcaoActual} cheio />
                <Dado r="Na Escola desde" v={data(p.dataEntradaEscola)} />
                {!p.ativo && <Dado r="Saiu da Escola" v={data(p.dataSaidaEscola)} />}
              </div>
            </Bloco>
          </div>
        </div>
      )}

      {aba === 'servico' && (
        <Bloco titulo={militar ? 'Militar' : 'Serviço'} icone={militar ? 'fa-shield-alt' : 'fa-briefcase'}>
          <div className="fc-grelha">
            {militar ? <>
              <Dado r="Posto" v={p.postoNome || p.postoExterno} /><Dado r="Ramo" v={p.ramoNome} /><Dado r="Situação (Lei n.º 13/18)" v={p.situacaoNome} /><Dado r="Estado" v={p.estadoNome} />
              <Dado r="Categoria" v={p.categoriaNome} /><Dado r="FPS" v={p.fpsNome} /><Dado r="Quadro especial" v={p.quadroNome} /><Dado r="Especialidade" v={p.especialidade} />
              <Dado r="Anos no posto" v={tempo(p.tempoNoPosto)} /><Dado r="Ingresso nas FAA" v={data(p.dataIngresso)} /><Dado r="Ingresso no QP" v={data(p.dataIngressoQP)} />
              <Dado r="Antiguidade no posto" v={data(p.dataAntiguidadePosto)} /><Dado r="Tempo de serviço" v={tempo(p.tempoServico)} /><Dado r="Local de incorporação" v={p.localIncorporacao} />
            </> : <>
              <Dado r="Categoria" v={p.categoriaCivil} /><Dado r="Carreira" v={p.carreiraNome} /><Dado r="Vínculo" v={p.vinculoCivilNome} /><Dado r="Admissão" v={data(p.dataAdmissao)} />
              <Dado r="Na categoria desde" v={data(p.dataCategoria)} /><Dado r="Tempo de serviço" v={tempo(p.tempoServico)} />
            </>}
            {p.docente && <><Dado r="Tipo de docente" v={p.tipoDocenteNome} /><Dado r="Categoria do docente" v={p.categoriaDocente} /></>}
          </div>
        </Bloco>
      )}

      {aba === 'formacao' && (
        <>
          <Bloco titulo="Habilitações" icone="fa-graduation-cap">
            <div className="fc-grelha"><Dado r="Habilitações literárias" v={p.habilitacaoNome} /><Dado r="Área de formação" v={p.areaFormacao} /><Dado r="Especialidade" v={p.especialidade} /></div>
          </Bloco>
          <Bloco titulo="Cursos" icone="fa-certificate">
            {!p.cursos?.length ? <p className="text-muted mb-0">Sem cursos registados.</p> : (
              <div className="table-responsive"><table className="table table-sm align-middle mb-0">
                <thead><tr><th>Curso</th><th>Tipo</th><th>Local</th><th>Período</th><th>Aproveitamento</th></tr></thead>
                <tbody>{p.cursos.map((c) => <tr key={c.id}><td>{c.nome}</td><td>{c.tipo}</td><td>{c.local}</td><td>{[data(c.inicio), data(c.fim)].filter(Boolean).join(' a ')}</td><td>{[c.aproveitamento, c.classificacao].filter(Boolean).join(' · ')}</td></tr>)}</tbody>
              </table></div>
            )}
          </Bloco>
          {p.anosAcademicos?.length > 0 && (
            <Bloco titulo="Na Escola Superior de Guerra" icone="fa-school">
              <ul className="mb-0">{p.anosAcademicos.map((a, i) => <li key={i}>{a.anoLetivo} — {a.papel === 'docente' ? 'Docente' : 'Estudante'}{a.curso ? ` · ${a.curso}` : ''}</li>)}</ul>
            </Bloco>
          )}
        </>
      )}

      {aba === 'carreira' && (
        <>
          {p.promocao && (
            <Bloco titulo={militar ? 'Promoção' : 'Progressão'} icone="fa-chevron-up">
              <p className="mb-0">{p.promocao.elegivel ? `Em condições de promoção a ${p.promocao.postoPropostoNome ?? ''}.` : 'Ainda não está em condições de promoção.'}</p>
            </Bloco>
          )}
          {p.graduacoes?.length > 0 && (
            <Bloco titulo="Graduações" icone="fa-medal">
              <ul className="mb-0">{p.graduacoes.map((g) => <li key={g.id}>{g.postoNome ?? g.posto} — {[data(g.inicio), data(g.fim)].filter(Boolean).join(' a ')}{g.ativa ? ' (em vigor)' : ''}</li>)}</ul>
            </Bloco>
          )}
          {p.reservaReforma && (
            <Bloco titulo="Reserva e reforma" icone="fa-hourglass-half">
              <div className="fc-grelha">
                <Dado r="Reserva" v={data(p.reservaReforma.reserva?.data)} /><Dado r="Reforma" v={data(p.reservaReforma.reforma?.data)} />
              </div>
            </Bloco>
          )}
        </>
      )}

      {aba === 'biblioteca' && (
        <Bloco titulo="Empréstimos" icone="fa-book">
          {!r.emprestimos.length ? <p className="text-muted mb-0">Nada consta.</p> : (
            <div className="table-responsive"><table className="table table-sm align-middle mb-0">
              <thead><tr><th>Obra</th><th>Exemplar</th><th>Emprestado</th><th>Prazo</th><th>Situação</th></tr></thead>
              <tbody>{r.emprestimos.map((e) => <tr key={e.id}><td>{e.exemplar?.obra?.titulo}</td><td className="font-monospace">{e.exemplar?.codigo}</td><td>{data(e.emprestadoEm)}</td><td>{data(e.prazo)}</td>
                <td>{e.devolvidoEm ? <span className="badge bg-light text-dark border">Devolvido {data(e.devolvidoEm)}</span> : e.emAtraso ? <span className="badge bg-danger">Em atraso</span> : <span className="badge bg-success">Emprestado</span>}</td></tr>)}</tbody>
            </table></div>
          )}
        </Bloco>
      )}
    </>
  )
}
