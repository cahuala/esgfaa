// os documentos do ano lectivo (Administração Escolar): o tipo e o título
export const DOCUMENTOS_ANO = {
  relacao: 'Relação nominal dos discentes',
  estatistica: 'Dados estatísticos',
  ramos: 'Dados por ramos (mapas do grau de aproveitamento)',
  envio: 'Notas de envio dos mapas',
  resumo: 'Resumo dos dados estatísticos',
  finais: 'Dados estatísticos finais dos cursos',
  entrega: 'Relação para a entrega dos diplomas e certificados',
  diplomas: 'Lista final de dados para os diplomas',
  orientadores: 'Quadro estatístico dos orientadores',
}

// os documentos de uma turma (na escolha do ano lectivo e da turma; também para a 2.ª via)
export const DOCUMENTOS_TURMA = {
  diplomas: { nome: 'Diplomas e certificados (emitir e 2.ª via)', ligacao: (t) => `/academico/documentos/turma/${t}/diplomas`, gerir: true },
  lista: { nome: 'Listas da turma (relação nominal, contactos, constituição, formação…)', ligacao: (t) => `/academico/documentos/turma/${t}/lista` },
  pauta: { nome: 'Pauta da turma', ligacao: (t) => `/academico/documentos/turma/${t}/pauta` },
  pautaFinal: { nome: 'Pauta final do curso (médias e classificação)', ligacao: (t) => `/academico/turmas/${t}/pauta-final` },
  oficios: { nome: 'Ofícios (credenciais, comunicações, nota de envio)', ligacao: (t) => `/academico/turmas/${t}/oficios` },
  horario: { nome: 'Horário mensal', ligacao: (t) => `/academico/turmas/${t}/horario-mensal` },
  turma: { nome: 'A turma (estudantes, histórico de cada um, cadeiras e pautas das cadeiras)', ligacao: (t) => `/academico/turmas/${t}` },
}


// as listas do ano lectivo (Documentos › Listas): dos docentes e dos discentes
export const LISTAS = {
  docentes: { grupo: 'docentes', titulo: 'Lista dos docentes do ano lectivo' },
  docentes_tel: { grupo: 'docentes', titulo: 'Lista telefónica dos docentes' },
  docentes_cadeira: { grupo: 'docentes', titulo: 'Docentes por cadeira e turma' },
  discentes_foto: { grupo: 'discentes', titulo: 'Discentes por curso, com fotografia' },
  por_ramo: { grupo: 'discentes', titulo: 'Discentes por Ramo' },
  por_posto: { grupo: 'discentes', titulo: 'Discentes por posto' },
  por_unidade: { grupo: 'discentes', titulo: 'Discentes por unidade de origem' },
  aniversariantes: { grupo: 'discentes', titulo: 'Aniversariantes do mês (discentes e docentes)' },
  finalistas: { grupo: 'discentes', titulo: 'Finalistas: média final e menção' },
  notas_falta: { grupo: 'discentes', titulo: 'Notas em falta por cadeira' },
  faltas: { grupo: 'discentes', titulo: 'Discentes com faltas acima do limite' },
}
