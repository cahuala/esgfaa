import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../../api'
import { Carregando, Erro } from '../../componentes/Ui'
import Emblema from '../../../assets/emblema-faa.png'
import { t as tx } from '../../../i18n/linguas'
import { ESTADOS, LINGUAS, PARECERES, resumoHtml } from './comum'
import './folhas.css'

/*
  As folhas da Revista (para imprimir ou guardar em PDF), com o cabeçalho da revista em português e russo:
    a folha de rosto de um texto (os dados, os autores, o resumo, o percurso na redacção);
    a carta ao autor com a decisão da direcção;
    a folha de avaliação do avaliador (às cegas: sem os autores nem a instituição), com os critérios.
*/
const data = (v) => (v ? new Date(v).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' }) : '')
const dataCurta = (v) => (v ? new Date(v).toLocaleDateString('pt-PT') : '')

function Folha({ titulo, tituloRu, voltar, children, rodape }) {
  // as regras de impressão da folha só valem enquanto ela está no ecrã
  useEffect(() => { document.body.classList.add('rvf-a-imprimir'); return () => document.body.classList.remove('rvf-a-imprimir') }, [])
  return (
    <div className="rvf-pagina">
      <div className="rvf-acoes">
        <Link to={voltar} className="btn btn-white"><i className="fa fa-arrow-left me-1" />{tx('Voltar')}</Link>
        <button type="button" className="btn btn-theme ms-auto" onClick={() => window.print()}><i className="fa fa-print me-1" />{tx('Imprimir / guardar em PDF')}</button>
      </div>
      <article className="rvf-folha" translate="no">
        <header className="rvf-cabeca">
          <img src={Emblema} alt="" />
          <div className="rvf-cabeca-nome">
            <b>Revista da Escola Superior de Guerra</b>
            <span lang="ru">Журнал Высшей военной школы</span>
            <small>Edição Angola — Rússia · Издание Ангола — Россия</small>
          </div>
          <div className="rvf-cabeca-lado">Estratégia · Segurança · Defesa<br /><span lang="ru">Стратегия · Безопасность · Оборона</span></div>
        </header>
        <div className="rvf-faixa"><i /><i /><i /></div>
        <h1 className="rvf-titulo">{titulo}<span lang="ru">{tituloRu}</span></h1>
        {children}
        <footer className="rvf-rodape">{rodape ?? <>Revista da Escola Superior de Guerra · Luanda, {data(new Date())}</>}</footer>
      </article>
    </div>
  )
}

const Linha = ({ r, ru, children }) => <tr><th>{r}<span lang="ru">{ru}</span></th><td>{children}</td></tr>

export function FolhaRosto() {
  const { id } = useParams()
  const [t, setT] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api(`/revista/textos/${id}`).then(setT).catch((e) => setErro(e.message)) }, [id])
  if (erro) return <Erro texto={erro} />
  if (!t) return <Carregando />
  return (
    <Folha titulo="Folha de rosto do texto" tituloRu="Титульный лист" voltar={`/revista/textos/${t.id}`}>
      <div className="rvf-codigo">{t.codigo}</div>
      <h2 className="rvf-texto-titulo">{t.titulo}</h2>
      <table className="rvf-dados">
        <tbody>
          <Linha r="Tipo" ru="Тип">{t.tipoNome}</Linha>
          <Linha r="Secção" ru="Раздел">{t.seccao?.nome?.pt ?? '—'}{t.seccao?.nome?.ru && <span lang="ru"> · {t.seccao.nome.ru}</span>}</Linha>
          <Linha r="Língua" ru="Язык">{LINGUAS[t.lingua] ?? t.lingua}</Linha>
          <Linha r="Instituição" ru="Учреждение">{t.instituicao || '—'}</Linha>
          <Linha r="Autores" ru="Авторы">{(t.autores ?? []).map((a, i) => <div key={i}>{i + 1}. <b>{a.nome}</b>{a.instituicao && ` — ${a.instituicao}`}{a.email && ` · ${a.email}`}{a.orcid && ` · ORCID ${a.orcid}`}</div>)}</Linha>
          <Linha r="Contacto" ru="Контакт">{t.contactoNome} · {t.contactoEmail}</Linha>
          <Linha r="Recebido" ru="Получено">{data(t.criadoEm)} · {t.origem === 'sistema' ? 'pelo site da Escola' : t.origem === 'email' ? 'por e-mail' : 'entregue em mão'}</Linha>
          <Linha r="Estado" ru="Статус">{ESTADOS[t.estado]?.[0] ?? t.estadoNome}{t.ronda > 1 ? ` · versão ${t.ronda}` : ''}</Linha>
          <Linha r="Palavras-chave" ru="Ключевые слова">{t.palavras || '—'}</Linha>
        </tbody>
      </table>
      <h3 className="rvf-seccao">Resumo <span lang="ru">Аннотация</span></h3>
      {resumoHtml(t.resumo) ? <div className="rvf-resumo" dangerouslySetInnerHTML={resumoHtml(t.resumo)} /> : <p className="rvf-resumo">{t.resumo || '—'}</p>}
      <h3 className="rvf-seccao">Percurso na redacção <span lang="ru">Редакционный процесс</span></h3>
      <table className="rvf-grade">
        <thead><tr><th>Data</th><th>Etapa</th><th>Quem</th><th>Resultado</th></tr></thead>
        <tbody>
          <tr><td>{dataCurta(t.criadoEm)}</td><td>Recebido</td><td>{t.contactoNome}</td><td>{t.codigo}</td></tr>
          {(t.avaliacoes ?? []).map((a) => <tr key={`a${a.id}`}><td>{dataCurta(a.entregueEm ?? a.pedidaEm)}</td><td>Avaliação (ronda {a.ronda})</td><td>{a.avaliador}</td><td>{a.estado === 'entregue' ? PARECERES[a.parecer] : a.estado === 'recusou' ? 'Recusou avaliar' : `Até ${dataCurta(a.prazo)}`}</td></tr>)}
          {(t.decisoes ?? []).map((x) => <tr key={`d${x.id}`}><td>{dataCurta(x.em)}</td><td>Decisão (ronda {x.ronda})</td><td>{x.nome}</td><td>{({ aprovar: 'Aprovou', correcoes: 'Pediu correcções', recusar: 'Recusou' })[x.decisao]}{x.motivo && ` — ${x.motivo}`}</td></tr>)}
        </tbody>
      </table>
    </Folha>
  )
}

