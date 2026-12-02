/*
  Pessoal civil da Escola: carreiras e categorias do regime geral da função pública (da mais baixa para a
  mais alta). A Lei n.º 13/18 só trata dos militares; estas listas e o tempo mínimo de progressão seguem o
  regime geral e devem ser confirmados com a legislação que a Escola aplica.
*/
/*
  Categorias do pessoal civil das FAA, com o nível, o vencimento base,
  os subsídios e os descontos. A Escola tem também docentes civis.
  Dentro de cada categoria, as classes (da mais baixa para a mais alta) servem à progressão.
  No sistema, a categoria fica em carreiraCivil e a classe em categoriaCivil.
*/
const C = (nome, nivel, vencimentoBase, subsidioAlimentacao, subsidioTransporte, descricao, classes, extra = {}) => ({ nome, nivel, vencimentoBase, subsidioAlimentacao, subsidioTransporte, percSegSocial: 3, percIrt: 7, descricao, categorias: classes, ...extra })
export const CARREIRAS_CIVIS = {
  tecnico_superior: C('Técnico Superior', 1, 450000, 18000, 12000, 'Nível superior — licenciatura ou equivalente', ['Técnico Superior de 2.ª Classe', 'Técnico Superior de 1.ª Classe', 'Técnico Superior Principal', 'Assessor', 'Primeiro Assessor', 'Assessor Principal']),
  tecnico_medio: C('Técnico Médio', 2, 320000, 15000, 10000, 'Nível médio — 12.ª classe ou equivalente', ['Técnico Médio de 3.ª Classe', 'Técnico Médio de 2.ª Classe', 'Técnico Médio de 1.ª Classe', 'Técnico Médio Principal de 3.ª Classe', 'Técnico Médio Principal de 2.ª Classe', 'Técnico Médio Principal de 1.ª Classe']),
  administrativo: C('Administrativo', 3, 250000, 12000, 8000, 'Pessoal de apoio administrativo', ['Aspirante', 'Terceiro Oficial', 'Segundo Oficial', 'Primeiro Oficial', 'Oficial Administrativo Principal']),
  auxiliar_escritorio: C('Auxiliar de Escritório', 4, 190000, 10000, 7000, 'Apoio geral de escritório', ['Auxiliar de Escritório de 2.ª Classe', 'Auxiliar de Escritório de 1.ª Classe', 'Auxiliar de Escritório Principal']),
  auxiliar_servicos_gerais: C('Auxiliar de Serviços Gerais', 5, 150000, 9000, 6000, 'Limpeza, vigilância, condução, manutenção, etc.', ['Auxiliar de Serviços Gerais de 2.ª Classe', 'Auxiliar de Serviços Gerais de 1.ª Classe', 'Auxiliar de Serviços Gerais Principal', 'Auxiliar de Limpeza Principal', 'Motorista de Pesados Principal']),
  trabalhador_domiciliar: C('Trabalhador Domiciliar', 6, 130000, 8000, 5000, 'Afecto a oficial superior ou general', ['Trabalhador Domiciliar'], { domiciliar: true }),
  // carreiras do regime geral e das carreiras especiais que o pessoal civil da Escola tem (da relação nominal);
  // o vencimento base preenche-se na tabela salarial dos civis
  tecnico: C('Técnico', 2, null, 15000, 10000, 'Carreira técnica (bacharelato ou equivalente)', ['Técnico de 3.ª Classe', 'Técnico de 2.ª Classe', 'Técnico de 1.ª Classe', 'Técnico Especialista de 1.ª Classe', 'Técnico Especialista Principal']),
  diagnostico_terapeutica: C('Técnico de Diagnóstico e Terapêutica', 1, null, 15000, 10000, 'Carreira especial da saúde (laboratório, radiologia, estomatologia…)', ['Bacharel de Diagnóstico e Terapêutica de 3.ª Classe', 'Técnico Médio Especialista de Diagnóstico e Terapêutica de 1.ª Classe', 'Técnico Especialista de Diagnóstico e Terapêutica de 1.ª Classe', 'Técnico Superior de Diagnóstico e Terapêutica de 2.ª Classe', 'Técnico Superior de Diagnóstico e Terapêutica de 1.ª Classe']),
  enfermagem: C('Enfermagem', 2, null, 15000, 10000, 'Carreira especial de enfermagem', ['Técnico Médio de Enfermagem', 'Técnico Médio de Enfermagem de 2.ª Classe', 'Técnico Médio de Enfermagem de 1.ª Classe', 'Técnico Médio de Enfermagem Especializado de 3.ª Classe', 'Técnico Médio de Enfermagem Especializado de 2.ª Classe']),
  medico: C('Médico', 1, null, 18000, 12000, 'Carreira médica', ['Médico de Clínica Geral']),
  professor_secundario: C('Professor do Ensino Secundário', 2, null, 15000, 10000, 'Carreira docente do ensino secundário', ['Professor do II Ciclo do Ensino Secundário Diplomado do 6.º Escalão', 'Professor do II Ciclo do Ensino Secundário Diplomado do 8.º Escalão']),
  operario_qualificado: C('Operário Qualificado', 5, null, 9000, 6000, 'Pessoal operário qualificado (cozinha, mesa, manutenção, ofícios…)', ['Operário Qualificado de 2.ª Classe', 'Operário Qualificado de 1.ª Classe', 'Encarregado Qualificado']),
  operario_nao_qualificado: C('Operário Não Qualificado', 6, null, 8000, 5000, 'Pessoal operário não qualificado', ['Operário Não Qualificado de 2.ª Classe', 'Operário Não Qualificado de 1.ª Classe', 'Encarregado Não Qualificado']),
  docente: C('Docente (ensino superior)', 1, null, 0, 0, 'Docentes civis da Escola', ['Assistente Estagiário', 'Assistente', 'Professor Auxiliar', 'Professor Associado', 'Professor Catedrático'], { esg: true }),
}
// nomes antigos (versão anterior) → categoria actual
export const CATEGORIA_ANTIGA = { tecnica_superior: 'tecnico_superior', tecnica: 'tecnico_medio', tecnica_media: 'tecnico_medio', administrativa: 'administrativo', auxiliar: 'auxiliar_escritorio', operaria: 'auxiliar_servicos_gerais' }

