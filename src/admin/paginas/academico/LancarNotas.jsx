import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api'
import { Aviso, CabecalhoPagina, Carregando, Erro, Painel } from '../../componentes/Ui'
import { useAnoTrabalho } from '../../anoTrabalho'
import { t as tx } from '../../../i18n/linguas'
import PautaAdmin from './PautaAdmin'

/*
  Lançar notas numa só página: à esquerda a turma e as cadeiras dela; à direita a pauta da cadeira escolhida, pronta a
  escrever (Enter desce para o estudante seguinte, como numa folha de cálculo). «Cadeira seguinte» passa à próxima
  sem voltar atrás; se houver notas por guardar, pergunta antes de mudar.
*/
export default function LancarNotas() {
  const { ano } = useAnoTrabalho()
  const [params, setParams] = useSearchParams()
  const turmaId = params.get('turma') ?? ''
  const cadeiraId = params.get('cadeira') ?? ''
  const [turmas, setTurmas] = useState(null)
  const [turmaResp, setTurmaResp] = useState(null) // { id, dados }
  const [cadeiraResp, setCadeiraResp] = useState(null) // { id, dados }
  const [porGuardar, setPorGuardar] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState(null)
  useEffect(() => { api('/academico/turmas').then(setTurmas).catch((e) => setErro(e.message)) }, [])
  useEffect(() => { if (turmaId) api(`/academico/turmas/${turmaId}`).then((t) => setTurmaResp({ id: turmaId, dados: t })).catch((e) => setErro(e.message)) }, [turmaId])
  useEffect(() => { if (cadeiraId) api(`/academico/cadeiras/${cadeiraId}`).then((c) => setCadeiraResp({ id: cadeiraId, dados: c })).catch((e) => setErro(e.message)) }, [cadeiraId])
  if (erro) return <Erro texto={erro} />
  if (!turmas) return <Carregando />
  const turma = turmaResp?.id === turmaId ? turmaResp.dados : null
  const cadeira = cadeiraResp?.id === cadeiraId ? cadeiraResp.dados : null
  const doAno = turmas.filter((t) => !ano || t.anoLetivo === ano).sort((a, b) => a.nome.localeCompare(b.nome))
  const ir = (novo) => {
    if (porGuardar && !window.confirm(tx('Há notas por guardar nesta cadeira. Mudar sem guardar?'))) return
    setPorGuardar(false)
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(novo)) { if (v) p.set(k, v); else p.delete(k) }
    setParams(p)
  }
  const cadeiras = turma?.cadeiras ?? []
  const i = cadeiras.findIndex((c) => String(c.id) === cadeiraId)
  const seguinte = i >= 0 ? cadeiras[i + 1] : null
  return (
    <>
      <CabecalhoPagina titulo={tx('Lançar notas')} subtitulo={tx('ano lectivo {0} — escolha a turma e a cadeira; as notas escrevem-se aqui mesmo', { 0: ano })} migalhas={[{ rotulo: tx('Administração Escolar') }, { rotulo: tx('Lançar notas') }]}>
        <Link to="/academico/pautas" className="btn btn-white"><i className="fa fa-table me-1" />{tx('Pautas (consultar e imprimir)')}</Link>
      </CabecalhoPagina>
      <Aviso aviso={aviso} onFechar={() => setAviso(null)} />
      <div className="row">
        <div className="col-xl-3 col-lg-4">
          <Painel titulo={tx('1. A turma')}>
            <select className="form-select" value={turmaId} onChange={(e) => ir({ turma: e.target.value, cadeira: '' })} aria-label={tx('Turma')}>
              <option value="">{doAno.length ? tx('— escolha a turma —') : tx('Não há turmas neste ano lectivo')}</option>
              {doAno.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </Painel>
          {turmaId && (
            <Painel titulo={tx('2. A cadeira')} corpo={false}>
              {!turma ? <div className="p-3"><Carregando compacta /></div> : cadeiras.length === 0 ? <p className="text-muted small p-3 mb-0">{tx('Esta turma ainda não tem cadeiras.')}</p> : (
                <div className="list-group list-group-flush" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
                  {cadeiras.map((c) => (
                    <button key={c.id} type="button" className={`list-group-item list-group-item-action py-2 ${String(c.id) === cadeiraId ? 'active' : ''}`} onClick={() => ir({ cadeira: String(c.id) })}>
                      <b>{c.codigo}</b> — {c.nome}
                      <div className={`small ${String(c.id) === cadeiraId ? '' : 'text-muted'}`}>{(c.docentes ?? []).map((d) => d.nome).join(', ') || tx('sem docente')}</div>
                    </button>
                  ))}
                </div>
              )}
            </Painel>
          )}
        </div>
        <div className="col-xl-9 col-lg-8">
          {!cadeiraId ? (
            <Painel titulo={tx('3. As notas')}><p className="text-muted mb-0"><i className="fa fa-arrow-left me-2" />{tx('Escolha a turma e a cadeira. A pauta abre aqui: escreva as notas (Enter passa ao estudante seguinte) e carregue em «Guardar pauta».')}</p></Painel>
          ) : !cadeira ? <Carregando /> : (
            <Painel titulo={<>{cadeira.codigo} — {cadeira.nome}<span className="fw-normal opacity-75"> · {cadeira.turma?.nome}</span></>}
              acoes={seguinte && <button type="button" className="btn btn-xs btn-light" onClick={() => ir({ cadeira: String(seguinte.id) })}>{tx('Cadeira seguinte')}: {seguinte.codigo} <i className="fa fa-arrow-right ms-1" /></button>}>
              <PautaAdmin key={cadeira.id} cadeira={cadeira} avisar={setAviso} aoAlterar={setPorGuardar} />
            </Painel>
          )}
        </div>
      </div>
    </>
  )
}