export function CartaDecisao() {
  const { id } = useParams()
  const [t, setT] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api(`/revista/textos/${id}`).then(setT).catch((e) => setErro(e.message)) }, [id])
  if (erro) return <Erro texto={erro} />
  if (!t) return <Carregando />
  const motivos = (t.decisoes ?? []).filter((x) => x.ronda === t.ronda && x.motivo).map((x) => x.motivo)
  const comentarios = (t.avaliacoes ?? []).filter((a) => a.ronda === t.ronda && a.estado === 'entregue' && a.paraAutor).map((a) => a.paraAutor)
  const TXT = {
    aceite: ['tem o prazer de lhe comunicar que o texto foi aceite para publicação na Revista.', 'Seguir-se-ão a revisão editorial, a tradução e a paginação; será contactado(a) para as provas.'],
    correcoes: ['comunica que o texto poderá ser aceite depois das correcções indicadas abaixo.', 'Envie a versão corrigida pela página «Acompanhar um envio» no site da Escola, com o código e o seu e-mail.'],
    recusada: ['lamenta comunicar que o texto não foi aceite para publicação.', 'Agradecemos o interesse e esperamos novos contributos da sua instituição.'],
  }[t.estado] ?? ['informa que o texto está em apreciação.', 'Será informado(a) da decisão logo que esteja tomada.']
  return (
    <Folha titulo="Comunicação da decisão" tituloRu="Уведомление о решении" voltar={`/revista/textos/${t.id}`}>
      <div className="rvf-destinatario">
        <div>Ex.mo(a) Senhor(a)</div>
        <b>{t.contactoNome}</b>
        <div>{t.instituicao}</div>
        <div>{t.contactoEmail}</div>
      </div>
      <p className="rvf-assunto"><b>Assunto:</b> «{t.titulo}» ({t.codigo})</p>
      <p className="rvf-carta">A Direcção da Revista da Escola Superior de Guerra {TXT[0]}</p>
      {motivos.length > 0 && <><h3 className="rvf-seccao">Observações da Direcção</h3><ul className="rvf-carta">{motivos.map((m, i) => <li key={i}>{m}</li>)}</ul></>}
      {comentarios.length > 0 && <><h3 className="rvf-seccao">Comentários dos avaliadores (anónimos)</h3>{comentarios.map((c, i) => <p key={i} className="rvf-carta"><b>Avaliador {i + 1}:</b> {c}</p>)}</>}
      <p className="rvf-carta">{TXT[1]}</p>
      <p className="rvf-carta">Com os melhores cumprimentos,</p>
      <div className="rvf-assinatura"><div className="rvf-linha" />A Direcção da Revista<span lang="ru">Редакция журнала</span></div>
    </Folha>
  )
}

