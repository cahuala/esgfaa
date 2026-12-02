import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../../api'
import { CabecalhoPagina, Carregando, Erro, Painel } from '../../../componentes/Ui'
import { useAnoTrabalho } from '../../../anoTrabalho'
import { t as tx } from '../../../../i18n/linguas'

/*
  Certificados e diplomas: todas as turmas do ano lectivo (o do menu, ou outro, para a 2.ª via) e, em cada uma,
  quantos concluíram, quantos já estão prontos a imprimir, quantos faltam emitir e quantos ainda não concluíram.
  Um clique abre a turma (onde «Emitir e descarregar todos» faz o resto).
*/
export default function Certificados() {
  const { ano: anoTrabalho, anos } = useAnoTrabalho()
  const [anoEscolhido, setAno] = useState(null)
  const ano = anoEscolhido ?? anoTrabalho
  const [resp, setResp] = useState(null) // { ano, linhas }
  const [erro, setErro] = useState('')
  useEffect(() => {
    if (!ano) return
    api('/academico/turmas').then(async (ts) => {
      const doAno = ts.filter((t) => t.anoLetivo === ano).sort((a, b) => a.nome.localeCompare(b.nome))
      const linhas = await Promise.all(doAno.map(async (t) => {
        const c = await api(`/academico/turmas/${t.id}/certificados`).catch(() => null)
        const n = (e) => (c?.estudantes ?? []).filter((x) => x.estado === e).length
        return { turma: t, total: c?.estudantes?.length ?? 0, aprovados: n('aprovado'), porEmitir: n('por pedir') + n('recusado'), pendentes: n('pendente'), naoConcluiram: n('nao concluido'), erro: !c }
      }))
      setResp({ ano, linhas })
    }).catch((e) => setErro(e.message))
  }, [ano])
  if (erro) return <Erro texto={erro} />
  const linhas = resp?.ano === ano ? resp.linhas : null
  return (
    <>
      <CabecalhoPagina titulo={tx('Certificados e diplomas')} subtitulo={tx('ano lectivo {0} — escolha a turma', { 0: ano })} migalhas={[{ rotulo: tx('Administração Escolar') }, { rotulo: tx('Certificados e diplomas') }]}>
        <select className="form-select w-auto" value={ano} onChange={(e) => setAno(e.target.value)} aria-label={tx('Ano lectivo')}>
          {anos.map((a) => <option key={a.id} value={a.id}>{a.id}{a.atual ? ` (${tx('actual')})` : ''}</option>)}
        </select>
      </CabecalhoPagina>
      <div className="alert alert-light border small"><i className="fa fa-info-circle me-1" />{tx('Para os anos anteriores (2.ª via), escolha o ano em cima. Na turma, «Emitir e descarregar todos» emite os certificados e os diplomas de quem concluiu e gera um só PDF.')}</div>
      <Painel titulo={tx('Turmas')} corpo={false}>
        {!linhas ? <Carregando /> : linhas.length === 0 ? <p className="text-muted p-3 mb-0">{tx('Não há turmas neste ano lectivo.')}</p> : (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead><tr><th>{tx('Turma')}</th><th className="text-center">{tx('Estudantes')}</th><th className="text-center">{tx('Prontos a imprimir')}</th><th className="text-center">{tx('Por emitir')}</th><th className="text-center">{tx('À espera do Comandante')}</th><th className="text-center">{tx('Não concluíram')}</th><th /></tr></thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.turma.id}>
                    <td className="fw-bold">{l.turma.nome}</td>
                    <td className="text-center">{l.total}</td>
                    <td className="text-center">{l.aprovados ? <span className="badge bg-success">{l.aprovados}</span> : 0}</td>
                    <td className="text-center">{l.porEmitir ? <span className="badge bg-warning text-dark">{l.porEmitir}</span> : 0}</td>
                    <td className="text-center">{l.pendentes ? <span className="badge bg-info text-dark">{l.pendentes}</span> : 0}</td>
                    <td className="text-center">{l.naoConcluiram ? <span className="badge bg-secondary">{l.naoConcluiram}</span> : 0}</td>
                    <td className="text-end text-nowrap">
                      <Link to={`/academico/turmas/${l.turma.id}/pauta-final`} className="btn btn-xs btn-white me-1" title={tx('Pauta final (médias)')}><i className="fa fa-file-alt" /></Link>
                      <Link to={`/academico/documentos/turma/${l.turma.id}/diplomas`} className="btn btn-xs btn-theme"><i className="fa fa-award me-1" />{tx('Abrir')}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Painel>
    </>
  )
}
