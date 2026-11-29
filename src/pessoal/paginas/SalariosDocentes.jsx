import { useState } from 'react'
import { api } from '../api'
import { useDados } from '../useDados'
import { useSessao } from '../sessao'
import { Cabecalho, Carregando, Erro, Painel } from '../componentes/Ui'

/*
  O salário dos docentes, para as declarações: os oficiais pelo posto e pela categoria de docente (todos os Coronéis
  Assistentes estagiários têm o mesmo), os civis pela categoria. Vai-se preenchendo sozinho ao tirar as declarações
  (a primeira vez pergunta-se); aqui vê-se o que falta e corrige-se. Cada valor grava-se ao sair da caixa.
*/
const kz = (v) => (v ? Number(v).toLocaleString('pt-PT') : '')

export default function SalariosDocentes() {
  const { ref, avisar } = useSessao()
  const { dados: t, erro, recarregar } = useDados('/definicoes/salarios-docentes')
  const [edicao, setEdicao] = useState({})
  if (erro) return <Erro texto={erro} aoRepetir={recarregar} />
  if (!t || !ref) return <Carregando />
  const categorias = [...(ref.categoriasDocente ?? []), ...(ref.categoriasDocenteContratado ?? [])]
  const postos = (ref.postos?.EXE ?? []).filter((p) => String(p.categoria).startsWith('oficial'))
  const valorM = (c, p) => t.militar?.[c]?.[p]
  const total = categorias.length * postos.length + categorias.length
  const feitos = categorias.reduce((n, c) => n + postos.filter((p) => valorM(c, p.id)).length + (t.civil?.[c] ? 1 : 0), 0)

  async function guardar(chave, corpo, valorTexto) {
    const v = String(valorTexto).trim() === '' ? null : Number(String(valorTexto).replace(/\s/g, '').replace(',', '.'))
    if (v !== null && !(v > 0)) { avisar('Escreva o salário em kwanzas.', 'erro'); return }
    try {
      await api('/definicoes/salarios-docentes', { metodo: 'PUT', corpo: { ...corpo, valor: v } })
      setEdicao((e) => { const { [chave]: _, ...r } = e; void _; return r })
      recarregar()
    } catch (e) { avisar(e.message, 'erro') }
  }
  const celula = (chave, atual, corpo) => (
    <input className={`form-control form-control-sm text-end ${atual ? '' : 'border-warning'}`} style={{ minWidth: 110 }} inputMode="decimal" aria-label={chave}
      value={edicao[chave] ?? kz(atual)} placeholder="—"
      onChange={(e) => setEdicao({ ...edicao, [chave]: e.target.value })}
      onBlur={() => { if (edicao[chave] !== undefined) guardar(chave, corpo, edicao[chave]) }} />
  )

  return (
    <>
      <Cabecalho titulo="Salário dos docentes" subtitulo="o que vai nas declarações dos professores: oficiais pelo posto e pela categoria, civis pela categoria" migalhas={[['Salários'], ['Salário dos docentes']]} />
      <div className="alert alert-light border small">
        <i className="fa fa-info-circle me-2" />Preenche-se sozinho ao tirar as declarações: da primeira vez para cada posto e categoria, o sistema pergunta o salário e guarda-o para todos os iguais.
        Preenchidos: <b>{feitos} de {total}</b>. As caixas a amarelo ainda não têm valor.
      </div>
      <Painel titulo="Oficiais (posto × categoria de docente)" icone="fa-user-tie" corpo={false}>
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead><tr><th>Posto</th>{categorias.map((c) => <th key={c} className="text-end small">{c}</th>)}</tr></thead>
            <tbody>{postos.map((p) => (
              <tr key={p.id}><td className="fw-bold text-nowrap">{p.nome}</td>{categorias.map((c) => <td key={c}>{celula(`m:${c}:${p.id}`, valorM(c, p.id), { tipo: 'militar', categoria: c, posto: p.id })}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      </Painel>
      {t.historico?.length > 0 && (
        <Painel titulo="Histórico das mudanças" icone="fa-history" corpo={false}>
          <div className="table-responsive" style={{ maxHeight: 260, overflowY: 'auto' }}>
            <table className="table table-sm mb-0"><thead><tr><th>Desde</th><th>Docentes</th><th className="text-end">Salário (KZ)</th><th>Por</th></tr></thead>
              <tbody>{t.historico.slice(0, 100).map((h, i) => <tr key={i}><td>{new Date(`${h.desde}T12:00:00`).toLocaleDateString('pt-PT')}</td><td>{h.tipo === 'militar' ? `${postos.find((p) => p.id === h.posto)?.nome ?? h.posto} · ` : 'Civis · '}{h.categoria}</td><td className="text-end">{h.valor ? kz(h.valor) : 'retirado'}</td><td className="small text-muted">{h.por}</td></tr>)}</tbody>
            </table>
          </div>
        </Painel>
      )}
      <Painel titulo="Civis (categoria de docente)" icone="fa-user" corpo={false}>
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead><tr>{categorias.map((c) => <th key={c} className="text-end small">{c}</th>)}</tr></thead>
            <tbody><tr>{categorias.map((c) => <td key={c}>{celula(`c:${c}`, t.civil?.[c], { tipo: 'civil', categoria: c })}</td>)}</tr></tbody>
          </table>
        </div>
      </Painel>
    </>
  )
}
