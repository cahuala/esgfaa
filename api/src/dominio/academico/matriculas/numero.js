/*
  O número de matrícula: dado pela Administração Escolar ao matricular, pelo formato que a Escola escolher (fica
  na configuração). Peças do formato:
    {ANO}     o 1.º ano do ano lectivo (2026)          {ANOS}   o ano lectivo (2026-2027)
    {SIGLA}   a sigla do curso (CSCD)                  {EDICAO} a edição do curso (32)
    {SEQ}     o número de ordem na turma, com 3 algarismos (001); {SEQ4} com 4 (0001)
  Padrão: «{SIGLA}{EDICAO}/{ANO}-{SEQ}» → CSCD32/2026-001. A sigla e a edição vêm do curso (do site ou do Pessoal);
  sem elas, tiram-se do nome da turma («32.º Curso Superior de Comando e Direcção» → 32 e CSCD).
*/
export const FORMATO_PADRAO = '{SIGLA}{EDICAO}/{ANO}-{SEQ}'
export const PECAS = ['{ANO}', '{ANOS}', '{SIGLA}', '{EDICAO}', '{SEQ}', '{SEQ4}']

const MENORES = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'a', 'o'])
// «Curso Superior de Comando e Direcção» → CSCD (as iniciais das palavras que contam)
export function siglaDoNome(nome) {
  const palavras = String(nome ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^\s*\d+\s*\.?\s*[ºª°]?\s*/, '').split(/[^A-Za-z]+/).filter((w) => w && !MENORES.has(w.toLowerCase()))
  return palavras.map((w) => w[0].toUpperCase()).join('').slice(0, 8)
}
// «32.º Curso…» → 32
export const edicaoDoNome = (nome) => /^\s*(\d{1,3})\s*\.?\s*[ºª°]?/.exec(String(nome ?? ''))?.[1] ?? ''

export function validarFormato(f) {
  const t = String(f ?? '').trim()
  if (!t || t.length > 60) return 'O formato tem de ter até 60 caracteres.'
  if (!/\{SEQ4?\}/.test(t)) return 'O formato tem de ter o número de ordem ({SEQ} ou {SEQ4}), para não haver números repetidos.'
  const desconhecidas = (t.match(/\{[^}]*\}/g) ?? []).filter((p) => !PECAS.includes(p))
  if (desconhecidas.length) return `Peças desconhecidas: ${desconhecidas.join(', ')} (pode usar ${PECAS.join(' ')}).`
  return null
}

export function gerarNumero(formato, { anoLetivo, sigla, edicao, seq }) {
  const ano = String(anoLetivo ?? '').slice(0, 4)
  return String(formato || FORMATO_PADRAO)
    .replaceAll('{ANOS}', String(anoLetivo ?? '').replace('/', '-'))
    .replaceAll('{ANO}', ano)
    .replaceAll('{SIGLA}', String(sigla ?? '').toUpperCase())
    .replaceAll('{EDICAO}', String(edicao ?? '').replace(/[^\dA-Za-z]/g, ''))
    .replaceAll('{SEQ4}', String(seq).padStart(4, '0'))
    .replaceAll('{SEQ}', String(seq).padStart(3, '0'))
}
