import crypto from 'node:crypto'
import fs from 'node:fs'
import express from 'express'
import { z } from 'zod'
import { Actor } from '../../../dominio/identidade/actor.js'
import { TODAS, permissoesDoSistema } from '../../../dominio/identidade/permissoes.js'
import { criarPorAprovar } from './porAprovar.js'

/*
  A caixa do Comandante neste sistema, para o Sistema do Comandante (que junta num só lugar o que o Comandante
  decide em todos os sistemas). O pedido vem assinado com a chave partilhada dos sistemas (INTEGRACAO_CHAVE):
  HMAC-SHA256 de "<data>.<corpo>", com a data a menos de 5 minutos (e, havendo Cibersegurança, com o selo dela).
  Decide-se aqui, em nome do Comandante deste sistema (a conta com o papel de Comandante): fica na auditoria como
  «<nome> (pelo Sistema do Comandante)».
    POST /pendentes  { }                                   → { sistema, nome, itens: [{ colecao, id, titulo, … decisoes }] }
    POST /decidir    { colecao, id, decisao, motivo? }     → o resultado da decisão
*/
const JANELA_S = 300
const DECISOES = {
  normal: [{ valor: 'aprovar', rotulo: 'Aprovar' }, { valor: 'recusar', rotulo: 'Recusar', motivo: true }],
  distribuicao_docente: [{ valor: 'aprovar', rotulo: 'Aprovar' }, { valor: 'refazer', rotulo: 'Mandar mudar', motivo: true }, { valor: 'rejeitar', rotulo: 'Rejeitar', motivo: true }],
  revista: [{ valor: 'aprovar', rotulo: 'Aprovar' }, { valor: 'correcoes', rotulo: 'Pedir correcções', motivo: true }, { valor: 'recusar', rotulo: 'Recusar', motivo: true }],
}
const NOMES = { pessoal: 'Pessoal e Quadros', completo: 'Gestão (todos)', escolar: 'Gestão Escolar', site: 'Gestão do Site', biblioteca: 'Biblioteca', revista: 'Revista', ciberseguranca: 'Cibersegurança' }

