import { describe, expect, it } from 'vitest'
import { contar, paraDocumento, paraMarcacao } from '../../src/admin/paginas/revista/marcacao'
import { emLinha, partirMarcas } from '../../src/admin/paginas/revista/papel/paginar'

// o editor do artigo (como o Word) e a marcação que a montagem do número lê
describe('o texto da revista: editor ⇄ marcação', () => {
  const texto = 'Um parágrafo com **negrito** e *itálico*.\n\n## Um subtítulo\n\n> Uma citação em destaque.\n\n![A legenda](img:imagem1.jpg)\n\nO fim.'
  it('ida e volta sem perder nada', () => {
    const doc = paraDocumento(texto)
    expect(doc.content.map((b) => b.type)).toEqual(['paragraph', 'heading', 'blockquote', 'figura', 'paragraph'])
    expect(doc.content[0].content.find((n) => n.text === 'negrito').marks).toEqual([{ type: 'bold' }])
    expect(paraMarcacao(doc)).toBe(texto)
  })
  it('na página: negrito e itálico; um parágrafo partido não deixa marcas abertas', () => {
    expect(emLinha('a **b** e *c* <d>')).toBe('a <strong>b</strong> e <em>c</em> &lt;d&gt;')
    expect(partirMarcas('a **b c', 'd** e')).toEqual(['a **b c**', '**d** e'])
    expect(partirMarcas('a *b', 'c* d')).toEqual(['a *b*', '*c* d'])
  })
  it('conta as palavras sem as marcas nem as figuras', () => {
    expect(contar(texto).palavras).toBe(14)
  })
})
