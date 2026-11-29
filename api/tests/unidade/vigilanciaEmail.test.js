import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ServicoMonitorizacao } from '../../src/aplicacao/monitorizacao.js'

// a vigilância da Cibersegurança manda por e-mail os alertas sérios, sem repetir o mesmo antes de 6 horas
describe('alertas da vigilância por e-mail', () => {
  it('só os críticos e altos; o mesmo alerta não se repete em 6 horas', async () => {
    const enviados = []
    const m = new ServicoMonitorizacao({ config: {}, seguranca: { emailAlerta: 'seguranca@esg.ao', correio: { real: true, enviar: async (x) => enviados.push(x) } } })
    const alertas = [
      { nivel: 'critico', sistema: 'Gestão Escolar', texto: 'não responde' },
      { nivel: 'alto', sistema: 'Biblioteca', texto: 'a cópia de segurança automática falhou (sem espaço)' },
      { nivel: 'medio', sistema: 'Site', texto: 'processador a 95 %' },
    ]
    const t0 = Date.parse('2026-11-30T08:00:00Z')
    assert.equal(await m.avisarPorEmail(alertas, t0), 2)
    assert.match(enviados[0].texto, /Gestão Escolar: não responde/)
    assert.ok(!enviados[0].texto.includes('processador'))
    assert.equal(await m.avisarPorEmail(alertas, t0 + 3_600_000), 0)
    assert.equal(await m.avisarPorEmail(alertas, t0 + 7 * 3_600_000), 2)
  })

  it('sem e-mail configurado, não envia', async () => {
    const m = new ServicoMonitorizacao({ config: {}, seguranca: { emailAlerta: '', correio: { real: true, enviar: async () => { throw new Error('não devia') } } } })
    assert.equal(await m.avisarPorEmail([{ nivel: 'critico', sistema: 'X', texto: 'y' }]), 0)
  })
})