const CRITERIOS = [
  ['Originalidade e interesse do tema', 'Оригинальность и актуальность'], ['Rigor e método', 'Научная строгость и методология'],
  ['Estrutura e clareza', 'Структура и ясность изложения'], ['Fontes e bibliografia', 'Источники и библиография'],
  ['Relevância para a defesa e a segurança', 'Значимость для обороны и безопасности'],
]
export function FolhaAvaliacao() {
  const { id } = useParams()
  const [a, setA] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => { api(`/revista/avaliacoes/${id}`).then(setA).catch((e) => setErro(e.message)) }, [id])
  if (erro) return <Erro texto={erro} />
  if (!a) return <Carregando />
  const t = a.texto
  return (
    <Folha titulo="Folha de avaliação científica" tituloRu="Лист научного рецензирования" voltar={`/revista/avaliacoes/${a.id}`} rodape={<>Avaliação às cegas: o avaliador não conhece os autores, e os autores não conhecem o avaliador. · Ronda {a.ronda}{a.prazo ? ` · Prazo: ${dataCurta(a.prazo)}` : ''}</>}>
      <div className="rvf-codigo">{t.codigo} · versão {t.versao}</div>
      <h2 className="rvf-texto-titulo">{t.titulo}</h2>
      <table className="rvf-dados"><tbody>
        <Linha r="Tipo" ru="Тип">{t.tipo}</Linha>
        <Linha r="Secção" ru="Раздел">{t.seccao || '—'}</Linha>
        <Linha r="Língua" ru="Язык">{LINGUAS[t.lingua] ?? t.lingua}</Linha>
        <Linha r="Palavras-chave" ru="Ключевые слова">{t.palavras || '—'}</Linha>
      </tbody></table>
      <h3 className="rvf-seccao">Critérios <span lang="ru">Критерии</span></h3>
      <table className="rvf-grade rvf-criterios">
        <thead><tr><th>Critério</th><th>Insuficiente</th><th>Suficiente</th><th>Bom</th><th>Muito bom</th></tr></thead>
        <tbody>{CRITERIOS.map(([c, ru]) => <tr key={c}><td>{c}<span lang="ru">{ru}</span></td><td>☐</td><td>☐</td><td>☐</td><td>☐</td></tr>)}</tbody>
      </table>
      <h3 className="rvf-seccao">Parecer <span lang="ru">Заключение</span></h3>
      <div className="rvf-opcoes">{Object.entries(PARECERES).map(([k, v]) => <span key={k}>{a.parecer === k ? '☒' : '☐'} {v}</span>)}</div>
      <h3 className="rvf-seccao">Comentários para o autor <span lang="ru">Комментарии для автора</span></h3>
      <div className="rvf-caixa">{a.paraAutor}</div>
      <h3 className="rvf-seccao">Comentários só para a Direcção <span lang="ru">Только для редакции</span></h3>
      <div className="rvf-caixa">{a.paraEditor}</div>
      <div className="rvf-assinatura"><div className="rvf-linha" />O Avaliador<span lang="ru">Рецензент</span></div>
    </Folha>
  )
}
