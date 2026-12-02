import { invalido } from '../erros.js'
import { exigir } from './sessao.js'
import { COMPONENTES, FORMAS_SERVICO_TABELA, PERCENTAGENS, REPRESENTACAO_QP, VENCIMENTO_BASE, chavePosto, tabelaSalarial } from '../dominio/pessoal/tabelaSalarial.js'
import { CARREIRAS_CIVIS, chaveClasse, remuneracaoDaCategoria, remuneracaoDaClasse } from '../dominio/pessoal/civis.js'

/*
  Tabela salarial dos militares (como no SIGP): em cada posto e forma de serviço altera-se o vencimento base e, se for preciso,
  a condição militar, a representação e o comando/chefia (vazio = calculado). O alterado fica nas
  definições («tabela-salarial»).
*/
export class ServicoTabelaSalarial {
  constructor({ bd, auditoria }) {
    Object.assign(this, { bd, auditoria })
  }

  async bases(chave = 'tabela-salarial') {
    return (await this.bd.definicao.findUnique({ where: { chave } }))?.valor ?? {}
  }
  basesCivis() { return this.bases('tabela-salarial-civis') }
  basesClasses() { return this.bases('tabela-salarial-civis-categorias') }

  // a remuneração de um civil: pela sua categoria (a da folha salarial)
  async remuneracaoCivil(p) {
    return remuneracaoDaClasse(p.categoriaCivil, p.carreiraCivil, await this.basesClasses(), await this.basesCivis())
  }

  /*
    Tabela salarial dos civis por CATEGORIA (como nas folhas salariais): uma linha por categoria, agrupadas pela
    carreira — as categorias das carreiras e as que estão nas fichas —, com quantas pessoas a têm.
  */
  async verCategorias(u) {
    exigir(u, 'ver')
    const classes = await this.basesClasses()
    const basesCarreira = await this.basesCivis()
    const fichas = await this.bd.pessoa.groupBy({ by: ['carreiraCivil', 'categoriaCivil'], where: { tipo: 'civil', ativo: true, categoriaCivil: { not: null } }, _count: true })
    const linhas = new Map()
    const juntar = (carreira, nome, pessoas = 0) => {
      const k = chaveClasse(nome)
      if (!k) return
      const l = linhas.get(k) ?? { chave: k, nome: String(nome).trim(), carreira: carreira ?? '', pessoas: 0 }
      l.pessoas += pessoas
      if (!l.carreira && carreira) l.carreira = carreira
      linhas.set(k, l)
    }
    for (const [k, c] of Object.entries(CARREIRAS_CIVIS)) if (!c.esg) c.categorias.forEach((n) => juntar(k, n))
    for (const f of fichas) if (!CARREIRAS_CIVIS[f.carreiraCivil]?.esg) juntar(f.carreiraCivil, f.categoriaCivil, f._count)
    for (const [k, v] of Object.entries(classes)) if (!linhas.has(k)) juntar(v.carreira ?? '', v.nome ?? k)
    const ordem = (l) => CARREIRAS_CIVIS[l.carreira]?.categorias.findIndex((n) => chaveClasse(n) === l.chave) ?? 99
    return [...linhas.values()]
      .map((l) => ({ ...l, carreiraNome: CARREIRAS_CIVIS[l.carreira]?.nome ?? 'Outras categorias', nivel: CARREIRAS_CIVIS[l.carreira]?.nivel ?? 9, ...(remuneracaoDaClasse(l.nome, l.carreira, classes, basesCarreira) ?? { vencimentoBase: null }), definida: Boolean(classes[l.chave]?.base) }))
      .sort((a, b) => a.nivel - b.nivel || a.carreiraNome.localeCompare(b.carreiraNome, 'pt') || ordem(a) - ordem(b) || a.nome.localeCompare(b.nome, 'pt'))
  }

  // valores: { base, subsidioAlimentacao?, subsidioTransporte? } (base null = volta a valer o da carreira)
  async alterarCategoria(u, nome, valores) {
    exigir(u, 'administrar')
    const k = chaveClasse(nome)
    if (!k) throw invalido('Categoria desconhecida.')
    const todas = { ...(await this.basesClasses()) }
    if (valores.base === null) delete todas[k]
    else todas[k] = { ...(todas[k] ?? {}), nome: String(nome).trim(), ...(valores.carreira ? { carreira: valores.carreira } : {}), ...Object.fromEntries(['base', 'subsidioAlimentacao', 'subsidioTransporte'].filter((x) => valores[x] !== undefined && valores[x] !== null).map((x) => [x, Math.round(Number(valores[x]) * 100) / 100])) }
    await this.bd.definicao.upsert({ where: { chave: 'tabela-salarial-civis-categorias' }, create: { chave: 'tabela-salarial-civis-categorias', valor: todas }, update: { valor: todas } })
    await this.auditoria.registar(u, 'alterar_tabela_salarial_categoria', `${nome}: ${valores.base ?? 'pela carreira'}`)
  }

