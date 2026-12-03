import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FaBookOpen, FaDownload, FaGavel, FaGlobe, FaPaperPlane, FaUserSecret } from 'react-icons/fa'
import { pedirRevista } from '../../conteudo/revista'
import Emblema from '../../assets/emblema-faa.png'
import CabecalhoEditorial from '../../components/CabecalhoEditorial/CabecalhoEditorial'
import { TituloSeccao } from '../../components/Corporativo/Corporativo'
import AvisoLingua from '../../components/AvisoLingua/AvisoLingua'
import CapaPdf from '../../leitor/CapaPdf'
import { useConteudo } from '../../conteudo/contexto'
import { formatarMesAno as mesAno } from '../../utils/datas'
import { linguaAtual, outraLingua, t } from '../../i18n/linguas'
import ed from '../../styles/editorial.module.css'
import styles from './Revista.module.css'

const LINGUAS_NOMES = { pt: 'Português', ru: 'Русский', en: 'English', es: 'Español', fr: 'Français' }
const PERIODICIDADE = { mensal: 'Mensal', trimestral: 'Trimestral', quadrimestral: 'Quadrimestral', semestral: 'Semestral', anual: 'Anual' }

/*
  A Revista da Escola (edição Angola — Rússia): o número mais recente em destaque, a estante com todos os números,
  as secções da revista (vêm do Sistema da Revista: o que a redacção muda lá aparece aqui), como se publica (envio,
  avaliação às cegas, decisão dos directores, publicação) e o convite aos autores.
*/
function Revista() {
  const { revistas = [] } = useConteudo()
  const [info, setInfo] = useState(null)
  useEffect(() => { pedirRevista('/info').then(setInfo).catch(() => setInfo(null)) }, [])
  const lingua = linguaAtual()
  const nomeDe = (n) => n?.[lingua] || n?.pt || ''
  const outra = outraLingua('Edição Angola — Rússia', 'Издание Ангола — Россия')
  const recente = revistas.find((r) => r.destaque) || revistas[0]
  const outras = revistas.filter((r) => r !== recente)

  return (
    <main className={ed.pagina}>
      <CabecalhoEditorial
        migalhas={[{ label: t('Revista') }]}
        sobretitulo={<>{t('Edição Angola — Rússia')} · <span lang={outra.lang}>{outra.texto}</span></>}
        titulo={t('Revista da Escola Superior de Guerra')}
        entrada={t('Estratégia, segurança e defesa, pelo corpo docente e pelos oficiais-alunos. Todos os números podem ser lidos aqui, gratuitamente e sem registo.')}
      >
        <dl className={styles.numeros}>
          <div><dt>{t('Números')}</dt><dd>{revistas.length}</dd></div>
          <div><dt>{t('Artigos')}</dt><dd>{revistas.reduce((n, r) => n + (r.sumario || []).filter((s) => !/^editorial/i.test(s.titulo)).length, 0)}</dd></div>
          <div><dt>{t('Línguas')}</dt><dd>{info?.linguas?.length ?? 5}</dd></div>
        </dl>
      </CabecalhoEditorial>

      {!recente && (
        <section className={`contentor ${styles.destaque}`} aria-label={t('Número mais recente')}>
          <div className={`${styles.capaGrande} ${styles.capaEspera}`} aria-hidden="true">
            <img src={Emblema} alt="" />
            <span className={styles.capaEsperaNome}>{t('Revista da Escola Superior de Guerra')}</span>
            <span className={styles.capaEsperaEd}>{t('Edição Angola — Rússia')}</span>
            <span className={styles.capaEsperaN}>{t('N.º 1 · em preparação')}</span>
          </div>
          <div className={styles.destaqueTexto}>
            <span className={styles.rotulo}>{t('Em preparação')}</span>
            <h2>{t('O primeiro número está a ser preparado')}</h2>
            <p className={styles.resumo}>{t('A redacção da Escola Superior de Guerra e os parceiros russos estão a reunir os textos do primeiro número. Os artigos são avaliados às cegas e cada número sai em português e em russo, e também em inglês, espanhol e francês.')}</p>
            <div className={styles.acoes}>
              <Link to="/Revista/enviar" className={ed.botao}><FaPaperPlane aria-hidden="true" /> {t('Enviar um texto')}</Link>
              <Link to="/Revista/acompanhar" className={styles.secundario}>{t('Acompanhar um envio')}</Link>
            </div>
          </div>
        </section>
      )}

      {recente && (
        <section className={`contentor ${styles.destaque}`} aria-label={t('Número mais recente')}>
          <Link to={`/Revista/${recente.slug}`} className={styles.capaGrande} aria-label={t('Ler {numero}', { numero: recente.numero })}>
            <CapaPdf capa={recente.capa} pdf={recente.pdf} className={styles.capaImagem} />
          </Link>
          <div className={styles.destaqueTexto}>
            <span className={styles.rotulo}>{t('Número mais recente')}</span>
            <p className={styles.edicao}>{recente.numero} · {mesAno(recente.data)}</p>
            <h2>{recente.titulo}</h2>
            <AvisoLingua item={recente} />
            {recente.resumo && <p className={styles.resumo}>{recente.resumo}</p>}
            {recente.sumario?.length > 0 && (
              <ol className={styles.sumario} aria-label={t('Sumário')}>
                {recente.sumario.map((s) => (
                  <li key={`${s.pagina}-${s.titulo}`}>
                    <Link to={`/Revista/${recente.slug}${s.pagina ? `?pagina=${s.pagina}` : ''}`}>
                      <span className={styles.pagina}>{String(s.pagina || '').padStart(2, '0')}</span>
                      <span><strong>{s.titulo}</strong>{s.autor && <em>{s.autor}</em>}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
            <div className={styles.acoes}>
              <Link to={`/Revista/${recente.slug}`} className={ed.botao}><FaBookOpen aria-hidden="true" /> {t('Ler agora')}</Link>
              {recente.pdf && <a href={recente.pdf} download className={styles.secundario}><FaDownload aria-hidden="true" /> {t('Descarregar PDF')}</a>}
            </div>
          </div>
        </section>
      )}

      {outras.length > 0 && (
        <section className={`contentor ${styles.bloco}`}>
          <TituloSeccao rotulo={t('Arquivo')} titulo={t('Todos os números')} />
          <ul className={styles.estante}>
            {outras.map((r) => (
              <li key={r.slug}>
                <Link to={`/Revista/${r.slug}`} className={styles.numero}>
                  <span className={styles.capaPequena}><CapaPdf capa={r.capa} pdf={r.pdf} className={styles.capaImagem} /></span>
                  <span className={styles.edicao}>{r.numero} · {mesAno(r.data)}</span>
                  <strong>{r.titulo}</strong>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(info?.seccoes ?? []).length > 0 && (
        <section className={`contentor ${styles.bloco}`}>
          <TituloSeccao rotulo={t('A revista')} titulo={t('As secções')} texto={t('Cada número organiza-se nestas secções. A redacção cria-as e muda-as no Sistema da Revista.')} />
          <ul className={styles.seccoes}>
            {info.seccoes.map((x) => (
              <li key={x.id} style={{ '--cor': x.cor }}>
                <strong>{nomeDe(x.nome)}</strong>
                {lingua !== 'ru' && x.nome?.ru && <span lang="ru">{x.nome.ru}</span>}
                {lingua === 'ru' && x.nome?.pt && <span lang="pt">{x.nome.pt}</span>}
                <small>{x.tipos?.length ? x.tipos.map((k) => t(info.tipos?.[k] ?? k)).join(' · ') : t('todos os tipos de texto')}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`contentor ${styles.bloco}`}>
        <TituloSeccao rotulo={t('Avaliação por pares')} titulo={t('Como publicamos')} />
        <ol className={styles.circuito}>
          <li><FaPaperPlane aria-hidden="true" /><strong>{t('Envio')}</strong><span>{t('A instituição envia o texto no site, com o resumo e os autores, e recebe um código para o acompanhar.')}</span></li>
          <li><FaUserSecret aria-hidden="true" /><strong>{t('Avaliação às cegas')}</strong><span>{t('Dois avaliadores científicos lêem o texto sem saberem quem o escreveu e dão o seu parecer.')}</span></li>
          <li><FaGavel aria-hidden="true" /><strong>{t('Decisão dos directores')}</strong><span>{t('Os directores da Escola e da cooperação russa aprovam, pedem correcções ou recusam.')}</span></li>
          <li><FaGlobe aria-hidden="true" /><strong>{t('Publicação')}</strong><span>{t('O texto entra num número, em várias línguas, para ler aqui e descarregar em PDF.')}</span></li>
        </ol>
        <dl className={styles.ficha}>
          <div><dt>{t('Línguas')}</dt><dd>{(info?.linguas ?? ['pt', 'ru', 'en', 'es', 'fr']).map((l) => LINGUAS_NOMES[l] ?? l).join(' · ')}</dd></div>
          {info?.periodicidade && <div><dt>{t('Periodicidade')}</dt><dd>{t(PERIODICIDADE[info.periodicidade] ?? info.periodicidade)}</dd></div>}
          {info?.issn && <div><dt>ISSN</dt><dd>{info.issn}</dd></div>}
          <div><dt>{t('Acesso')}</dt><dd>{t('Livre e gratuito')}</dd></div>
        </dl>
      </section>

      <section className={`contentor ${styles.bloco}`}>
        <div className={styles.autores}>
          <div>
            <TituloSeccao rotulo={t('Para autores')} titulo={t('Publicar na Revista')} />
            <p>{t('A Revista aceita textos originais de instituições militares e civis — artigos, entrevistas, recensões e outras peças — em português, russo, inglês, espanhol ou francês. Cada artigo é avaliado às cegas e decidido pela direcção da revista.')}</p>
          </div>
          <div className={styles.acoes}>
            <Link to="/Revista/enviar" className={ed.botao}>{t('Enviar um texto')}</Link>
            <Link to="/Revista/acompanhar" className={ed.botaoContorno}>{t('Acompanhar um envio')}</Link>
          </div>
        </div>
      </section>
    </main>
  )
}

export default Revista
