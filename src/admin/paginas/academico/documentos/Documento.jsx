import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Brasao from '../../../../assets/emblema-faa.png'
import { assinantesDaEscola, completarAssinante } from './csv'
import { t as tx } from '../../../../i18n/linguas'
import { useAnoTrabalho } from '../../../anoTrabalho'
import { descarregarWord } from './exportarWord'

/*
  Moldura dos documentos oficiais da Administração Escolar (pautas, listas, histórico, certificado):
  cabeçalho institucional, título, conteúdo, assinaturas e data. A barra de ações não sai na impressão.
  paisagem: imprime na horizontal (tabelas largas).
  anoLetivo: o ano do documento — num ano fechado só se consultam os dados e se imprimem os documentos (não se muda nada).
  aprovado: { cargo, nome, posto } — «APROVADO» no canto superior esquerdo, para o Comandante assinar (como nos mapas
  do Pessoal). assinaturas: textos ou { cargo, nome, posto } (o nome e o posto vão por baixo da linha).
  orgao: a linha do órgão por baixo da Escola (por omissão, a Repartição de Administração Escolar; a Biblioteca usa a sua).
*/
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const dataPorExtenso = (d = new Date()) => `Luanda, aos ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`
const Assinante = ({ a }) => (
  <>
    <div className="of-assinante-cargo">{a.cargo}</div>
    <div className="of-linha" />
    {a.nome && <div className="of-assinante-nome">{a.nome}</div>}
    {a.posto && <div className="of-assinante-posto">{a.posto}</div>}
  </>
)

function Documento({ titulo, subtitulo, voltar, acoes, paisagem = false, aprovado = null, assinaturas = [], children, rodape = true, anoLetivo = '', orgao = 'Direcção de Ensino — Repartição de Administração Escolar' }) {
  const { anos } = useAnoTrabalho()
  const folha = useRef(null)
  const [aGerar, setAGerar] = useState(false)
  const word = async () => {
    if (!folha.current) return
    setAGerar(true)
    try { await descarregarWord(folha.current, [titulo, subtitulo].filter((x) => typeof x === 'string').join(' ').slice(0, 90), { paisagem }) } finally { setAGerar(false) }
  }
  const [quem, setQuem] = useState(null)
  useEffect(() => { let vivo = true; assinantesDaEscola().then((q) => { if (vivo) setQuem(q) }); return () => { vivo = false } }, [])
  // «APROVADO» do Comandante: aprovado = true (ou o cargo) fica com quem o ocupa hoje
  const visto = aprovado === true ? completarAssinante('O COMANDANTE DA ESG', quem) : typeof aprovado === 'string' ? completarAssinante(aprovado, quem) : aprovado
  const quemAssina = assinaturas.map((a) => completarAssinante(a, quem))
  const fechado = Boolean(anoLetivo) && Boolean(anos.find((a) => a.id === anoLetivo)?.fechado)
  // folha na horizontal só enquanto este documento está aberto
  useEffect(() => {
    if (!paisagem) return undefined
    const estilo = document.createElement('style')
    estilo.textContent = '@media print { @page { size: A4 landscape; margin: 10mm; } }'
    document.head.appendChild(estilo)
    return () => estilo.remove()
  }, [paisagem])
  return (
    <div className="of-pagina">
      <div className="of-acoes d-flex flex-wrap gap-2 mb-3">
        {voltar && <Link to={voltar} className="btn btn-white"><i className="fa fa-arrow-left me-1" />{tx('Voltar')}</Link>}
        <div className="ms-auto d-flex flex-wrap gap-2 align-items-center">
          {acoes}
          {fechado && <span className="badge bg-dark p-2" title={tx('Só se consultam os dados e se imprimem os documentos')}><i className="fa fa-lock me-1" />{tx('Ano lectivo fechado')}</span>}
          <button type="button" className="btn btn-white" disabled={aGerar} onClick={word} title={tx('Descarrega o documento para abrir e editar no Microsoft Word')}><i className={`fa ${aGerar ? 'fa-spinner fa-spin' : 'fa-file-word'} me-1 text-primary`} />{tx('Descarregar Word')}</button>
          <button type="button" className="btn btn-theme" onClick={() => window.print()}><i className="fa fa-print me-1" />{tx('Imprimir / guardar em PDF')}</button>
        </div>
      </div>
      {/* documento oficial: fica sempre em português */}
      <article ref={folha} translate="no" className={`of-folha ${paisagem ? 'of-folha-larga' : ''}`}>
        {/* «Aprovado» do Comandante à esquerda e o cabeçalho ao centro, lado a lado (nunca um por cima do outro) */}
        <div className={visto ? 'of-topo' : ''}>
          {visto && (
            <div className="of-aprovado">
              <div className="of-aprovado-titulo">Aprovado</div>
              <Assinante a={visto} />
            </div>
          )}
          {/* o cabeçalho como no Pessoal: o emblema ao centro e a cadeia hierárquica */}
          <header className="of-cabecalho">
            <img src={Brasao} alt="" />
            <div>República de Angola</div>
            <div>Forças Armadas Angolanas</div>
            <div className="of-escola">Escola Superior de Guerra</div>
            <div className="of-repar">{orgao}</div>
          </header>
          {visto && <div aria-hidden="true" />}
        </div>
        <h1 className="of-titulo">{titulo}</h1>
        {subtitulo && <div className="of-subtitulo">{subtitulo}</div>}
        {children}
        {rodape && <div className="of-rodape">{dataPorExtenso()}</div>}
        {quemAssina.length > 0 && (
          <div className="of-assinaturas">
            {quemAssina.map((a) => <div key={a.cargo} className="of-assinatura"><Assinante a={a} /></div>)}
          </div>
        )}
      </article>
    </div>
  )
}

export default Documento
