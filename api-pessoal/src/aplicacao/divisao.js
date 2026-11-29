import fs from 'node:fs'
import { invalido } from '../erros.js'
import { exigir } from './sessao.js'

/*
  A divisão administrativa de Angola (21 províncias, os municípios e as comunas, da divisão de 2024) para as fichas:
  a naturalidade e a morada escolhem-se da lista (com a hipótese de escrever outro nome). A lista vem com o sistema
  (divisaoAdministrativa.json, tirada de https://angolaprovinciasapi.ao/api/v2/provinces), por isso funciona sem
  internet; com internet, «Actualizar» vai buscar a versão nova à API e guarda-a (a do sistema fica de reserva).
*/
const SNAPSHOT = JSON.parse(fs.readFileSync(new URL('../dominio/pessoal/divisaoAdministrativa.json', import.meta.url), 'utf8'))
export const URL_API = 'https://angolaprovinciasapi.ao/api/v2/provinces'

// da resposta da API para o formato guardado (só os nomes); recusa o que não parecer a divisão de Angola
export function converterApi(json, hoje = new Date()) {
  const d = Array.isArray(json?.data) ? json.data : []
  const provincias = d.map((p) => ({
    nome: String(p?.name ?? '').trim(), capital: String(p?.capital?.name ?? '').trim(),
    municipios: (Array.isArray(p?.municipalities) ? p.municipalities : []).map((m) => ({ nome: String(m?.name ?? '').trim(), comunas: (Array.isArray(m?.communes) ? m.communes : []).map((c) => String(c?.name ?? '').trim()).filter(Boolean) })).filter((m) => m.nome),
  })).filter((p) => p.nome && p.municipios.length)
  if (provincias.length < 18 || provincias.length > 30) throw invalido('A resposta da API não tem as províncias de Angola: fica a lista guardada.')
  return { fonte: URL_API, obtidoEm: hoje.toISOString().slice(0, 10), provincias: provincias.sort((a, b) => a.nome.localeCompare(b.nome, 'pt')) }
}

export class ServicoDivisao {
  constructor({ bd, auditoria, buscar = fetch, agora = () => new Date() }) {
    Object.assign(this, { bd, auditoria, buscar, agora })
  }

  // a lista em uso: a actualizada da API (se houver) ou a que vem com o sistema
  async lista() {
    const d = await this.bd.definicao.findUnique({ where: { chave: 'divisao-administrativa' } })
    return d?.valor?.provincias?.length ? d.valor : SNAPSHOT
  }

  async actualizar(u) {
    exigir(u, 'administrar')
    let json
    try {
      const r = await this.buscar(URL_API, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/json' } })
      if (!r.ok) throw new Error(`respondeu ${r.status}`)
      json = await r.json()
    } catch (e) {
      const atual = await this.lista()
      throw invalido(`Sem ligação à API das províncias (${e.message}). Continua a lista guardada, de ${atual.obtidoEm}.`)
    }
    const nova = converterApi(json, this.agora())
    await this.bd.definicao.upsert({ where: { chave: 'divisao-administrativa' }, create: { chave: 'divisao-administrativa', valor: nova }, update: { valor: nova } })
    const n = nova.provincias.reduce((s, p) => s + p.municipios.length, 0)
    await this.auditoria.registar(u, 'divisao_administrativa', `${nova.provincias.length} províncias, ${n} municípios`)
    return nova
  }
}