  /*
    Carregar a tabela a partir da folha salarial (as linhas: categoria, vencimento base e subsídios — o vencimento
    base de cada categoria é o que mais se repete em quem a tem). simular: só mostra o que mudaria.
  */
  async carregarCategorias(u, linhas, simular = true) {
    exigir(u, 'administrar')
    const porCat = new Map()
    for (const l of linhas ?? []) {
      const k = chaveClasse(l.categoria)
      const base = Number(l.base)
      if (!k || !(base > 0)) continue
      const x = porCat.get(k) ?? { nome: String(l.categoria).trim(), bases: [], alim: [], transp: [] }
      x.bases.push(Math.round(base * 100) / 100)
      if (Number(l.subsidioAlimentacao) > 0) x.alim.push(Number(l.subsidioAlimentacao))
      if (Number(l.subsidioTransporte) > 0) x.transp.push(Number(l.subsidioTransporte))
      porCat.set(k, x)
    }
    const moda = (v) => { if (!v.length) return undefined; const n = new Map(); for (const x of v) n.set(x, (n.get(x) ?? 0) + 1); return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] }
    const antes = await this.basesClasses()
    const resultado = [...porCat.entries()].map(([k, x]) => ({ chave: k, nome: x.nome, base: moda(x.bases), subsidioAlimentacao: moda(x.alim), subsidioTransporte: moda(x.transp), pessoas: x.bases.length, valores: new Set(x.bases).size, antes: antes[k]?.base ?? null }))
    if (!simular && resultado.length) {
      const todas = { ...antes }
      for (const r of resultado) todas[r.chave] = { ...(todas[r.chave] ?? {}), nome: r.nome, base: r.base, ...(r.subsidioAlimentacao !== undefined ? { subsidioAlimentacao: r.subsidioAlimentacao } : {}), ...(r.subsidioTransporte !== undefined ? { subsidioTransporte: r.subsidioTransporte } : {}) }
      await this.bd.definicao.upsert({ where: { chave: 'tabela-salarial-civis-categorias' }, create: { chave: 'tabela-salarial-civis-categorias', valor: todas }, update: { valor: todas } })
      await this.auditoria.registar(u, 'carregar_tabela_salarial_categorias', `${resultado.length} categoria(s) da folha salarial`)
    }
    return { simulado: Boolean(simular), categorias: resultado.sort((a, b) => a.nome.localeCompare(b.nome, 'pt')) }
  }

  async ver(u) {
    exigir(u, 'ver')
    return { percentagens: PERCENTAGENS, representacao: REPRESENTACAO_QP, grupos: tabelaSalarial(await this.bases()) }
  }

  // valores: { base?, condicaoMilitar?, representacao?, comandoChefia? }; null = volta a ser calculado
  async alterarPosto(u, posto, fps, valores) {
    exigir(u, 'administrar')
    if (!(posto in VENCIMENTO_BASE)) throw invalido('Posto desconhecido.')
    if (!FORMAS_SERVICO_TABELA.includes(fps)) throw invalido('Forma de prestação de serviço desconhecida.')
    const todas = await this.bases()
    // parte do que já valia nesta forma de serviço (o dela ou, antes, o comum a todas)
    const atual = todas[chavePosto(fps, posto)] ?? todas[posto]
    const antes = atual && typeof atual === 'object' ? atual : atual ? { base: atual } : {}
    const novo = { ...antes }
    for (const k of COMPONENTES) {
      if (!(k in valores)) continue
      if (valores[k] === null) delete novo[k]
      else novo[k] = Math.round(valores[k] * 100) / 100
    }
    const bases = { ...todas, [chavePosto(fps, posto)]: novo }
    await this.bd.definicao.upsert({ where: { chave: 'tabela-salarial' }, create: { chave: 'tabela-salarial', valor: bases }, update: { valor: bases } })
    await this.auditoria.registar(u, 'alterar_tabela_salarial', `${posto} (${fps}): ${COMPONENTES.filter((k) => k in valores).map((k) => `${k} ${valores[k] ?? 'calculado'}`).join(', ')}`)
    return this.ver(u)
  }

  // tabela salarial dos civis (como no SIGP): por categoria, o vencimento base e o líquido de referência
  async verCivis(u) {
    exigir(u, 'ver')
    const bases = await this.basesCivis()
    // todas menos os docentes do ensino superior (que não estão na tabela); as novas aparecem com o valor por preencher
    return Object.entries(CARREIRAS_CIVIS).filter(([, c]) => !c.esg).sort(([, a], [, b]) => a.nivel - b.nivel)
      .map(([k, c]) => ({ categoria: k, nome: c.nome, nivel: c.nivel, descricao: c.descricao, classes: c.categorias, ...remuneracaoDaCategoria(k, bases) }))
  }

  async alterarBaseCivil(u, categoria, valor) {
    exigir(u, 'administrar')
    if (!CARREIRAS_CIVIS[categoria] || CARREIRAS_CIVIS[categoria].esg) throw invalido('Categoria desconhecida.')
    const bases = { ...(await this.basesCivis()), [categoria]: Math.round(valor * 100) / 100 }
    await this.bd.definicao.upsert({ where: { chave: 'tabela-salarial-civis' }, create: { chave: 'tabela-salarial-civis', valor: bases }, update: { valor: bases } })
    await this.auditoria.registar(u, 'alterar_tabela_salarial_civis', `${categoria}: ${bases[categoria]} Kz`)
    return this.verCivis(u)
  }

  /*
    Tabela salarial dos civis por cargo (como no SIGP): o vencimento líquido de cada cargo civil, usado nas
    declarações de serviço quando o funcionário não tem vencimento próprio. Os cargos com o mesmo nome em
    unidades diferentes têm o mesmo vencimento. Sem valor, vale o líquido da categoria do funcionário.
  */
  basesCargos() { return this.bases('tabela-salarial-civis-cargos') }

  async verCivisCargos(u) {
    exigir(u, 'ver')
    const bases = await this.basesCargos()
    const cargos = await this.bd.cargo.findMany({ where: { tipo: { in: ['civil', 'ambos'] } }, include: { _count: { select: { pessoas: true } } } })
    const porNome = new Map(CARGOS_CIVIS_SIGP.map((nome) => [chaveCargo(nome), { chave: chaveCargo(nome), nome, lugares: 0, ocupados: 0, unidades: 0 }]))
    for (const c of cargos) {
      const k = chaveCargo(c.nome)
      const l = porNome.get(k) ?? { chave: k, nome: c.nome.trim(), lugares: 0, ocupados: 0, unidades: 0 }
      l.lugares += c.vagas
      l.ocupados += c._count.pessoas
      l.unidades++
      porNome.set(k, l)
    }
    return [...porNome.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt')).map((l) => ({ ...l, vencimento: bases[l.chave] ?? null }))
  }

  async alterarCargoCivil(u, chave, valor) {
    exigir(u, 'administrar')
    const existe = CARGOS_CIVIS_SIGP.some((n) => chaveCargo(n) === chave) || (await this.bd.cargo.findMany({ where: { tipo: { in: ['civil', 'ambos'] } }, select: { nome: true } })).some((c) => chaveCargo(c.nome) === chave)
    if (!existe) throw invalido('Cargo civil desconhecido.')
    const bases = { ...(await this.basesCargos()) }
    if (valor === null) delete bases[chave]
    else bases[chave] = Math.round(valor * 100) / 100
    await this.bd.definicao.upsert({ where: { chave: 'tabela-salarial-civis-cargos' }, create: { chave: 'tabela-salarial-civis-cargos', valor: bases }, update: { valor: bases } })
    await this.auditoria.registar(u, 'alterar_tabela_salarial_cargos', `${chave}: ${valor ?? 'pela categoria'}`)
    return this.verCivisCargos(u)
  }
}

