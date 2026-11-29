/*
  A comparação das pesquisas do sistema: sem acentos nem maiúsculas, cada palavra procurada tem de aparecer, e
  perdoa-se uma letra errada (trocada, a mais ou a menos) nas palavras de 4 letras ou mais.
*/
export const semAcentos = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// iguais com no máximo um erro (uma letra trocada, a mais ou a menos)
export function quaseIgual(a, b) {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
}

// os termos de uma pesquisa (até 6, de 2 letras ou mais)
export const termosDe = (q) => semAcentos(q).split(/\s+/).filter((t) => t.length >= 2).slice(0, 6)

// (texto) => true se todos os termos aparecem no texto
export function comparador(termos) {
  return (texto) => {
    const palavras = semAcentos(texto).split(/[\s,.;:/()-]+/).filter(Boolean)
    const junto = palavras.join(' ')
    return termos.every((t) => junto.includes(t) || (t.length >= 4 && palavras.some((w) => quaseIgual(t, w.slice(0, t.length)) || quaseIgual(t, w))))
  }
}
