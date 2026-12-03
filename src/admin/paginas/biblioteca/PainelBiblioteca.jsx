import { BarrasClicaveis, CartaoNumero } from '../../componentes/PainelCartoes'
import { Painel } from '../../componentes/Ui'
import { t as tx } from '../../../i18n/linguas'

/*
  O painel da biblioteca, por cima do catálogo: cada número é clicável e abre a lista correspondente (o catálogo já
  filtrado, os empréstimos, as ofertas, os leitores, os relatórios). As barras (por tipo, idioma e forma de
  aquisição) abrem o catálogo com esse filtro. Com um filtro escolhido, as barras recolhem-se (fica a lista).
*/
const CORES = ['bg-teal', 'bg-blue', 'bg-indigo', 'bg-purple', 'bg-orange', 'bg-pink', 'bg-dark', 'bg-green', 'bg-cyan']

export default function PainelBiblioteca({ r, comFiltro }) {
  const cartoes = [
    ['fa-book', tx('Obras'), r.obras, '/biblioteca', tx('Todas as obras do catálogo')],
    ['fa-barcode', tx('Exemplares'), r.exemplares, '/biblioteca/relatorios-imprimir?tipo=estantes', tx('Os exemplares por estante e prateleira')],
    ['fa-book-open', tx('Só na estante'), r.fisicas, '/biblioteca?suporte=fisico', tx('Obras em papel, sem versão digital')],
    ['fa-file-pdf', tx('Digitais'), r.digitais, '/biblioteca?suporte=digital', tx('Obras com versão digital')],
    ['fa-hand-holding', tx('Emprestados'), r.ativos, '/biblioteca/emprestimos', tx('Exemplares fora da biblioteca')],
    ['fa-clock', tx('Em atraso'), r.atrasados, '/biblioteca/emprestimos?estado=atrasados', tx('Empréstimos fora do prazo'), r.atrasados > 0],
    ['fa-bookmark', tx('Reservas'), r.reservas, '/biblioteca/emprestimos?estado=reservas', tx('Reservas por atender'), r.reservas > 0],
    ['fa-exchange-alt', tx('Empréstimos do mês'), r.emprestimosMes, '/biblioteca/relatorios-imprimir?tipo=emprestimos', tx('Empréstimos feitos este mês')],
    ['fa-map-marker-alt', tx('Sem lugar na estante'), r.semLugar, '/biblioteca?semLugar=1', tx('Exemplares que ainda não estão arrumados numa prateleira'), r.semLugar > 0],
    ['fa-band-aid', tx('Danificados'), r.danificados, '/biblioteca?estado=danificado', tx('Obras com exemplares danificados'), r.danificados > 0],
    ['fa-question-circle', tx('Perdidos'), r.perdidos, '/biblioteca?estado=perdido', tx('Obras com exemplares perdidos'), r.perdidos > 0],
    ['fa-trash-alt', tx('Para abate'), r.perdidos + r.danificados + r.abatidos, '/biblioteca/relatorios-imprimir?tipo=abate', tx('Proposta de abate ao Comandante')],
    ['fa-gift', tx('Ofertas recebidas'), r.doacoes, '/biblioteca/ofertas', tx('Acervos oferecidos à Escola')],
    ['fa-hands-helping', tx('Obras oferecidas'), r.ofertas, '/biblioteca?aquisicao=oferta', tx('Obras que entraram por oferta')],
    ['fa-star', tx('Novas este mês'), r.novasMes, '/biblioteca/relatorios-imprimir?tipo=aquisicoes', tx('Obras registadas este mês')],
    ['fa-id-card', tx('Leitores'), r.leitores, '/biblioteca/leitores', tx('Leitores da biblioteca')],
  ]
  const barras = (obj, nomes, filtro) => Object.entries(obj ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ chave: k || 'vazio', nome: nomes?.[k] ?? (k || tx('Não indicado')), valor: v, para: `/biblioteca?${filtro}=${encodeURIComponent(k)}` }))
  return (
    <>
      <div className="row">
        {/* os cartões como os do Sistema de Pessoal (Color Admin «widget-stats»): cada um com a sua cor; em alerta, vermelho */}
        {cartoes.map(([icone, titulo, valor, para, dica, alerta], i) => <CartaoNumero key={titulo} cor={alerta ? 'bg-red' : CORES[i % CORES.length]} icone={icone} titulo={titulo} valor={valor ?? 0} extra={dica} para={para} />)}
      </div>
      {!comFiltro && (
        <div className="row">
          <div className="col-xl-4"><Painel titulo={tx('Obras por tipo')}><BarrasClicaveis linhas={barras(r.porTipo, r.tipos, 'tipo')} vazio={tx('O catálogo está vazio.')} /></Painel></div>
          <div className="col-xl-4"><Painel titulo={tx('Obras por idioma')}><BarrasClicaveis linhas={barras(r.porIdioma, r.idiomas, 'idioma')} vazio={tx('O catálogo está vazio.')} /></Painel></div>
          <div className="col-xl-4"><Painel titulo={tx('Como entraram as obras')}><BarrasClicaveis linhas={barras(r.porAquisicao, r.aquisicoes, 'aquisicao')} vazio={tx('O catálogo está vazio.')} /></Painel></div>
        </div>
      )}
    </>
  )
}
