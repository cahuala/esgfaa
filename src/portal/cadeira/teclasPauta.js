// na pauta, Enter passa à nota do estudante seguinte (a mesma coluna, a linha de baixo), como numa folha de cálculo
export function enterDesce(e) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  const { col, lin } = e.currentTarget.dataset
  const prox = document.querySelector(`input[data-col="${col}"][data-lin="${Number(lin) + 1}"]`)
  if (prox) { prox.focus(); prox.select?.() }
}
