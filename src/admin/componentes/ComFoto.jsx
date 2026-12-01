import FotoConta from './FotoConta'

// o nome (e o que vem por baixo) com a fotografia da conta à esquerda, como nas listas do Pessoal
export default function ComFoto({ conta, tamanho = 34, children }) {
  return (
    <div className="d-flex align-items-center gap-2">
      {conta?.id ? <FotoConta id={conta.id} nome={conta.nome} temFoto={conta.temFoto ?? true} tamanho={tamanho} /> : null}
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  )
}
