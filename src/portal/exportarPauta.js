import { NOMES_COMPONENTES, SITUACOES } from './regraAvaliacao'
import { t as tx } from '../i18n/linguas'
import { decimal, descarregarExcel, docenteDaCadeira } from '../utils/excelDocumento'

/*
  A pauta da cadeira em Excel (.xlsx, com o emblema da ESG): a MAC, a nota final, a situação e a classificação, e no
  fim as assinaturas com o nome de quem assina — o docente da cadeira e o Chefe da Repartição de Administração
  Escolar (vem do Sistema de Pessoal). Serve o portal (o docente) e o painel (a Administração Escolar).
  linhas: as da pauta (com os valores actuais); quem: () => Promise<{ chefeRae, … }> (cada um pede-o à sua API).
*/
export function exportarPautaExcel(cadeira, linhas, { quem } = {}) {
  const cabecalho = [tx('N.º'), tx('Estudante'), tx('Número'), NOMES_COMPONENTES.p1, NOMES_COMPONENTES.p2, 'MAC', NOMES_COMPONENTES.exame, NOMES_COMPONENTES.recurso, tx('Nota final'), tx('Situação'), tx('Classificação')]
  const corpo = linhas.map((l, i) => [
    i + 1, l.estudante.nome, l.estudante.numero, decimal(l.p1), decimal(l.p2), decimal(l.mac), decimal(l.exame), decimal(l.recurso),
    l.situacao === 'recurso' ? '' : decimal(l.final), SITUACOES[l.situacao]?.texto || '', l.situacao === 'reprovado' ? '' : l.classificacao || '',
  ])
  const titulo = [['ESCOLA SUPERIOR DE GUERRA'], ['DIRECÇÃO DE ENSINO'], [tx('Pauta — {0} {1}', { 0: cadeira.codigo, 1: cadeira.nome }).toUpperCase()], [(cadeira.turma?.nome || '').toUpperCase()], []]
  const nome = tx('Pauta {0} {1}', { 0: cadeira.codigo, 1: cadeira.turma?.nome || '' })
  return descarregarExcel(nome, [...titulo, cabecalho, ...corpo], { quem, assinaturas: [docenteDaCadeira(cadeira), 'O Chefe da Repartição de Administração Escolar'] })
    .catch((e) => window.alert(tx('Não foi possível criar o Excel: {0}', { 0: e.message })))
}
