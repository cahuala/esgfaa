import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ServicoComandante } from '../../src/aplicacao/comandante.js'

/*
  O Sistema do Comandante vê de tempos a tempos o que espera por ele e avisa no telemóvel só os assuntos novos (a
  primeira volta toma nota do que já lá estava; um sistema que não responde não faz repetir os avisos).
*/
describe('o Sistema do Comandante avisa os assuntos novos', () => {
  it('só os novos, uma vez; um sistema calado não repete os avisos', async () => {
    let itens = [{ colecao: 'paginas', id: 'sobre', titulo: 'Sobre a Escola' }]
    let falha = false
    const buscar = async (url) => {
      if (falha && url.includes(':3003')) return { ok: false, status: 503, json: async () => ({ erro: 'parado' }) }
      return { ok: true, status: 200, json: async () => ({ itens: url.includes(':3003') ? itens : [] }) }
    }
    const enviados = []
    const s = new ServicoComandante({
      paginas: { ler: async () => ({ site: { api: 'http://127.0.0.1:3003' }, escolar: { api: 'http://127.0.0.1:3001' } }) },
      config: { sistema: 'comandante', chaveIntegracaoPessoal: 'chave-de-teste-com-mais-de-32-caracteres!!' },
      buscar, relogio: { agora: () => new Date() },
      avisos: { enviarAparelhos: async (ids, carga) => { enviados.push({ ids, ...carga }); return ids.length } },
      contas: { listar: async () => [{ id: 7, ativo: true, papel: 'comandante' }, { id: 8, ativo: true, papel: 'redator' }] },
    })
    assert.deepEqual(await s.vigiar(), { novos: 0 }) // a primeira volta só toma nota
    itens = [...itens, { colecao: 'noticias', id: '12', titulo: 'Abertura do ano lectivo' }]
    assert.deepEqual(await s.vigiar(), { novos: 1 })
    assert.deepEqual(enviados, [{ ids: [7], titulo: 'Novo assunto por decidir', texto: 'Gestão do Site: Abertura do ano lectivo', ligacao: '/decidir' }])
    falha = true
    assert.deepEqual(await s.vigiar(), { novos: 0 })
    falha = false
    assert.deepEqual(await s.vigiar(), { novos: 0 }) // voltou a responder: o que lá estava não volta a avisar
    assert.equal(enviados.length, 1)
  })
})