export function rotasComandante({ servicos, config, sistema, contentor }) {
  const r = express.Router()
  const receber = (esquema) => [express.raw({ type: 'application/json', limit: '100kb' }), (req, res, next) => {
    const chave = config.chaveIntegracaoPessoal
    if (!chave) return res.status(404).json({ erro: 'Endereço não encontrado.', codigo: 'nao_encontrado' })
    const data = String(req.get('x-esg-data') || '')
    const assinatura = String(req.get('x-esg-assinatura') || '')
    const bruto = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const esperada = crypto.createHmac('sha256', chave).update(`${data}.`).update(bruto).digest()
    const recebida = /^[0-9a-f]{64}$/.test(assinatura) ? Buffer.from(assinatura, 'hex') : Buffer.alloc(0)
    const atual = /^\d{10}$/.test(data) && Math.abs(Date.now() / 1000 - Number(data)) <= JANELA_S
    if (!atual || recebida.length !== esperada.length || !crypto.timingSafeEqual(recebida, esperada)) return res.status(401).json({ erro: 'Assinatura inválida ou fora de prazo.', codigo: 'nao_autenticado' })
    try { req.dados = esquema.parse(JSON.parse(bruto.toString('utf8') || '{}')) } catch { return res.status(400).json({ erro: 'Pedido mal formado.', codigo: 'validacao' }) }
    res.set('Cache-Control', 'no-store')
    next()
  }]
  // o Comandante deste sistema (a conta activa com o papel de Comandante); sem ela, decide-se como «Comandante»
  const comandante = async () => {
    const u = (await contentor.repositorios.utilizadores.listar()).find((x) => x.papel === 'comandante' && x.ativo)
    const actor = new Actor({ id: u?.id ?? null, nome: `${u?.nome ?? 'Comandante'} (pelo Sistema do Comandante)`, email: u?.email ?? '', papel: 'comandante', departamento: '', permissoes: permissoesDoSistema(TODAS, sistema) })
    return { actor, ip: '', agente: 'Sistema do Comandante', temConta: Boolean(u) }
  }
  const porAprovar = sistema === 'revista' ? null : criarPorAprovar(servicos)
  // o nome de cada curso (as turmas guardam o identificador)
  const nomesCursos = async () => {
    try { return new Map((await contentor.repositorios.conteudos.listar('cursos')).map((c) => [c.id, c.dados?.nome || c.dados?.titulo || c.id])) } catch { return new Map() }
  }

  r.post('/pendentes', ...receber(z.object({}).passthrough()), async (req, res, next) => {
    try {
      const c = await comandante()
      let itens = []
      // na Revista, o Comandante decide como director: precisa da conta dele no Sistema da Revista
      if (sistema === 'revista' && !c.temConta) itens = []
      else if (sistema === 'revista') {
        const l = await servicos.revista.listar(c, { estado: 'em_decisao' })
        itens = l.textos.filter((t) => !t.euDecidi).map((t) => ({ colecao: 'revista_texto', id: String(t.id), tipo: 'revista', titulo: `${t.titulo} (${t.codigo})`, resumo: [t.tipo, t.instituicao, t.pareceres && `pareceres ${t.pareceres}`, `${t.aprovacoes} aprovação(ões)`].filter(Boolean).join(' · '), pedidoEm: t.atualizadoEm, ligacao: `/revista/textos/${t.id}`, decisoes: DECISOES.revista }))
      } else if (sistema !== 'ciberseguranca') {
        itens = (await porAprovar.listar(c)).map((x) => ({ ...x, decisoes: DECISOES[x.colecao] ?? DECISOES.normal }))
      }
      res.json({ sistema, nome: NOMES[sistema] ?? sistema, painel: config.urlPainel || '', itens })
    } catch (e) { next(e) }
  })
  r.post('/decidir', ...receber(z.object({ colecao: z.string().max(40), id: z.string().max(200), decisao: z.string().max(30), motivo: z.string().max(2000).optional() })), async (req, res, next) => {
    try {
      const c = await comandante()
      const { colecao, id, decisao, motivo } = req.dados
      if (sistema === 'revista') {
        if (!c.temConta) return res.status(409).json({ erro: 'O Sistema da Revista ainda não tem a conta do Comandante (papel «Comandante»).', codigo: 'conflito' })
        if (colecao !== 'revista_texto' || !['aprovar', 'correcoes', 'recusar'].includes(decisao)) return res.status(400).json({ erro: 'Decisão desconhecida.', codigo: 'validacao' })
        return res.json(await servicos.revista.decidir(c, Number(id), { decisao, motivo: motivo ?? '' }))
      }
      if (!['aprovar', 'recusar', 'refazer', 'rejeitar'].includes(decisao)) return res.status(400).json({ erro: 'Decisão desconhecida.', codigo: 'validacao' })
      res.json(await porAprovar.decidir(c, colecao, id, { decisao, motivo }))
    } catch (e) { next(e) }
  })
  // o que o Comandante decide e o que delega neste sistema
  r.post('/delegacoes', ...receber(z.object({}).passthrough()), async (req, res, next) => {
    try { res.json(await servicos.delegacoes.ler(await comandante())) } catch (e) { next(e) }
  })
  r.post('/delegacoes/guardar', ...receber(z.object({ escolhas: z.record(z.string().max(40), z.string().max(60)) })), async (req, res, next) => {
    try { res.json(await servicos.delegacoes.guardar(await comandante(), req.dados.escolhas)) } catch (e) { next(e) }
  })
  // um anexo do que espera por ele (a credencial do estudante numa visita à biblioteca), em base64
  r.post('/anexo', ...receber(z.object({ colecao: z.literal('visitas_biblioteca'), id: z.string().regex(/^\d{1,12}$/) })), async (req, res, next) => {
    try {
      const c = await comandante()
      const f = await servicos.biblioteca.agendamentos.credencial(c, req.dados.id)
      res.json({ nome: f.nome, tipo: f.tipo, dados: fs.readFileSync(f.caminho).toString('base64') })
    } catch (e) { next(e) }
  })
  // ---------- o resto do que o Comandante faz em cada sistema ----------
  // entrar no painel deste sistema como Comandante (código de uso único)
  r.post('/entrar', ...receber(z.object({}).passthrough()), async (req, res, next) => {
    try { res.json({ codigo: await servicos.sessao.codigoComandante(), painel: config.urlPainel || '' }) } catch (e) { next(e) }
  })
  // os utilizadores do painel deste sistema e os papéis
  r.post('/utilizadores', ...receber(z.object({}).passthrough()), async (req, res, next) => {
    try {
      const c = await comandante()
      const [lista, { papeis }] = await Promise.all([servicos.utilizadores.listar(c), servicos.papeis.listar(c)])
      const nomes = new Map(papeis.map((p) => [p.id, p.nome]))
      res.json({
        papeis: papeis.map((p) => ({ id: p.id, nome: p.nome })),
        utilizadores: lista.map((u) => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel, nomePapel: nomes.get(u.papel) ?? u.papel, ativo: u.ativo, bloqueadoAte: u.bloqueadoAte ?? null, ultimoAcesso: u.ultimoAcesso ?? null, aprovacao: Boolean(u.aprovacao), atividades: u.atividades ?? 0 })),
      })
    } catch (e) { next(e) }
  })
  // bloquear (desactivar e terminar as sessões), desbloquear (activar) ou mudar o papel
  r.post('/utilizadores/accao', ...receber(z.object({ id: z.number().int().positive(), accao: z.enum(['bloquear', 'desbloquear', 'papel']), papel: z.string().max(60).optional() })), async (req, res, next) => {
    try {
      const c = await comandante()
      const { id, accao, papel } = req.dados
      if (c.actor.id === id) return res.status(400).json({ erro: 'A conta do Comandante não se bloqueia daqui.', codigo: 'validacao' })
      const dados = accao === 'papel' ? { papel } : { ativo: accao === 'desbloquear' }
      res.json(await servicos.utilizadores.editar(c, id, dados))
    } catch (e) { next(e) }
  })
  // o que se fez neste sistema (as últimas entradas da actividade)
  r.post('/actividade', ...receber(z.object({ limite: z.number().int().min(1).max(200).optional() }).passthrough()), async (req, res, next) => {
    try {
      const c = await comandante()
      const l = await servicos.auditoria.listar(c, { pagina: 1, porPagina: req.dados.limite ?? 80 })
      res.json({ total: l.total, actividade: l.linhas.map((x) => ({ em: x.data, quem: x.utilizador_nome ?? '', acao: x.acao, alvo: x.alvo_titulo ?? '', colecao: x.colecao ?? '', ip: x.ip ?? '' })) })
    } catch (e) { next(e) }
  })
  // os estudantes de um ano lectivo: as turmas desse ano (com quantos estudantes) e, da turma escolhida, a pauta
  // final (as notas de cada cadeira, a média final, a menção, a ordem) com o último acesso de cada um ao portal
  r.post('/estudantes', ...receber(z.object({ anoLetivo: z.string().regex(/^\d{4}\/\d{4}$/).optional(), turmaId: z.number().int().positive().optional() }).passthrough()), async (req, res, next) => {
    try {
      if (!['completo', 'escolar'].includes(sistema)) return res.status(404).json({ erro: 'Este sistema não tem estudantes.', codigo: 'nao_encontrado' })
      const c = await comandante()
      const ac = contentor.repositorios.academico
      const todas = await ac.listarTurmas()
      const anos = [...new Set(todas.map((t) => t.anoLetivo))].sort().reverse()
      const ano = req.dados.anoLetivo && anos.includes(req.dados.anoLetivo) ? req.dados.anoLetivo : anos[0] ?? null
      const doAno = todas.filter((t) => t.anoLetivo === ano)
      const cursos = await nomesCursos()
      const turmas = await Promise.all(doAno.map(async (t) => ({ id: t.id, nome: t.nome, curso: cursos.get(t.curso) ?? t.curso, ativa: t.ativa !== false, estudantes: (await ac.estudantesDaTurmaParaListas(t.id)).length })))
      let turma = null
      const escolhida = doAno.find((t) => t.id === req.dados.turmaId)
      if (escolhida) {
        const lista = await ac.estudantesDaTurmaParaListas(escolhida.id)
        const acessos = await ac.ultimosAcessos(lista.map((e) => e.id))
        let pauta = null
        try { pauta = await servicos.administracaoEscolar.documentos.pautaFinal(c, escolhida.id) } catch { pauta = null }
        const porId = new Map((pauta?.linhas ?? []).map((l) => [l.estudante.id, l]))
        turma = {
          id: escolhida.id, nome: escolhida.nome, curso: cursos.get(escolhida.curso) ?? pauta?.turma?.curso ?? escolhida.curso, anoLetivo: escolhida.anoLetivo,
          ucs: (pauta?.blocos ?? []).flatMap((b) => b.ucs.map((u) => ({ codigo: u.codigo, nome: u.nome, bloco: b.sigla }))),
          estatistica: pauta?.estatistica ?? null, semPauta: !pauta,
          estudantes: lista.map((e) => {
            const l = porId.get(e.id)
            return { id: e.id, nome: e.nome, numero: e.numero ?? '', posto: l?.estudante?.posto ?? e.posto ?? '', ramo: l?.estudante?.ramo ?? '', ucs: l?.ucs ?? {}, final: l?.final ?? null, mencao: l?.mencao ?? null, ordem: l?.ordem ?? null, homologado: Boolean(l?.homologado), ultimoAcesso: acessos[e.id] ?? null }
          }).sort((a, b) => (a.ordem ?? 9999) - (b.ordem ?? 9999) || a.nome.localeCompare(b.nome, 'pt')),
        }
      }
      res.json({ anos, anoLetivo: ano, turmas, turma })
    } catch (e) { next(e) }
  })
  // o retrato do sistema para o Comandante ver tudo num só lugar (cada parte à parte: uma que falhe não apaga as outras)
  r.post('/resumo', ...receber(z.object({}).passthrough()), async (req, res, next) => {
    try {
      const c = await comandante()
      const tentar = async (f) => { try { return await f() } catch { return null } }
      const temEscola = ['completo', 'escolar'].includes(sistema)
      const temSite = ['completo', 'site'].includes(sistema)
      const temBiblioteca = ['completo', 'biblioteca'].includes(sistema)
      const [escola, site, biblioteca, revista] = await Promise.all([
        temEscola ? tentar(async () => {
          const d = await servicos.indicadores.indicadores(c)
          const cursos = await nomesCursos()
          return {
            anoLetivo: d.anoLetivo, geral: d.geral,
            turmas: d.turmas.map((t) => ({ nome: t.nome, curso: cursos.get(t.curso) ?? t.curso, estudantes: t.estudantes, cadeiras: t.cadeiras, emRisco: t.emRisco, taxaAprovacao: t.taxaAprovacao, media: t.media, assiduidade: t.assiduidade })),
            risco: d.risco.slice(0, 15).map((x) => ({ nome: x.estudante.nome, turma: x.turma.nome, motivos: x.motivos.map((m) => m.texto) })),
            atrasos: d.atrasos.slice(0, 10).map((a) => ({ cadeira: `${a.cadeira.codigo} ${a.cadeira.nome}`, turma: a.turma, docentes: a.docentes, dias: a.diasAtraso, titulo: a.titulo ?? '' })),
            semDocente: d.cadeiras.filter((x) => x.semDocente).slice(0, 15).map((x) => `${x.codigo} ${x.nome} (${x.turma})`),
          }
        }) : null,
        temSite ? tentar(async () => {
          const d = await servicos.estatisticas.painel(c)
          return { totais: d.totais, rascunhos: d.rascunhos, visitas: d.visitas ?? null, porPublicar: (d.porPublicar ?? []).map((x) => ({ colecao: x.colecao, titulo: x.titulo, em: x.atualizado })), comentarios: (d.ultimosComentarios ?? []).map((x) => ({ nome: x.nome, texto: String(x.texto ?? '').slice(0, 200), sobre: x.tituloItem, em: x.criado_em ?? x.criadoEm })) }
        }) : null,
        temBiblioteca ? tentar(async () => {
          const d = await servicos.biblioteca.catalogo.resumo(c)
          const CAMPOS = ['obras', 'exemplares', 'ativos', 'atrasados', 'digitais', 'reservas', 'fisicas', 'perdidos', 'danificados', 'emprestimosMes', 'leitores', 'novasMes', 'porTipo']
          // as visitas marcadas no site: à espera da biblioteca (verificar os livros) e já encaminhadas ao Comandante
          const visitasPorVerificar = await servicos.biblioteca.agendamentos.contarPorConfirmar()
          const visitasPorDecidir = await servicos.biblioteca.agendamentos.contarEncaminhadas()
          return { ...Object.fromEntries(CAMPOS.map((k) => [k, d[k] ?? null])), nomesTipos: d.tipos ?? {}, visitasPorVerificar, visitasPorDecidir }
        }) : null,
        sistema === 'revista' ? tentar(() => servicos.revista.resumo(c)) : null,
      ])
      // a saúde deste sistema: a cópia de segurança de hoje, o último ensaio de restauro e a sincronização com o online
      const rep = contentor.replicacao ? await contentor.replicacao.estado().catch(() => null) : null
      const saude = {
        copia: servicos.copiasSeguranca?.estadoAutomatica?.() ?? null,
        teste: servicos.copiasSeguranca?.estadoEnsaio?.() ?? null,
        sincronizacao: rep ? { porEnviar: rep.porEnviar, pares: rep.pares.map((x) => ({ par: x.par, ultimaTroca: x.ultimaTroca, ultimoErro: x.ultimoErro })) } : null,
      }
      res.json({ sistema, nome: NOMES[sistema] ?? sistema, escola, site, biblioteca, revista, saude })
    } catch (e) { next(e) }
  })
  return r
}