// catálogo de funções civis do SIGP (o mesmo da tabela salarial dos civis por cargo); juntam-se os da orgânica
export const CARGOS_CIVIS_SIGP = [
  'Secretária', 'Secretário-Executivo', 'Assistente Administrativo', 'Escriturário-Dactilógrafo', 'Recepcionista', 'Telefonista',
  'Contínuo', 'Fiel de Armazém', 'Arquivista', 'Bibliotecário', 'Documentalista', 'Tradutor-Intérprete',
  'Contabilista', 'Tesoureiro', 'Técnico de Recursos Humanos', 'Técnico de Aprovisionamento', 'Técnico de Estatística', 'Técnico de Informática',
  'Programador', 'Operador de Computadores', 'Analista de Sistemas', 'Electricista', 'Electrotécnico', 'Canalizador',
  'Carpinteiro', 'Marceneiro', 'Pedreiro', 'Pintor da Construção Civil', 'Serralheiro', 'Soldador',
  'Mecânico de Automóveis', 'Bate-Chapas', 'Motorista de Ligeiros', 'Motorista de Pesados', 'Operador de Máquinas', 'Cozinheiro',
  'Ajudante de Cozinha', 'Copeiro', 'Empregado de Mesa', 'Padeiro', 'Nutricionista', 'Médico',
  'Enfermeiro', 'Técnico de Análises Clínicas', 'Técnico de Farmácia', 'Fisioterapeuta', 'Psicólogo', 'Assistente Social',
  'Professor do Ensino Primário', 'Professor do Ensino Secundário', 'Educador de Infância', 'Jardineiro', 'Trabalhador de Limpeza', 'Auxiliar de Serviços Gerais',
  'Lavadeiro-Engomador', 'Costureira', 'Alfaiate', 'Barbeiro', 'Guarda de Instalações', 'Vigilante',
  'Fotógrafo', 'Desenhador', 'Jornalista', 'Locutor', 'Técnico de Som', 'Operador de Câmara',
  'Veterinário', 'Agrónomo',
]

// «Auxiliar de Limpeza » e «auxiliar de limpeza» são o mesmo cargo
export const chaveCargo = (nome) => String(nome ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ')
