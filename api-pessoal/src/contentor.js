import path from 'node:path'
import { ServicoAvisosAparelhos, criarPushPessoal } from './aplicacao/avisosAparelhos.js'
import { criarPrisma } from './infraestrutura/bd.js'
import { CifraDados, comCifra } from './infraestrutura/cifraDados.js'
import { ServicoDoisFatores } from './aplicacao/doisFatores.js'
import { ServicoDocumentosEmitidos } from './aplicacao/documentosEmitidos.js'
import { ServicoTabelaSalarial } from './aplicacao/tabelaSalarial.js'
import { ServicoPlanoFerias } from './aplicacao/planoFerias.js'
import { CifraSenhas } from './infraestrutura/cifra.js'
import { Tokens } from './infraestrutura/tokens.js'
import { ServicoAuditoria } from './aplicacao/auditoria.js'
import { ServicoEstatisticasFichas } from './aplicacao/estatisticasFichas.js'
import { ServicoSessao } from './aplicacao/sessao.js'
import { ServicoPessoas } from './aplicacao/pessoas.js'
import { ServicoPropostas } from './aplicacao/propostas.js'
import { ServicoLicencas } from './aplicacao/licencas.js'
import { ServicoAusencias } from './aplicacao/ausencias.js'
import { ServicoOrganica } from './aplicacao/organica.js'
import { ServicoPainel } from './aplicacao/painel.js'
import { TempoReal } from './aplicacao/tempoReal.js'
import { ServicoSincronizacao } from './aplicacao/sincronizacao.js'
import { ServicoConsultaFichas } from './aplicacao/consultaFichas.js'
import { ServicoCursosMatricula } from './aplicacao/cursosMatricula.js'
import { ServicoReunioes } from './aplicacao/reunioes.js'
import { ServicoDivisao } from './aplicacao/divisao.js'
import { viaCiberseguranca } from './http/ciberseguranca.js'
import { ServicoImportacao } from './aplicacao/importacao.js'
import { ServicoProcessos } from './aplicacao/processos.js'
import { ServicoExtractos } from './aplicacao/extractos.js'
import { ServicoExpediente } from './aplicacao/expediente.js'
import { ServicoMensagens } from './aplicacao/mensagens.js'
import { ServicoPastas } from './aplicacao/pastas.js'
import { Ficheiros } from './infraestrutura/ficheiros.js'
import { ServicoPrivacidade } from './aplicacao/privacidade.js'
import { ServicoPonto } from './aplicacao/ponto.js'
import { ServicoListas } from './aplicacao/listas.js'
import { ServicoDespachos } from './aplicacao/despachos.js'
import { ServicoCopias } from './aplicacao/copias.js'
import { RAIZ } from './config.js'