// remuneração de referência da categoria : base + subsídios, e os descontos
// bases = vencimentos base alterados na tabela salarial dos civis (por categoria)
export function remuneracaoDaCategoria(chave, bases = {}) {
  const c = CARREIRAS_CIVIS[chave]
  const vencimentoBase = Number(bases[chave] ?? c?.vencimentoBase)
  if (!c || !vencimentoBase) return null
  const bruto = vencimentoBase + c.subsidioAlimentacao + c.subsidioTransporte
  const segSocial = Math.round(vencimentoBase * c.percSegSocial) / 100
  // o IRT por escalões, como no DPQ
  const irt = irtCivil(vencimentoBase)
  return { vencimentoBase, subsidioAlimentacao: c.subsidioAlimentacao, subsidioTransporte: c.subsidioTransporte, bruto, segSocial, irt, liquido: Math.round((bruto - segSocial - irt) * 100) / 100, percSegSocial: c.percSegSocial, percIrt: Math.round((irt / vencimentoBase) * 10000) / 100 }
}

/*
  O salário do civil é o da sua CATEGORIA (a classe: «Técnico Superior de 1.ª Classe», «Primeiro Oficial»…), como
  nas folhas salariais (SIGP/DPQ: faa_categorias_civis): cada categoria tem o vencimento base e os subsídios.
  classes: { [nome da categoria]: { base, subsidioAlimentacao?, subsidioTransporte? } } (a tabela dos civis);
  sem valor para a categoria, vale o da carreira.
*/
/*
  Como no DPQ (faa_categorias_civis e faa_tabela_irt_civil, 2025): os seis níveis do pessoal civil com o vencimento
  base e os subsídios de referência, e o IRT por escalões (taxa sobre o vencimento base menos a parcela a deduzir);
  a Segurança Social é 3 %. Uma categoria sem valor próprio fica com o do seu nível.
*/
export const NIVEIS_DPQ = {
  1: { nome: 'Técnico Superior', base: 450000, alimentacao: 18000, transporte: 12000 },
  2: { nome: 'Técnico Médio', base: 320000, alimentacao: 15000, transporte: 10000 },
  3: { nome: 'Administrativo', base: 250000, alimentacao: 12000, transporte: 8000 },
  4: { nome: 'Auxiliar de Escritório', base: 190000, alimentacao: 10000, transporte: 7000 },
  5: { nome: 'Auxiliar de Serviços Gerais', base: 150000, alimentacao: 9000, transporte: 6000 },
  6: { nome: 'Trabalhador Domiciliar', base: 130000, alimentacao: 8000, transporte: 5000 },
}
export const IRT_CIVIL = [
  [0, 70000, 0, 0], [70001, 100000, 10, 7000.10], [100001, 150000, 13, 10000.13], [150001, 200000, 16, 14500.16],
  [200001, 250000, 18, 18500.18], [250001, 500000, 19, 21000.19], [500001, 1000000, 20, 26000.20], [1000001, null, 25, 76000.25],
]
export function irtCivil(base) {
  const e = IRT_CIVIL.find(([inf, sup]) => base >= inf && (sup === null || base <= sup)) ?? IRT_CIVIL.at(-1)
  return Math.max(0, Math.round((base * e[2] / 100 - e[3]) * 100) / 100)
}
export const chaveClasse = (nome) => String(nome ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function remuneracaoDaClasse(classe, carreira, classes = {}, basesCarreira = {}) {
  const c = CARREIRAS_CIVIS[carreira] ?? Object.values(CARREIRAS_CIVIS).find((x) => x.categorias.some((k) => chaveClasse(k) === chaveClasse(classe)))
  const v = classes[chaveClasse(classe)]
  const n = NIVEIS_DPQ[c?.nivel] ?? null
  const vencimentoBase = Number(v?.base ?? basesCarreira[carreira] ?? c?.vencimentoBase ?? n?.base)
  if (!vencimentoBase) return null
  const subsidioAlimentacao = Number(v?.subsidioAlimentacao ?? (c?.subsidioAlimentacao || n?.alimentacao) ?? 0)
  const subsidioTransporte = Number(v?.subsidioTransporte ?? (c?.subsidioTransporte || n?.transporte) ?? 0)
  const percSegSocial = c?.percSegSocial ?? 3
  const bruto = vencimentoBase + subsidioAlimentacao + subsidioTransporte
  const segSocial = Math.round(vencimentoBase * percSegSocial) / 100
  const irt = irtCivil(vencimentoBase)
  return { vencimentoBase, subsidioAlimentacao, subsidioTransporte, bruto, segSocial, irt, liquido: Math.round((bruto - segSocial - irt) * 100) / 100, percSegSocial, percIrt: Math.round((irt / vencimentoBase) * 10000) / 100, daCategoria: Boolean(v?.base) }
}

export const VINCULOS_CIVIS = { nomeacao_definitiva: 'Nomeação definitiva', nomeacao_provisoria: 'Nomeação provisória', contrato: 'Contrato' }
// anos mínimos numa categoria para progredir à seguinte (regime geral — a confirmar)
export const TEMPO_PROGRESSAO_CIVIL = 3

const ANO = 365.2425 * 86_400_000
const c = (id, texto, artigo, estado, detalhe = '') => ({ id, texto, artigo, estado, detalhe })

export function proximaCategoria(carreira, categoria) {
  const l = CARREIRAS_CIVIS[carreira]?.categorias
  const i = l ? l.indexOf(categoria) : -1
  return i >= 0 && i < l.length - 1 ? l[i + 1] : null
}

// progressão de um civil à categoria seguinte da sua carreira
export function verificarProgressaoCivil(p, { hoje = new Date() } = {}) {
  const proxima = proximaCategoria(p.carreiraCivil, p.categoriaCivil)
  if (!proxima) return { elegivel: false, categoriaProposta: null, condicoes: [c('topo', 'Há categoria acima na carreira', 'regime geral', 'falta', 'Está na categoria mais alta da carreira, ou a carreira não está definida.')] }
  const condicoes = []
  const anos = p.dataCategoria ? (new Date(hoje) - new Date(p.dataCategoria)) / ANO : null
  if (anos === null) condicoes.push(c('tempo', `${TEMPO_PROGRESSAO_CIVIL} anos na categoria`, 'regime geral (a confirmar)', 'confirmar', 'Falta a data de entrada na categoria.'))
  else condicoes.push(c('tempo', `${TEMPO_PROGRESSAO_CIVIL} anos na categoria`, 'regime geral (a confirmar)', anos >= TEMPO_PROGRESSAO_CIVIL ? 'ok' : 'falta', `Tem ${anos.toFixed(1)} anos.`))
  condicoes.push(c('avaliacao', 'Avaliação de desempenho favorável', 'regime geral (a confirmar)', p.avaliacaoFavoravel === false ? 'falta' : 'ok'))
  condicoes.push(c('processo', 'Sem processo disciplinar em curso', 'regime geral (a confirmar)', p.processoPendente ? 'falta' : 'ok'))
  if (p.vinculoCivil === 'contrato') condicoes.push(c('vinculo', 'Vínculo que permite progressão na carreira', 'regime geral (a confirmar)', 'confirmar', 'O pessoal contratado progride conforme o contrato.'))
  condicoes.push(c('vaga', 'Existe lugar no quadro', 'regime geral (a confirmar)', 'confirmar'))
  return { elegivel: condicoes.every((x) => x.estado !== 'falta'), categoriaProposta: proxima, condicoes }
}
