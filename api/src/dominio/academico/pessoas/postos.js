/*
  O posto escrito como na lei (o mesmo do Sistema de Pessoal), venha de onde vier: as pautas do arquivo e as listas
  trazem-no abreviado ou mal escrito («T. Coronel», «TCor», «BRIG», «BRIGA», «Birgadeiro», «CMG», «Sup-Chefe»,
  «SUBCOM»…) ou com o código do Pessoal («tenente_coronel»). postoOficial(texto, ramo) devolve
  { posto, postoEquivalente }: o nome oficial (na Marinha, o nome naval: Coronel = Capitão-de-Mar-e-Guerra) e, na
  Polícia Nacional, o posto das FAA da mesma categoria (para ordenar as listas). O que não se reconhece (os postos
  das forças estrangeiras: «Colonel», «Captain»…) fica como estava escrito.
*/
const NOMES = {
  soldado: ['Soldado', 'Grumete'], segundo_cabo: ['2.º Cabo', 'Marinheiro'], primeiro_cabo: ['1.º Cabo', 'Cabo'],
  subsargento: ['Subsargento'], segundo_sargento: ['2.º Sargento'], primeiro_sargento: ['1.º Sargento'],
  sargento_ajudante: ['Sargento-Ajudante'], sargento_chefe: ['Sargento-Chefe'], sargento_maior: ['Sargento-Maior'],
  aspirante: ['Aspirante', 'Guarda-Marinha'], subtenente: ['Subtenente', 'Tenente-de-Corveta'], tenente: ['Tenente', 'Tenente-de-Fragata'],
  capitao: ['Capitão', 'Tenente-de-Navio'], major: ['Major', 'Capitão-de-Corveta'], tenente_coronel: ['Tenente-Coronel', 'Capitão-de-Fragata'],
  coronel: ['Coronel', 'Capitão-de-Mar-e-Guerra'], brigadeiro: ['Brigadeiro', 'Contra-Almirante'],
  tenente_general: ['Tenente-General', 'Vice-Almirante'], general: ['General', 'Almirante'], general_exercito: ['General de Exército', 'Almirante da Armada'],
}
// as formas que aparecem nas pautas e nas listas (sem acentos, minúsculas, só letras e algarismos)
const FORMAS = {
  soldado: ['soldado', 'sold', 'sd'], segundo_cabo: ['2cabo', '2ocabo', 'segundocabo'], primeiro_cabo: ['1cabo', '1ocabo', 'primeirocabo'],
  subsargento: ['subsargento', 'subsarg'], segundo_sargento: ['2sargento', '2osargento', '2sarg', '2osarg', 'segundosargento'],
  primeiro_sargento: ['1sargento', '1osargento', '1sarg', '1osarg', 'primeirosargento'], sargento_ajudante: ['sargentoajudante', 'sargaj', 'sajd'],
  sargento_chefe: ['sargentochefe', 'sargch', 'schefe'], sargento_maior: ['sargentomaior', 'sargmor', 'sargmaior'],
  aspirante: ['aspirante', 'asp'], subtenente: ['subtenente', 'subten', 'stte'], tenente: ['tenente', 'ten', 'tte'],
  capitao: ['capitao', 'cap', 'capt'], major: ['major', 'maj'], tenente_coronel: ['tenentecoronel', 'tcoronel', 'tcor', 'tencor', 'ttecoronel', 'ttecor', 'tecoronel'],
  coronel: ['coronel', 'cor', 'cel'], brigadeiro: ['brigadeiro', 'brig', 'briga', 'brigad', 'birgadeiro', 'brigadeito', 'brigadero'],
  tenente_general: ['tenentegeneral', 'tgeneral', 'tengeneral', 'tengen', 'tgen'], general: ['general', 'gen'],
  general_exercito: ['generaldeexercito', 'generaldeaviacao', 'almirantedaarmada'],
}
// os nomes navais escritos por extenso ou abreviados
const NAVAIS = {
  capitaodemareguerra: 'coronel', cmg: 'coronel', capitaodefragata: 'tenente_coronel', cfr: 'tenente_coronel', capfr: 'tenente_coronel',
  capitaodecorveta: 'major', ccv: 'major', capcv: 'major', tenentedenavio: 'capitao', tennav: 'capitao', tenentedefragata: 'tenente', tenfr: 'tenente',
  tenentedecorveta: 'subtenente', tencv: 'subtenente', guardamarinha: 'aspirante', contraalmirante: 'brigadeiro', calmirante: 'brigadeiro', calm: 'brigadeiro',
  calmfz: 'brigadeiro', viceamirante: 'tenente_general', vicealmirante: 'tenente_general', valmirante: 'tenente_general', valm: 'tenente_general', almirante: 'general',
  grumete: 'soldado', marinheiro: 'segundo_cabo',
}
// Polícia Nacional (Lei n.º 10/22): o nome oficial e o posto das FAA da mesma categoria
const POLICIA = [
  ['Comissário Geral', 'General', ['comissariogeral']], ['Comissário-Chefe', 'Tenente-General', ['comissariochefe', 'comchefe']],
  ['Comissário', 'Brigadeiro', ['comissario', 'com']], ['Subcomissário', 'Brigadeiro', ['subcomissario', 'subcom', 'subcomis']],
  ['Superintendente-Chefe', 'Coronel', ['superintendentechefe', 'supchefe', 'supchef', 'superchefe', 'supintchefe', 'superintchefe', 'superintendentechef']],
  ['Superintendente', 'Tenente-Coronel', ['superintendente', 'superint', 'supint', 'sup']], ['Intendente', 'Major', ['intendente', 'intendent', 'int']],
  ['Inspector-Chefe', 'Capitão', ['inspectorchefe', 'inspetorchefe', 'inspchefe']], ['Inspector', 'Tenente', ['inspector', 'inspetor', 'insp']],
  ['Subinspector', 'Subtenente', ['subinspector', 'subinspetor', 'subinsp']],
]
// as forças estrangeiras: o posto fica como lá se escreve; o equivalente das FAA serve só para ordenar as listas
const ESTRANGEIROS = {
  general: 'General', lieutenantgeneral: 'Tenente-General', generaldedivision: 'Tenente-General', majorgeneral: 'Brigadeiro', generaldebrigade: 'Brigadeiro',
  brigadiergeneral: 'Brigadeiro', brigadier: 'Brigadeiro', colonel: 'Coronel', lieutenantcolonel: 'Tenente-Coronel', ltcol: 'Tenente-Coronel', ltcolonel: 'Tenente-Coronel',
  major: 'Major', commandant: 'Major', captain: 'Capitão', capitaine: 'Capitão', lieutenant: 'Tenente', souslieutenant: 'Subtenente',
  capitainedevaisseau: 'Coronel', capitainedefregate: 'Tenente-Coronel', capitainedecorvette: 'Major', contreamiral: 'Brigadeiro', viceamiral: 'Tenente-General',
}
const chave = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/º|ª/g, 'o').replace(/[^a-z0-9]/g, '')
const POR_FORMA = new Map()
for (const [id, fs] of Object.entries(FORMAS)) for (const f of fs) POR_FORMA.set(f, id)
for (const [id, nomes] of Object.entries(NOMES)) for (const n of nomes) if (!POR_FORMA.has(chave(n))) POR_FORMA.set(chave(n), id)
for (const [f, id] of Object.entries(NAVAIS)) POR_FORMA.set(f, id)
for (const id of Object.keys(NOMES)) POR_FORMA.set(chave(id), id)
const POR_POLICIA = new Map(POLICIA.flatMap(([nome, eq, fs]) => fs.map((f) => [f, { posto: nome, postoEquivalente: eq }])))
const naval = (ramo) => /^(mga|marinha)/i.test(String(ramo ?? '').trim())

export function postoOficial(texto, ramo = '') {
  const t = String(texto ?? '').trim()
  if (!t) return { posto: '', postoEquivalente: '' }
  const k = chave(t)
  if (POR_POLICIA.has(k)) return { ...POR_POLICIA.get(k) }
  const id = POR_FORMA.get(k)
  if (!id) return { posto: t, postoEquivalente: ESTRANGEIROS[k] ?? '' }
  // o nome naval quando é da Marinha (ou quando já vinha escrito com o nome naval)
  const [terrestre, navalNome] = NOMES[id]
  const eNaval = navalNome && (naval(ramo) || (NAVAIS[k] && !FORMAS[id].includes(k)))
  return { posto: eNaval ? navalNome : terrestre, postoEquivalente: '' }
}
