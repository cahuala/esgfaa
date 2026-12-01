import { useEffect, useState } from 'react'
import { api } from '../../api'
import { Carregando } from '../../componentes/Ui'

/*
  A ficha completa do docente (da Escola ou de fora, também de quem leccionou nos anos anteriores): a Administração
  Escolar completa e actualiza os contactos, a morada, o BI, a filiação, a formação e os dados bancários (IBAN).
  Lê-se e grava-se no Sistema de Pessoal — só ele guarda os dados pessoais; quem alterou fica lá registado.
  A identificação militar, o vínculo, a unidade e o cargo mudam-se no Pessoal.
*/
const GRUPOS = [
  ['Identificação', 'fa-id-card', [['nomeGuerra', 'Nome de guerra'], ['numeroAgente', 'N.º de agente (civis)'], ['postoExterno', 'Posto (Polícia / estrangeiro)'], ['genero', 'Género', 'genero'], ['dataNascimento', 'Data de nascimento', 'data'], ['estadoCivil', 'Estado civil', 'estadoCivil'], ['naturalidade', 'Naturalidade'], ['provincia', 'Província'], ['nacionalidade', 'Nacionalidade'], ['paisNascimento', 'País de nascimento'], ['grupoSanguineo', 'Grupo sanguíneo', 'sangue']]],
  ['Bilhete de identidade e filiação', 'fa-address-card', [['bi', 'N.º do BI'], ['biEmitidoEm', 'Emitido em', 'data'], ['biValidade', 'Válido até', 'data'], ['biLocalEmissao', 'Local de emissão'], ['pai', 'Nome do pai', 'cheio'], ['mae', 'Nome da mãe', 'cheio']]],
  ['Contactos e morada', 'fa-address-book', [['telefone', 'Telefone'], ['telefoneAlternativo', 'Telefone alternativo'], ['emailPessoal', 'E-mail pessoal'], ['morada', 'Morada', 'cheio'], ['provinciaMorada', 'Província (morada)'], ['municipio', 'Município'], ['comuna', 'Comuna'], ['bairro', 'Bairro'], ['rua', 'Rua'], ['casa', 'Casa n.º'], ['caixaPostal', 'Caixa postal']]],
  ['Formação e docência', 'fa-graduation-cap', [['habilitacao', 'Habilitações literárias', 'habilitacao'], ['areaFormacao', 'Área de formação'], ['especialidade', 'Especialidade'], ['funcaoActual', 'Função / cargo que exerce (colaborador: lá fora)', 'cheio'], ['unidadeOrigem', 'Instituição / unidade de origem', 'cheio'], ['tipoDocente', 'Tipo de docente', 'tipoDocente'], ['categoriaDocente', 'Categoria do docente', 'categoria']]],
  ['Dados bancários e segurança social', 'fa-university', [['banco', 'Banco'], ['iban', 'IBAN', 'cheio'], ['numeroConta', 'N.º da conta'], ['inss', 'N.º do INSS']]],
]
const SANGUE = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

export default function FichaCompletaDocente({ contaId, pode }) {
  const [f, setF] = useState(null)
  const [v, setV] = useState({})
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [aGravar, setAGravar] = useState(false)
  useEffect(() => { api(`/academico/contas/${contaId}/ficha-docente`).then((r) => { setF(r); setV(r.campos) }).catch((e) => setErro(e.message)) }, [contaId])
  if (erro && !f) return <div className="alert alert-warning">{erro}</div>
  if (!f) return <Carregando />
  const mudados = Object.keys(v).filter((k) => (v[k] ?? '') !== (f.campos[k] ?? ''))
  async function gravar(ev) {
    ev.preventDefault()
    setAGravar(true); setErro(''); setOk('')
    try {
      const r = await api(`/academico/contas/${contaId}/ficha-docente`, { metodo: 'PUT', corpo: Object.fromEntries(mudados.map((k) => [k, v[k] ?? ''])) })
      setF(r); setV(r.campos); setOk('Ficha gravada no Sistema de Pessoal.')
    } catch (e) { setErro(e.message) } finally { setAGravar(false) }
  }
  const campo = ([k, rotulo, tipo]) => {
    const comum = { id: `fd-${k}`, className: 'form-control form-control-sm', value: v[k] ?? '', disabled: !pode, onChange: (e) => setV({ ...v, [k]: e.target.value }) }
    const opcoes = tipo === 'genero' ? [['M', 'Masculino'], ['F', 'Feminino']]
      : tipo === 'estadoCivil' ? Object.entries(f.opcoes?.estadosCivis ?? {})
        : tipo === 'habilitacao' ? Object.entries(f.opcoes?.habilitacoes ?? {})
          : tipo === 'tipoDocente' ? [['efectivo', 'Efectivo (da Escola)'], ['colaborador', 'Colaborador (de fora)']]
            : tipo === 'categoria' ? (f.opcoes?.categoriasDocente ?? []).map((x) => [x, x])
              : tipo === 'sangue' ? SANGUE.map((x) => [x, x]) : null
    return (
      <div key={k} className={tipo === 'cheio' ? 'col-12' : 'col-md-4 col-sm-6'}>
        <label className="form-label small fw-bold mb-1" htmlFor={`fd-${k}`}>{rotulo}</label>
        {opcoes ? <select {...comum} className="form-select form-select-sm"><option value="">—</option>{opcoes.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>
          : <input {...comum} type={tipo === 'data' ? 'date' : 'text'} />}
      </div>
    )
  }
  return (
    <form onSubmit={gravar}>
      <div className="alert alert-light border small d-flex gap-2 align-items-start">
        <i className="fa fa-shield-alt mt-1" />
        <div>{f.daEscola ? 'Docente da Escola' : 'Docente colaborador (de fora da Escola)'}{f.anos?.length ? ` · leccionou em ${f.anos.join(', ')}` : ''}{f.ativo ? '' : ' · já saiu'}. O que gravar aqui fica no Sistema de Pessoal (só ele guarda os dados pessoais), com o seu nome registado. O posto, o NIP, a unidade e o cargo mudam-se no Pessoal.</div>
      </div>
      {erro && <div className="alert alert-danger py-2">{erro}</div>}
      {ok && <div className="alert alert-success py-2">{ok}</div>}
      {GRUPOS.map(([titulo, icone, campos]) => (
        <div key={titulo} className="fc-bloco">
          <div className="fc-bloco-t"><i className={`fa ${icone} me-2`} />{titulo}</div>
          <div className="fc-bloco-c"><div className="row g-2">{campos.map(campo)}</div></div>
        </div>
      ))}
      {pode && <div className="d-flex gap-2 align-items-center no-print"><button type="submit" className="btn btn-theme" disabled={!mudados.length || aGravar}><i className={`fa ${aGravar ? 'fa-spinner fa-spin' : 'fa-save'} me-1`} />Gravar no Sistema de Pessoal</button>{mudados.length > 0 && <span className="small text-warning fw-bold">{mudados.length} campo(s) alterado(s) por gravar</span>}</div>}
    </form>
  )
}
