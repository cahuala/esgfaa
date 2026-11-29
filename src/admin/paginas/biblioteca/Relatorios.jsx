import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api'
import { CabecalhoPagina, Carregando, Erro, Painel } from '../../componentes/Ui'
import { BarrasClicaveis, CartaoNumero } from '../../componentes/PainelCartoes'
import { nomeTipo } from './comum'
import { t as tx } from '../../../i18n/linguas'

const DIAS = [tx('Domingo'), tx('Segunda'), tx('Terça'), tx('Quarta'), tx('Quinta'), tx('Sexta'), tx('Sábado')]
// a data local (AAAA-MM-DD), sem passar por UTC (em Luanda, o dia 1 às 00h ainda é o dia anterior em UTC)
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/*
  Relatórios da biblioteca num período: empréstimos (por mês, por tipo de leitor, as obras mais emprestadas, as
  devoluções com atraso), as salas de leitura (entradas por sala, por dia da semana e por hora, as obras mais lidas
  lá dentro, o tempo médio) e o acervo. Cada barra leva à página do que representa.
*/
export default function Relatorios() {
  const hoje = new Date()
  const [de, setDe] = useState(iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)))
  const [ate, setAte] = useState(iso(hoje))
  const [r, setR] = useState(null)
  const [erro, setErro] = useState('')
  const carregar = useCallback(() => api(`/biblioteca/relatorio?de=${de}&ate=${ate}`).then((x) => { setErro(''); setR(x) }).catch((e) => setErro(e.message)), [de, ate])
  useEffect(() => { carregar() }, [carregar])
  const barras = (obj, para, rotulo = (k) => k) => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ chave: k, nome: rotulo(k), valor: v, para }))
  return (
    <>
      <CabecalhoPagina titulo={tx('Relatórios da biblioteca')} subtitulo={tx('empréstimos, salas de leitura e acervo')} migalhas={[{ rotulo: tx('Biblioteca'), para: '/biblioteca' }, { rotulo: tx('Relatórios') }]}>
        <div className="d-flex gap-2 align-items-end">
          <div><label className="form-label small mb-0" htmlFor="r-de">{tx('De')}</label><input id="r-de" type="date" className="form-control form-control-sm" value={de} onChange={(e) => setDe(e.target.value)} /></div>
          <div><label className="form-label small mb-0" htmlFor="r-ate">{tx('Até')}</label><input id="r-ate" type="date" className="form-control form-control-sm" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
          <button type="button" className="btn btn-sm btn-white" onClick={() => window.print()}><i className="fa fa-print me-1" />{tx('Imprimir')}</button>
        </div>
      </CabecalhoPagina>
      {erro && <Erro texto={erro} onRepetir={carregar} />}
      {!r && !erro ? <Carregando /> : r && (
        <>
          <div className="row">
            <CartaoNumero cor="esg-w-vermelho" icone="fa-hand-holding" titulo={tx('EMPRÉSTIMOS')} valor={r.emprestimos.total} extra={tx('{0} com atraso na devolução', { 0: r.emprestimos.devolvidosComAtraso })} para="/biblioteca/emprestimos?estado=historico" />
            <CartaoNumero cor="esg-w-preto" icone="fa-door-open" titulo={tx('ENTRADAS NAS SALAS')} valor={r.salas.visitas} extra={r.salas.horasMedias ? tx('{0} h em média', { 0: String(r.salas.horasMedias).replace('.', ',') }) : tx('Salas de leitura')} para="/biblioteca/salas" />
            <CartaoNumero cor="esg-w-dourado" icone="fa-book-open" titulo={tx('LIVROS LIDOS NAS SALAS')} valor={r.salas.consultas} extra={tx('Salas de leitura')} para="/biblioteca/salas" />
            <CartaoNumero cor="esg-w-cinza" icone="fa-book" titulo={tx('ACERVO')} valor={r.acervo.obras} extra={tx('{0} exemplares · {1} lugares', { 0: r.acervo.exemplares, 1: r.acervo.lugares })} para="/biblioteca" />
          </div>
          <div className="row">
            <div className="col-xl-6"><Painel titulo={tx('Obras mais emprestadas')}><BarrasClicaveis vazio={tx('Sem empréstimos no período.')} linhas={r.emprestimos.maisEmprestadas.map((o) => ({ chave: o.id, nome: o.titulo, valor: o.vezes, para: `/biblioteca/obras/${o.id}`, detalhe: o.autores.join('; ') }))} /></Painel></div>
            <div className="col-xl-6"><Painel titulo={tx('Obras mais lidas nas salas')}><BarrasClicaveis vazio={tx('Sem leituras nas salas no período.')} linhas={r.salas.maisConsultadas.map((o) => ({ chave: o.id, nome: o.titulo, valor: o.vezes, para: `/biblioteca/obras/${o.id}`, detalhe: o.autores.join('; ') }))} /></Painel></div>
            <div className="col-xl-4"><Painel titulo={tx('Empréstimos por tipo de leitor')}><BarrasClicaveis linhas={barras(r.emprestimos.porTipoLeitor, '/biblioteca/emprestimos?estado=historico', nomeTipo)} /></Painel></div>
            <div className="col-xl-4"><Painel titulo={tx('Entradas por tipo de leitor')}><BarrasClicaveis linhas={barras(r.salas.porTipoLeitor, '/biblioteca/salas', nomeTipo)} /></Painel></div>
            <div className="col-xl-4"><Painel titulo={tx('Entradas por sala')}><BarrasClicaveis linhas={barras(r.salas.porSala, '/biblioteca/salas')} /></Painel></div>
            <div className="col-xl-6"><Painel titulo={tx('Entradas por dia da semana')}><BarrasClicaveis linhas={[1, 2, 3, 4, 5, 6, 0].map((k) => ({ chave: k, nome: DIAS[k], valor: r.salas.porDiaSemana[k] ?? 0, para: '/biblioteca/salas' }))} /></Painel></div>
            <div className="col-xl-6"><Painel titulo={tx('Entradas por hora')}><BarrasClicaveis linhas={Object.keys(r.salas.porHora).map(Number).sort((a, b) => a - b).map((h) => ({ chave: h, nome: `${String(h).padStart(2, '0')}h`, valor: r.salas.porHora[h], para: '/biblioteca/salas' }))} vazio={tx('Sem entradas no período.')} /></Painel></div>
            <div className="col-xl-6"><Painel titulo={tx('Empréstimos por mês')}><BarrasClicaveis linhas={Object.entries(r.emprestimos.porMes).sort().map(([m, v]) => ({ chave: m, nome: m, valor: v, para: '/biblioteca/emprestimos?estado=historico' }))} vazio={tx('Sem empréstimos no período.')} /></Painel></div>
            <div className="col-xl-6"><Painel titulo={tx('Novos no período')}>
              <ul className="mb-0"><li>{tx('{0} obra(s) e {1} exemplar(es) no catálogo', { 0: r.novos.obras, 1: r.novos.exemplares })}</li><li>{tx('{0} leitor(es) da biblioteca registado(s)', { 0: r.novos.leitores })}</li><li>{tx('Leitores da biblioteca activos')}: {Object.entries(r.acervo.leitores).map(([k, v]) => `${nomeTipo(k)} ${v}`).join(' · ') || '0'}</li></ul>
            </Painel></div>
          </div>
        </>
      )}
    </>
  )
}
