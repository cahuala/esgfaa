import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { LINGUAS } from '../../src/i18n/linguas'
import { dicionarioDe } from '../../src/i18n/dicionarios'

// o russo é só da Revista (edição Angola — Rússia): as páginas da revista no site e o Sistema da Revista
describe('a Revista em russo', () => {
  it('o russo existe, marcado como só da Revista', () => {
    expect(LINGUAS.find((l) => l.codigo === 'ru')).toMatchObject({ curto: 'RU', soRevista: true })
  })
  it('todos os textos das páginas da Revista têm tradução em russo', () => {
    const ru = dicionarioDe('ru')
    const re = /\bt[x]?\(\s*'((?:\\.|[^'])*?)'/g
    const faltam = []
    for (const d of ['src/pages/Revista', 'src/admin/paginas/revista']) {
      for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.jsx'))) {
        const s = fs.readFileSync(`${d}/${f}`, 'utf8')
        for (const m of s.matchAll(re)) if (/\p{L}/u.test(m[1]) && !ru[m[1].replace(/\\'/g, "'")]) faltam.push(`${f}: ${m[1]}`)
      }
    }
    expect(faltam).toEqual([])
  })
})