// liga as peças: base de dados, segurança e serviços (os testes passam outro esquema, relógio e envio)
export function criarContentor(config, { esquema = null, agora, enviar, enviarBi, copias, push } = {}) {
  const base = criarPrisma(config.urlBaseDados, { esquema, maximoLigacoes: config.ligacoesBd })
  const cifraDados = new CifraDados(config.chaveDados)
  // os dados pessoais sensíveis vão cifrados para a base de dados e voltam decifrados (cifraDados.js)
  const bd = comCifra(base, cifraDados)
  const relogio = agora ? { agora } : {}
  const auditoria = new ServicoAuditoria({ bd })
  const doisFatores = new ServicoDoisFatores({ bd, auditoria, papeis: config.doisFatoresPapeis, ...relogio })
  const tabelaSalarial = new ServicoTabelaSalarial({ bd, auditoria })
  // listas do sistema que a Repartição muda em Configurações (categorias do docente, províncias, tipos…)
  const listas = new ServicoListas({ bd, auditoria })
  const tempoReal = new TempoReal()
  // o que só vale depois do despacho do Comandante (docentes, contas e papéis)
  const despachos = new ServicoDespachos({ bd, auditoria, tempoReal, ...relogio })
  // a comunicação com os outros sistemas passa pela Cibersegurança, quando ela existe (CIBERSEGURANCA_URL)
  const rede = viaCiberseguranca(enviar ?? fetch, config.ciberseguranca?.url)
  const pessoas = new ServicoPessoas({ bd, auditoria, config, tabelaSalarial, listas, despachos, ...(enviarBi ? { enviar: enviarBi } : {}), ...relogio })
  const ficheiros = new Ficheiros(config.pastaFicheiros)
  const ausencias = new ServicoAusencias({ bd, auditoria, ...relogio })
  const servicos = {
    auditoria,
    estatisticasFichas: new ServicoEstatisticasFichas({ bd, pastaFotos: config.pastaFotos }),
    // cópias de segurança feitas à mão (as diárias são do serviço ESG-Pessoal-Copias)
    copias: new ServicoCopias({ raiz: RAIZ, auditoria, ...(copias ?? {}) }),
    sessao: new ServicoSessao({ bd, auditoria, cifra: new CifraSenhas(), tokens: new Tokens({ segredo: config.segredoJwt, duracao: config.duracaoSessao }), inactividadeMin: config.inactividadeMin, doisFatores: config.doisFatoresDesligado ? null : doisFatores, despachos, chaveBi: config.chaveDados, ...relogio }),
    despachos,
    doisFatores,
    listas,
    documentosEmitidos: new ServicoDocumentosEmitidos({ bd, auditoria, ...relogio }),
    pessoas,
    tabelaSalarial,
    planoFerias: new ServicoPlanoFerias({ bd, auditoria, pessoas, ...relogio }),
    propostas: new ServicoPropostas({ bd, auditoria, ficheiros, ...relogio }),
    licencas: new ServicoLicencas({ bd, auditoria, ...relogio }),
    ausencias,
    ponto: new ServicoPonto({ bd, auditoria, ausencias, tempoReal, ...relogio }),
    organica: new ServicoOrganica({ bd, auditoria, listas }),
    painel: new ServicoPainel({ bd, pessoas, ...relogio }),
    tempoReal,
    importacao: new ServicoImportacao({ bd, pessoas, auditoria }),
    processos: new ServicoProcessos({ bd, auditoria, ficheiros, listas }),
    extractos: new ServicoExtractos({ bd, auditoria, ficheiros, ...relogio }),
    expediente: new ServicoExpediente({ bd, auditoria, ficheiros, listas, ...relogio }),
    mensagens: new ServicoMensagens({ bd, ficheiros, ...relogio }),
    pastas: new ServicoPastas({ bd, auditoria, ficheiros }),
    privacidade: new ServicoPrivacidade({ bd, pessoas, auditoria, ...relogio }),
    sincronizacao: new ServicoSincronizacao({ bd, auditoria, config, cifra: new CifraSenhas(), enviar: rede, ...relogio }),
    // só o Pessoal guarda os dados pessoais: os outros sistemas consultam a ficha; o efectivo vai para a Biblioteca
    // reuniões do Comandante com os chefes das repartições (convocatória, presenças, documentos, acta)
    // as províncias, os municípios e as comunas de Angola (vem com o sistema; actualiza-se da API com internet)
    divisao: new ServicoDivisao({ bd, auditoria, ...relogio }),
    reunioes: new ServicoReunioes({ bd, auditoria, ficheiros, tempoReal, ...relogio }),
    consultaFichas: new ServicoConsultaFichas({ bd, auditoria, config, pessoas, enviar: rede, ...relogio }),
    cursosMatricula: new ServicoCursosMatricula({ bd, auditoria, pessoas }),
    // avisos no telemóvel e no computador (os testes trazem um falso; null desliga)
    avisosAparelhos: new ServicoAvisosAparelhos({ bd, pessoas, push: push === undefined ? criarPushPessoal(path.resolve(config.pastaFicheiros, '..')) : push, ...relogio }),
  }
  despachos.pessoas = pessoas
  despachos.sessao = servicos.sessao
  // as guias de férias do mês emitem-se como as da ficha
  servicos.planoFerias.documentos = servicos.documentosEmitidos
  // um docente ou estudante alterado vai para o portal daí a poucos segundos (não espera pelo minuto)
  if (!config.teste) pessoas.aoMudarPortal = () => servicos.sincronizacao.agendar()
  return { config, bd, base, cifraDados, servicos, fechar: () => base.$disconnect() }
}
