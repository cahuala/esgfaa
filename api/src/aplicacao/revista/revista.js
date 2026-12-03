import crypto from 'node:crypto'
import nodemailer from 'nodemailer'
import { Conflito, ErroValidacao, NaoEncontrado, SemPermissao } from '../../dominio/comum/erros.js'
import sanitizeHtml from 'sanitize-html'
import { limparTexto } from '../../dominio/comum/texto.js'

/*
  O Sistema da Revista (SISTEMA=revista, no servidor do site, com a sua base de dados):
    configuração — o nome, o endereço, as línguas, a periodicidade, o ISSN, o e-mail (envio e leitura) e os directores;
    secções      — Dossiê, Estratégia, Entrevista, Curiosidades… com o nome em cada língua, a cor e a ordem;
    textos       — o que as instituições militares e civis enviam (pela página pública ou registado pela secretaria a
                   partir de um e-mail), com um código para o autor acompanhar;
    avaliação    — os avaliadores escolhidos pelo editor dão o parecer às cegas (não vêem os autores);
    decisão      — cada director aprova, pede correcções ou recusa; o texto só é aceite com o «sim» de todos os
                   directores (configuração); uma recusa recusa; um pedido de correcções devolve ao autor, que envia a
                   versão corrigida (nova ronda de decisão).
  Os artigos ficam só aqui; o site recebe apenas os números publicados.
*/
export const LINGUAS_REVISTA = ['pt', 'ru', 'en', 'es', 'fr']
export const TIPOS_PECA = {
  artigo: 'Artigo científico', entrevista: 'Entrevista', curiosidades: 'Curiosidades', perfil: 'Perfil', vida: 'Vida da Escola',
  efemerides: 'Efemérides', infografia: 'Infografia', recensao: 'Recensão', galeria: 'Galeria', glossario: 'Glossário', agenda: 'Agenda',
}
export const ESTADOS = {
  recebida: 'Recebido', em_avaliacao: 'Em avaliação', em_decisao: 'À espera da decisão dos directores', correcoes: 'Correcções pedidas ao autor',
  aceite: 'Aceite', recusada: 'Recusado', retirada: 'Retirado pelo autor',
}
const CHAVE_CONFIG = 'revista-configuracao'
// a equipa editorial (vê os textos com os autores); o avaliador não está nela: só vê, às cegas, o que lhe pedem
// (o «revista.ver» vem com qualquer permissão da revista, por isso não chega para a ficha completa)
const EQUIPA = ['revista.gerir', 'revista.editar', 'revista.decidir', 'revista.traduzir', 'revista.paginar']
// as secções iniciais (como na amostra aprovada); mudam-se no painel
export const SECCOES_INICIAIS = [
  [{ pt: 'Dossiê', ru: 'Досье', en: 'Dossier', es: 'Dosier', fr: 'Dossier' }, '#a5121b', ['artigo']],
  [{ pt: 'Estratégia', ru: 'Стратегия', en: 'Strategy', es: 'Estrategia', fr: 'Stratégie' }, '#1d4e6e', ['artigo']],
  [{ pt: 'Doutrina', ru: 'Доктрина', en: 'Doctrine', es: 'Doctrina', fr: 'Doctrine' }, '#4a5b25', ['artigo']],
  [{ pt: 'Cooperação Angola–Rússia', ru: 'Сотрудничество Ангола–Россия', en: 'Angola–Russia Cooperation', es: 'Cooperación Angola–Rusia', fr: 'Coopération Angola–Russie' }, '#7a1f4e', ['artigo', 'entrevista']],
  [{ pt: 'História militar', ru: 'Военная история', en: 'Military history', es: 'Historia militar', fr: 'Histoire militaire' }, '#7a4a22', ['artigo', 'efemerides']],
  [{ pt: 'Entrevista', ru: 'Интервью', en: 'Interview', es: 'Entrevista', fr: 'Entretien' }, '#b27400', ['entrevista', 'perfil']],
  [{ pt: 'Vida da Escola', ru: 'Жизнь Школы', en: 'School life', es: 'Vida de la Escuela', fr: 'Vie de l’École' }, '#2f6f6a', ['vida', 'galeria', 'agenda']],
  [{ pt: 'Curiosidades', ru: 'Любопытно', en: 'Did you know?', es: 'Curiosidades', fr: 'Le saviez-vous ?' }, '#0e7a6d', ['curiosidades', 'glossario', 'infografia']],
  [{ pt: 'Recensões', ru: 'Рецензии', en: 'Reviews', es: 'Reseñas', fr: 'Recensions' }, '#555048', ['recensao']],
  [{ pt: 'Para autores', ru: 'Авторам', en: 'For authors', es: 'Para autores', fr: 'Pour les auteurs' }, '#121212', ['agenda']],
]
const CONFIG_INICIAL = {
  nome: 'Revista da Escola Superior de Guerra', subtitulo: 'Estratégia · Segurança · Defesa', edicao: 'Edição Angola — Rússia',
  endereco: '', issn: '', periodicidade: 'semestral', linguas: LINGUAS_REVISTA, linguaOrigem: 'pt',
  email: { remetente: '', smtpServidor: '', smtpPorta: 587, smtpSeguro: false, smtpUtilizador: '', smtpSenha: '', imapServidor: '', imapPorta: 993, imapUtilizador: '', imapSenha: '' },
  aprovadores: [], avaliadoresPorTexto: 2, prazoAvaliacaoDias: 21,
  normas: 'Só se aceitam textos não classificados. Envie o texto em Word (.docx) ou PDF, com o resumo, as palavras-chave e os autores.',
}
const texto = (v, max, campo, rotulo, { min = 0 } = {}) => {
  const t = limparTexto(String(v ?? '')).slice(0, max)
  if (t.length < min) throw new ErroValidacao(min > 1 ? `${rotulo}: pelo menos ${min} caracteres.` : `${rotulo}: obrigatório.`, { campo })
  return t
}
// o resumo vem do editor do formulário (formatado, como no Word): fica só a formatação do texto; o tamanho conta no texto
const RESUMO_HTML = { allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'li', 'blockquote'], allowedAttributes: { p: ['style'] }, allowedStyles: { p: { 'text-align': [/^(left|right|center|justify)$/] } } }
export const textoDoResumo = (html) => sanitizeHtml(String(html ?? ''), { allowedTags: [], allowedAttributes: {} }).replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
function resumoFormatado(v) {
  const t = String(v ?? '')
  if (!/<[a-z][\s\S]*>/i.test(t)) return limparTexto(t).slice(0, 4000)
  const html = sanitizeHtml(t.slice(0, 40_000), RESUMO_HTML).trim()
  if (textoDoResumo(html).length > 4000) throw new ErroValidacao('O resumo tem no máximo 4000 caracteres.', { campo: 'resumo' })
  return textoDoResumo(html) ? html : ''
}
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e ?? '').trim())
const cor = (c) => (/^#[0-9a-f]{6}$/i.test(String(c ?? '')) ? String(c).toLowerCase() : null)
const TIPOS_TEXTO = new Set(['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])

export class ServicoRevista {
  constructor({ prisma, paginas, utilizadores, papeis, auditoria, relogio, privados, cifraDados, correio, registar = () => {} }) {
    Object.assign(this, { prisma, paginas, utilizadores, papeis, auditoria, relogio, privados, cifraDados, correio, registar })
  }

  // ---------- configuração ----------
  async #config() {
    const g = (await this.paginas.ler(CHAVE_CONFIG)) ?? {}
    return { ...CONFIG_INICIAL, ...g, tipos: g.tipos && Object.keys(g.tipos).length ? g.tipos : TIPOS_PECA, email: { ...CONFIG_INICIAL.email, ...(g.email ?? {}) } }
  }

  // os tipos de peça (artigo, entrevista, recensão…): mudam-se no painel, como as secções
  async tipos() {
    return (await this.#config()).tipos
  }

  /*
    Guardar os tipos de peça: { chave: nome }. Um tipo novo leva uma chave feita do nome; um tipo que já tem textos
    (ou que está numa secção) não se apaga — muda-se o nome.
  */
  async guardarTipos(ctx, lista) {
    ctx.actor.exigir('revista.gerir')
    const atual = await this.tipos()
    if (!Array.isArray(lista) || !lista.length || lista.length > 40) throw new ErroValidacao('Indique de 1 a 40 tipos de texto.', { campo: 'tipos' })
    const chave = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30)
    const novos = {}
    for (const x of lista) {
      const nome = texto(x?.nome, 60, 'tipos', 'Nome do tipo', { min: 2 })
      let k = x?.chave && atual[x.chave] ? x.chave : chave(nome)
      if (!k) throw new ErroValidacao(`«${nome}»: escreva um nome com letras.`, { campo: 'tipos' })
      while (novos[k] && x?.chave !== k) k = `${k}_2`
      novos[k] = nome
    }
    for (const k of Object.keys(atual).filter((k) => !novos[k])) {
      const usados = await this.prisma.revistaSubmissao.count({ where: { tipo: k } })
      const emSeccao = (await this.prisma.revistaSeccao.findMany({ select: { tipos: true } })).some((x) => (x.tipos ?? []).includes(k))
      if (usados || emSeccao) throw new Conflito(`O tipo «${atual[k]}» tem ${usados ? `${usados} texto(s)` : 'secções'}: não se apaga (mude-lhe o nome).`)
    }
    const g = (await this.paginas.ler(CHAVE_CONFIG)) ?? {}
    await this.paginas.guardar(CHAVE_CONFIG, { ...g, tipos: novos }, ctx.actor.id)
    await this.auditoria.registar(ctx, { acao: 'revista_tipos', colecao: 'revista', alvoTitulo: Object.values(novos).join(', ') })
    return novos
  }

  // sem as palavras-passe (só se diz se estão definidas)
  async configuracao(ctx) {
    ctx.actor.exigir(...EQUIPA)
    const c = await this.#config()
    const { smtpSenha, imapSenha, ...email } = c.email
    const directores = await this.#comPermissao('revista.decidir')
    return {
      ...c, email: { ...email, smtpSenhaDefinida: Boolean(smtpSenha), imapSenhaDefinida: Boolean(imapSenha) },
      emailLigado: Boolean(c.email.smtpServidor && c.email.remetente), directores, tipos: c.tipos, estados: ESTADOS, todasLinguas: LINGUAS_REVISTA,
    }
  }

  async guardarConfiguracao(ctx, d) {
    ctx.actor.exigir('revista.gerir')
    const atual = await this.#config()
    const e = d.email ?? {}
    const linguas = Array.isArray(d.linguas) ? LINGUAS_REVISTA.filter((l) => d.linguas.includes(l)) : atual.linguas
    if (!linguas.includes('pt')) linguas.unshift('pt')
    const directores = new Set((await this.#comPermissao('revista.decidir')).map((u) => u.id))
    const aprovadores = Array.isArray(d.aprovadores) ? [...new Set(d.aprovadores.map(Number))].filter((id) => directores.has(id)) : atual.aprovadores
    const porta = (v, padrao) => { const n = Number(v ?? padrao); return Number.isInteger(n) && n > 0 && n < 65536 ? n : padrao }
    const senha = (nova, antiga) => (nova === undefined || nova === null ? antiga : nova === '' ? '' : this.cifraDados.cifrar(String(nova).slice(0, 200)))
    if (e.remetente && !emailValido(e.remetente)) throw new ErroValidacao('O e-mail da revista não é válido.', { campo: 'remetente' })
    const nova = {
      nome: texto(d.nome ?? atual.nome, 150, 'nome', 'Nome da revista', { min: 3 }),
      subtitulo: texto(d.subtitulo ?? atual.subtitulo, 150, 'subtitulo', 'Subtítulo'),
      edicao: texto(d.edicao ?? atual.edicao, 150, 'edicao', 'Edição'),
      endereco: texto(d.endereco ?? atual.endereco, 200, 'endereco', 'Endereço'),
      issn: texto(d.issn ?? atual.issn, 20, 'issn', 'ISSN'),
      periodicidade: ['mensal', 'trimestral', 'quadrimestral', 'semestral', 'anual'].includes(d.periodicidade) ? d.periodicidade : atual.periodicidade,
      linguas, linguaOrigem: 'pt', aprovadores,
      avaliadoresPorTexto: Math.min(5, Math.max(1, Number(d.avaliadoresPorTexto ?? atual.avaliadoresPorTexto) || 2)),
      prazoAvaliacaoDias: Math.min(120, Math.max(3, Number(d.prazoAvaliacaoDias ?? atual.prazoAvaliacaoDias) || 21)),
      normas: texto(d.normas ?? atual.normas, 4000, 'normas', 'Normas'),
      email: {
        remetente: texto(e.remetente ?? atual.email.remetente, 200, 'remetente', 'E-mail'),
        smtpServidor: texto(e.smtpServidor ?? atual.email.smtpServidor, 200, 'smtpServidor', 'Servidor de envio'),
        smtpPorta: porta(e.smtpPorta, atual.email.smtpPorta), smtpSeguro: e.smtpSeguro === undefined ? atual.email.smtpSeguro : Boolean(e.smtpSeguro),
        smtpUtilizador: texto(e.smtpUtilizador ?? atual.email.smtpUtilizador, 200, 'smtpUtilizador', 'Utilizador'),
        smtpSenha: senha(e.smtpSenha, atual.email.smtpSenha),
        imapServidor: texto(e.imapServidor ?? atual.email.imapServidor, 200, 'imapServidor', 'Servidor de leitura'),
        imapPorta: porta(e.imapPorta, atual.email.imapPorta),
        imapUtilizador: texto(e.imapUtilizador ?? atual.email.imapUtilizador, 200, 'imapUtilizador', 'Utilizador'),
        imapSenha: senha(e.imapSenha, atual.email.imapSenha),
      },
    }
    await this.paginas.guardar(CHAVE_CONFIG, nova, ctx.actor.id)
    await this.auditoria.registar(ctx, { acao: 'configurar_revista', colecao: 'revista', alvoTitulo: nova.nome })
    return this.configuracao(ctx)
  }

  // um e-mail de ensaio para o próprio, com a configuração guardada
  async testarEmail(ctx, para) {
    ctx.actor.exigir('revista.gerir')
    if (!emailValido(para)) throw new ErroValidacao('Indique um e-mail válido para o ensaio.', { campo: 'para' })
    const c = await this.#config()
    if (!c.email.smtpServidor || !c.email.remetente) throw new ErroValidacao('Preencha primeiro o servidor de envio e o e-mail da revista, e guarde.')
    const ok = await this.#enviar(c, para, `${c.nome}: e-mail de ensaio`, 'Este é um e-mail de ensaio do Sistema da Revista. Se o recebeu, o envio está bem configurado.', { lancar: true })
    return { enviado: ok }
  }

  async #enviar(c, para, assunto, corpo, { lancar = false } = {}) {
    const e = c.email
    try {
      if (e.smtpServidor && e.remetente) {
        const t = nodemailer.createTransport({ host: e.smtpServidor, port: e.smtpPorta, secure: Boolean(e.smtpSeguro), auth: e.smtpUtilizador ? { user: e.smtpUtilizador, pass: e.smtpSenha ? this.cifraDados.decifrar(e.smtpSenha) : '' } : undefined, connectionTimeout: 15_000 })
        await t.sendMail({ from: `"${c.nome}" <${e.remetente}>`, to: para, subject: assunto, text: corpo })
        return true
      }
      // sem o e-mail da revista configurado: o correio do sistema (em memória, nos testes e no desenvolvimento)
      return await this.correio.enviar({ para, assunto, texto: corpo })
    } catch (erro) {
      this.registar({ nivel: 'erro', mensagem: 'Revista: falha ao enviar e-mail', para, erro: erro.message })
      if (lancar) throw new ErroValidacao(`O servidor de e-mail recusou: ${erro.message}`)
      return false
    }
  }

  // as contas deste sistema com uma permissão (pelo papel ou pelas permissões próprias)
  async #comPermissao(permissao) {
    const papeis = new Map((await this.papeis.listar()).map((p) => [p.id, p.permissoes]))
    return (await this.utilizadores.listar()).filter((u) => u.ativo && (u.papel === 'administrador' || (u.permissoes ?? papeis.get(u.papel) ?? []).includes(permissao)))
      .map((u) => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel, cargo: u.cargo ?? '' }))
  }

  async equipa(ctx) {
    ctx.actor.exigir(...EQUIPA)
    const [avaliadores, directores] = await Promise.all([this.#comPermissao('revista.avaliar'), this.#comPermissao('revista.decidir')])
    return { avaliadores, directores }
  }

  // ---------- secções ----------
  async seccoes(ctx = null) {
    if (ctx) ctx.actor.exigir('revista.ver', 'revista.avaliar')
    if (!(await this.prisma.revistaSeccao.count())) {
      await this.prisma.revistaSeccao.createMany({ data: SECCOES_INICIAIS.map(([nome, c, tipos], i) => ({ nome, cor: c, tipos, ordem: i })) })
    }
    const l = await this.prisma.revistaSeccao.findMany({ orderBy: [{ ordem: 'asc' }, { id: 'asc' }], include: { _count: { select: { submissoes: true } } } })
    return l.map(({ _count, ...s }) => ({ ...s, textos: _count.submissoes }))
  }

  async guardarSeccao(ctx, id, d) {
    ctx.actor.exigir('revista.gerir')
    const atual = id ? await this.prisma.revistaSeccao.findUnique({ where: { id } }) : null
    if (id && !atual) throw new NaoEncontrado('Secção não encontrada.')
    const tiposValidos = await this.tipos()
    const nome = Object.fromEntries(LINGUAS_REVISTA.map((l) => [l, texto(d.nome?.[l] ?? atual?.nome?.[l] ?? '', 80, `nome.${l}`, 'Nome')]))
    if (nome.pt.length < 2) throw new ErroValidacao('O nome da secção em português é obrigatório.', { campo: 'nome.pt' })
    const dados = {
      nome, cor: cor(d.cor) ?? atual?.cor ?? '#a5121b', ativa: d.ativa === undefined ? atual?.ativa ?? true : Boolean(d.ativa),
      ordem: Number.isInteger(d.ordem) ? d.ordem : atual?.ordem ?? (await this.prisma.revistaSeccao.count()),
      tipos: Array.isArray(d.tipos) ? d.tipos.filter((t) => tiposValidos[t]) : atual?.tipos ?? [],
    }
    const s = atual ? await this.prisma.revistaSeccao.update({ where: { id }, data: dados }) : await this.prisma.revistaSeccao.create({ data: dados })
    await this.auditoria.registar(ctx, { acao: atual ? 'editar_seccao_revista' : 'criar_seccao_revista', colecao: 'revista', alvoId: s.id, alvoTitulo: nome.pt })
    return this.seccoes(ctx)
  }

  async ordenarSeccoes(ctx, ids) {
    ctx.actor.exigir('revista.gerir')
    for (const [i, id] of ids.entries()) await this.prisma.revistaSeccao.update({ where: { id: Number(id) }, data: { ordem: i } }).catch(() => {})
    return this.seccoes(ctx)
  }

  async apagarSeccao(ctx, id) {
    ctx.actor.exigir('revista.gerir')
    const s = await this.prisma.revistaSeccao.findUnique({ where: { id }, include: { _count: { select: { submissoes: true } } } })
    if (!s) throw new NaoEncontrado('Secção não encontrada.')
    if (s._count.submissoes) throw new Conflito('A secção tem textos: desactive-a em vez de a apagar.')
    await this.prisma.revistaSeccao.delete({ where: { id } })
    await this.auditoria.registar(ctx, { acao: 'apagar_seccao_revista', colecao: 'revista', alvoId: id, alvoTitulo: s.nome?.pt ?? '' })
    return this.seccoes(ctx)
  }

  // ---------- página pública: as normas e as secções (para o formulário de envio) ----------
  async infoPublica() {
    const c = await this.#config()
    const seccoes = (await this.seccoes()).filter((s) => s.ativa).map((s) => ({ id: s.id, nome: s.nome, cor: s.cor, tipos: s.tipos }))
    return { nome: c.nome, subtitulo: c.subtitulo, edicao: c.edicao, normas: c.normas, linguas: c.linguas, tipos: c.tipos, seccoes, issn: c.issn, periodicidade: c.periodicidade, endereco: c.endereco }
  }

  #codigo() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const b = crypto.randomBytes(6)
    return `RV-${this.relogio.agora().getFullYear()}-${[...b].map((x) => abc[x % abc.length]).join('')}`
  }

  #confirmarFicheiro(f) {
    if (!f) throw new ErroValidacao('Junte o texto (Word ou PDF).', { campo: 'ficheiro' })
    if (!TIPOS_TEXTO.has(f.tipo) || (this.privados?.confirmarTipo && !this.privados.confirmarTipo(f.caminho, f.tipo))) {
      this.privados?.apagar(f.caminho)
      throw new ErroValidacao('O texto tem de ser um documento Word (.docx, .doc) ou PDF.', { campo: 'ficheiro' })
    }
  }

  /*
    Um texto novo: pela página pública (origem «sistema») ou registado pela secretaria a partir de um e-mail (origem
    «email», com o actor). Devolve o código para o autor acompanhar.
  */
  async receber(ctx, d, ficheiro) {
    const pelaSecretaria = Boolean(ctx?.actor)
    if (pelaSecretaria) ctx.actor.exigir('revista.editar')
    try {
      this.#confirmarFicheiro(ficheiro)
      const tiposAgora = await this.tipos()
      const tipo = tiposAgora[d.tipo] ? d.tipo : (tiposAgora.artigo ? 'artigo' : Object.keys(tiposAgora)[0])
      const contactoEmail = String(d.contactoEmail ?? '').trim().toLowerCase().slice(0, 200)
      if (!emailValido(contactoEmail)) throw new ErroValidacao('Indique um e-mail de contacto válido.', { campo: 'contactoEmail' })
      const autores = (Array.isArray(d.autores) ? d.autores : []).slice(0, 12).map((a) => ({
        nome: texto(a?.nome, 150, 'autores', 'Nome do autor'), instituicao: texto(a?.instituicao, 200, 'autores', 'Instituição'),
        email: emailValido(a?.email) ? String(a.email).trim().toLowerCase() : '', orcid: /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(String(a?.orcid ?? '')) ? a.orcid : '',
      })).filter((a) => a.nome.length >= 3)
      if (!autores.length) throw new ErroValidacao('Indique pelo menos um autor (nome completo).', { campo: 'autores' })
      const seccaoId = Number(d.seccaoId) || null
      if (seccaoId && !(await this.prisma.revistaSeccao.findUnique({ where: { id: seccaoId } }))) throw new ErroValidacao('Secção desconhecida.', { campo: 'seccaoId' })
      const c = await this.#config()
      const dados = {
        codigo: this.#codigo(), tipo, seccaoId,
        titulo: texto(d.titulo, 300, 'titulo', 'Título', { min: 5 }), resumo: resumoFormatado(d.resumo),
        palavras: texto(d.palavras, 300, 'palavras', 'Palavras-chave'), lingua: c.linguas.includes(d.lingua) ? d.lingua : 'pt',
        autores, instituicao: texto(d.instituicao || autores[0].instituicao, 200, 'instituicao', 'Instituição'),
        contactoNome: texto(d.contactoNome || autores[0].nome, 150, 'contactoNome', 'Nome'), contactoEmail,
        origem: pelaSecretaria ? (d.origem === 'painel' ? 'painel' : 'email') : 'sistema',
        notas: pelaSecretaria ? texto(d.notas, 2000, 'notas', 'Notas') : '',
      }
      if (tipo === 'artigo' && textoDoResumo(dados.resumo).length < 50) throw new ErroValidacao('O resumo do artigo deve ter pelo menos 50 caracteres.', { campo: 'resumo' })
      const s = await this.prisma.revistaSubmissao.create({
        data: { ...dados, ficheiros: { create: { versao: 1, nome: ficheiro.nome, caminho: this.privados.relativo(ficheiro.caminho), tipo: ficheiro.tipo, tamanho: ficheiro.tamanho ?? 0, enviadoPor: pelaSecretaria ? 'secretaria' : 'autor' } } },
      })
      await this.auditoria.registar(ctx ?? { actor: null, ip: d.ip }, { acao: 'receber_texto_revista', colecao: 'revista', alvoId: s.id, alvoTitulo: `${s.codigo} — ${s.titulo}`, detalhes: { origem: s.origem, instituicao: s.instituicao } })
      await this.#enviar(c, contactoEmail, `${c.nome}: recebemos o seu texto (${s.codigo})`,
        `Recebemos o texto «${s.titulo}». O código do envio é ${s.codigo}: guarde-o para acompanhar o estado na página da revista (com este e-mail).\n\n${c.nome}`)
      return { codigo: s.codigo, id: s.id }
    } catch (e) {
      // o ficheiro só fica se o texto foi gravado
      if (ficheiro?.caminho) this.privados?.apagar(ficheiro.caminho)
      throw e
    }
  }

  async #doAutor(codigo, email) {
    const s = await this.prisma.revistaSubmissao.findUnique({ where: { codigo: String(codigo ?? '').trim().toUpperCase() }, include: { avaliacoes: true, decisoes: true, ficheiros: { orderBy: { versao: 'asc' } }, seccao: true } })
    // a mesma resposta para «não existe» e «e-mail errado» (não se adivinham códigos)
    if (!s || s.contactoEmail !== String(email ?? '').trim().toLowerCase()) throw new NaoEncontrado('Não encontrámos nenhum envio com esse código e esse e-mail.')
    return s
  }

  /*
    A área do autor (com o código e o e-mail): o estado, o percurso do texto (recebido, avaliação às cegas, decisão
    dos directores, decisão final) com as datas, as versões que enviou, os comentários dos avaliadores de cada ronda
    (sem os nomes) e as observações da direcção, e a carta da decisão. Nunca os nomes dos avaliadores nem dos directores.
  */
  async estadoParaAutor({ codigo, email }) {
    const s = await this.#doAutor(codigo, email)
    const rondaAvaliada = Math.max(0, ...s.avaliacoes.filter((a) => a.estado === 'entregue').map((a) => a.ronda))
    const comentarios = ['correcoes', 'recusada', 'aceite'].includes(s.estado)
      ? s.avaliacoes.filter((a) => a.estado === 'entregue' && a.ronda === rondaAvaliada && a.paraAutor).map((a, i) => ({ de: `Avaliador ${i + 1}`, texto: a.paraAutor }))
      : []
    const motivos = s.decisoes.filter((d) => d.ronda === s.ronda && d.decisao !== 'aprovar' && d.motivo).map((d) => d.motivo)
    // os comentários e as observações de cada ronda já decidida (a ronda em curso só quando já tem decisão)
    const rondas = []
    for (let r = 1; r <= s.ronda; r++) {
      const dec = s.decisoes.filter((d) => d.ronda === r)
      const fechada = r < s.ronda || ['correcoes', 'recusada', 'aceite'].includes(s.estado)
      if (!fechada) continue
      const av = s.avaliacoes.filter((a) => a.ronda === r && a.estado === 'entregue' && a.paraAutor)
      const resultado = r < s.ronda ? 'correcoes' : s.estado
      rondas.push({ ronda: r, resultado, resultadoNome: ESTADOS[resultado], em: dec.length ? dec.map((d) => d.em).sort((x, y) => x - y).at(-1) : null, comentarios: av.map((a, i) => ({ de: `Avaliador ${i + 1}`, texto: a.paraAutor })), observacoes: dec.filter((d) => d.decisao !== 'aprovar' && d.motivo).map((d) => d.motivo) })
    }
    // o percurso: cada passo com a data em que aconteceu (sem quem)
    const primeiraAv = s.avaliacoes.map((a) => a.pedidaEm).sort((x, y) => x - y)[0] ?? null
    const ultimoParecer = s.avaliacoes.filter((a) => a.entregueEm).map((a) => a.entregueEm).sort((x, y) => x - y).at(-1) ?? null
    const decidido = ['aceite', 'recusada'].includes(s.estado)
    const ordem = ['recebida', 'em_avaliacao', 'em_decisao', 'decidido']
    const agora = decidido ? 3 : s.estado === 'correcoes' ? 2 : Math.max(0, ordem.indexOf(s.estado))
    const passos = [
      { chave: 'recebida', nome: 'Recebido', em: s.criadoEm },
      { chave: 'em_avaliacao', nome: 'Avaliação às cegas', em: primeiraAv, nota: s.avaliacoes.length ? `${s.avaliacoes.filter((a) => a.estado === 'entregue').length} parecer(es) entregue(s)` : '' },
      { chave: 'em_decisao', nome: 'Decisão dos directores', em: ultimoParecer, nota: s.estado === 'correcoes' ? 'Pedidas correcções: envie a versão corrigida' : '' },
      { chave: 'decidido', nome: s.estado === 'recusada' ? 'Não aceite' : 'Aceite para publicação', em: decidido ? s.decisoes.map((d) => d.em).sort((x, y) => x - y).at(-1) ?? s.atualizadoEm : null },
    ].map((p, i) => ({ ...p, estado: i < agora || (i === agora && decidido) ? 'feito' : i === agora ? 'atual' : 'por_fazer' }))
    const tipos = await this.tipos()
    return {
      codigo: s.codigo, titulo: s.titulo, estado: s.estado, estadoNome: ESTADOS[s.estado], recebidoEm: s.criadoEm, atualizadoEm: s.atualizadoEm, ronda: s.ronda,
      tipo: tipos[s.tipo] ?? s.tipo, seccao: s.seccao?.nome ?? null, lingua: s.lingua, instituicao: s.instituicao, autores: (s.autores ?? []).map((a) => ({ nome: a.nome, instituicao: a.instituicao ?? '' })), contactoNome: s.contactoNome,
      versoes: s.ficheiros.map((f) => ({ versao: f.versao, nome: f.nome, em: f.criadoEm, porAutor: f.enviadoPor === 'autor' })),
      passos, rondas, comentarios, motivos, podeCorrigir: s.estado === 'correcoes',
      // a carta da decisão (quando há decisão): o texto para imprimir no site
      carta: ['correcoes', 'recusada', 'aceite'].includes(s.estado) ? { decisao: s.estado, em: rondas.at(-1)?.em ?? s.atualizadoEm, observacoes: motivos, comentarios } : null,
    }
  }

  // a versão corrigida, quando os directores a pediram: nova ronda de decisão
  async corrigir({ codigo, email, nota }, ficheiro) {
    try {
      const s = await this.#doAutor(codigo, email)
      if (s.estado !== 'correcoes') throw new Conflito('Este envio não está à espera de correcções.')
      this.#confirmarFicheiro(ficheiro)
      const versao = (await this.prisma.revistaFicheiro.count({ where: { submissaoId: s.id } })) + 1
      await this.prisma.$transaction([
        this.prisma.revistaFicheiro.create({ data: { submissaoId: s.id, versao, nome: ficheiro.nome, caminho: this.privados.relativo(ficheiro.caminho), tipo: ficheiro.tipo, tamanho: ficheiro.tamanho ?? 0, enviadoPor: 'autor' } }),
        this.prisma.revistaSubmissao.update({ where: { id: s.id }, data: { estado: 'em_decisao', ronda: s.ronda + 1, notas: nota ? `${s.notas}\n[Versão ${versao}] ${texto(nota, 1500, 'nota', 'Nota')}`.trim() : s.notas } }),
      ])
      await this.auditoria.registar({ actor: null }, { acao: 'corrigir_texto_revista', colecao: 'revista', alvoId: s.id, alvoTitulo: `${s.codigo} — versão ${versao}` })
      await this.#avisarDirectores(s, `A versão corrigida de «${s.titulo}» (${s.codigo}) está à espera da sua decisão.`)
      return this.estadoParaAutor({ codigo, email })
    } catch (e) {
      if (ficheiro?.caminho) this.privados?.apagar(ficheiro.caminho)
      throw e
    }
  }

  // ---------- painel: os textos ----------
  async listar(ctx, { estado = '', q = '' } = {}) {
    ctx.actor.exigir(...EQUIPA)
    const termo = String(q).trim()
    const l = await this.prisma.revistaSubmissao.findMany({
      where: { ...(estado ? { estado } : {}), ...(termo ? { OR: [{ titulo: { contains: termo, mode: 'insensitive' } }, { codigo: { contains: termo.toUpperCase() } }, { instituicao: { contains: termo, mode: 'insensitive' } }] } : {}) },
      include: { seccao: true, avaliacoes: { select: { estado: true, ronda: true } }, decisoes: { select: { decisao: true, ronda: true, utilizadorId: true } } }, orderBy: { criadoEm: 'desc' }, take: 500,
    })
    const contagem = Object.fromEntries((await this.prisma.revistaSubmissao.groupBy({ by: ['estado'], _count: true })).map((g) => [g.estado, g._count]))
    return {
      contagem,
      textos: l.map((s) => ({
        id: s.id, codigo: s.codigo, titulo: s.titulo, tipo: s.tipo, estado: s.estado, ronda: s.ronda, instituicao: s.instituicao, origem: s.origem, criadoEm: s.criadoEm, atualizadoEm: s.atualizadoEm,
        seccao: s.seccao ? { id: s.seccao.id, nome: s.seccao.nome, cor: s.seccao.cor } : null,
        pareceres: `${s.avaliacoes.filter((a) => a.ronda === s.ronda && a.estado === 'entregue').length}/${s.avaliacoes.filter((a) => a.ronda === s.ronda && a.estado !== 'recusou').length}`,
        aprovacoes: s.decisoes.filter((d) => d.ronda === s.ronda && d.decisao === 'aprovar').length,
        euDecidi: s.decisoes.some((d) => d.ronda === s.ronda && d.utilizadorId === ctx.actor.id),
      })),
    }
  }

  async #submissao(id) {
    const s = await this.prisma.revistaSubmissao.findUnique({ where: { id }, include: { seccao: true, ficheiros: { orderBy: { versao: 'asc' } }, avaliacoes: { orderBy: [{ ronda: 'asc' }, { id: 'asc' }] }, decisoes: { orderBy: [{ ronda: 'asc' }, { em: 'asc' }] } } })
    if (!s) throw new NaoEncontrado('Texto não encontrado.')
    return s
  }

  async ficha(ctx, id) {
    ctx.actor.exigir(...EQUIPA)
    const s = await this.#submissao(id)
    const c = await this.#config()
    const directores = await this.#comPermissao('revista.decidir')
    const precisam = c.aprovadores.length ? directores.filter((d) => c.aprovadores.includes(d.id)) : directores.slice(0, 1)
    return {
      ...s, ficheiros: s.ficheiros.map(({ caminho, ...f }) => (void caminho, f)), estadoNome: ESTADOS[s.estado], tipoNome: (await this.tipos())[s.tipo] ?? s.tipo,
      aprovadoresNecessarios: c.aprovadores.length ? precisam.map((d) => ({ id: d.id, nome: d.nome })) : [],
      podeDecidir: ctx.actor.pode('revista.decidir') && s.estado === 'em_decisao' && !s.decisoes.some((d) => d.ronda === s.ronda && d.utilizadorId === ctx.actor.id),
    }
  }

  async editar(ctx, id, d) {
    ctx.actor.exigir('revista.editar')
    const s = await this.#submissao(id)
    const dados = {}
    if (d.titulo !== undefined) dados.titulo = texto(d.titulo, 300, 'titulo', 'Título', { min: 5 })
    if (d.tipo !== undefined && (await this.tipos())[d.tipo]) dados.tipo = d.tipo
    if (d.seccaoId !== undefined) dados.seccaoId = Number(d.seccaoId) || null
    if (d.notas !== undefined) dados.notas = texto(d.notas, 4000, 'notas', 'Notas')
    await this.prisma.revistaSubmissao.update({ where: { id: s.id }, data: dados })
    return this.ficha(ctx, id)
  }

  // o ficheiro de uma versão: a equipa; o avaliador só o do texto que lhe pediram
  async ficheiro(ctx, id, ficheiroId) {
    const s = await this.#submissao(id)
    const f = s.ficheiros.find((x) => x.id === ficheiroId)
    if (!f) throw new NaoEncontrado('Ficheiro não encontrado.')
    const daEquipa = EQUIPA.some((p) => ctx.actor.pode(p))
    const avaliador = s.avaliacoes.some((a) => a.avaliadorId === ctx.actor.id && a.estado !== 'recusou')
    if (!daEquipa && !(ctx.actor.pode('revista.avaliar') && avaliador)) throw new SemPermissao('Não pode abrir este ficheiro.')
    const ext = f.nome.includes('.') ? f.nome.slice(f.nome.lastIndexOf('.')) : ''
    // o avaliador recebe-o sem o nome original (pode ter o nome do autor)
    return { caminho: this.privados.absoluto(f.caminho), tipo: f.tipo, nome: daEquipa ? f.nome : `${s.codigo}-v${f.versao}${ext}` }
  }

  /*
    A secretaria encaminha: «avaliar» (com os avaliadores escolhidos), «decisao» (directamente aos directores — as
    peças que não são artigos científicos: entrevistas, curiosidades…) ou «recusar» (fora das normas, com o motivo).
  */
  async encaminhar(ctx, id, { acao, avaliadores = [], prazo = null, motivo = '' }) {
    ctx.actor.exigir('revista.editar')
    const s = await this.#submissao(id)
    const c = await this.#config()
    if (['aceite', 'recusada', 'retirada'].includes(s.estado)) throw new Conflito(`O texto já está ${ESTADOS[s.estado].toLowerCase()}.`)
    if (acao === 'recusar') {
      const m = texto(motivo, 2000, 'motivo', 'Motivo', { min: 10 })
      await this.prisma.revistaSubmissao.update({ where: { id }, data: { estado: 'recusada', notas: `${s.notas}\n[Recusado na recepção] ${m}`.trim() } })
      await this.prisma.revistaDecisao.create({ data: { submissaoId: id, utilizadorId: ctx.actor.id, nome: ctx.actor.nome ?? '', decisao: 'recusar', motivo: m, ronda: s.ronda } })
      await this.#enviar(c, s.contactoEmail, `${c.nome}: o seu texto (${s.codigo})`, `O texto «${s.titulo}» não pôde ser aceite: ${m}\n\n${c.nome}`)
    } else if (acao === 'decisao') {
      await this.prisma.revistaSubmissao.update({ where: { id }, data: { estado: 'em_decisao' } })
      await this.#avisarDirectores(s, `O texto «${s.titulo}» (${s.codigo}) está à espera da sua decisão.`)
    } else if (acao === 'avaliar') {
      const possiveis = new Map((await this.#comPermissao('revista.avaliar')).map((u) => [u.id, u]))
      const escolhidos = [...new Set(avaliadores.map(Number))].filter((x) => possiveis.has(x))
      if (!escolhidos.length) throw new ErroValidacao('Escolha pelo menos um avaliador.', { campo: 'avaliadores' })
      const dataPrazo = prazo && /^\d{4}-\d{2}-\d{2}$/.test(prazo) ? new Date(`${prazo}T12:00:00Z`) : new Date(this.relogio.agora().getTime() + c.prazoAvaliacaoDias * 86_400_000)
      for (const a of escolhidos) {
        await this.prisma.revistaAvaliacao.upsert({
          where: { submissaoId_avaliadorId_ronda: { submissaoId: id, avaliadorId: a, ronda: s.ronda } },
          create: { submissaoId: id, avaliadorId: a, avaliador: possiveis.get(a).nome, ronda: s.ronda, prazo: dataPrazo }, update: {},
        })
        await this.#enviar(c, possiveis.get(a).email, `${c.nome}: pedido de avaliação (${s.codigo})`, `Pedimos-lhe a avaliação de um texto submetido à revista («${s.titulo}»). Prazo: ${dataPrazo.toISOString().slice(0, 10)}. Entre no Sistema da Revista, em «As minhas avaliações».\n\n${c.nome}`)
      }
      await this.prisma.revistaSubmissao.update({ where: { id }, data: { estado: 'em_avaliacao' } })
    } else throw new ErroValidacao('Acção desconhecida.')
    await this.auditoria.registar(ctx, { acao: `encaminhar_revista_${acao}`, colecao: 'revista', alvoId: id, alvoTitulo: `${s.codigo} — ${s.titulo}` })
    return this.ficha(ctx, id)
  }

  async tirarAvaliador(ctx, id, avaliacaoId) {
    ctx.actor.exigir('revista.editar')
    const a = await this.prisma.revistaAvaliacao.findUnique({ where: { id: avaliacaoId } })
    if (!a || a.submissaoId !== id) throw new NaoEncontrado('Avaliação não encontrada.')
    if (a.estado === 'entregue') throw new Conflito('O parecer já foi entregue: não se tira.')
    await this.prisma.revistaAvaliacao.delete({ where: { id: avaliacaoId } })
    return this.ficha(ctx, id)
  }

  // ---------- avaliador (às cegas) ----------
  async minhasAvaliacoes(ctx) {
    ctx.actor.exigir('revista.avaliar')
    const l = await this.prisma.revistaAvaliacao.findMany({ where: { avaliadorId: ctx.actor.id }, include: { submissao: { include: { seccao: true } } }, orderBy: { pedidaEm: 'desc' } })
    const tiposA = await this.tipos()
    return l.map((a) => ({ id: a.id, estado: a.estado, parecer: a.parecer, prazo: a.prazo, ronda: a.ronda, pedidaEm: a.pedidaEm, entregueEm: a.entregueEm, codigo: a.submissao.codigo, titulo: a.submissao.titulo, tipo: tiposA[a.submissao.tipo] ?? a.submissao.tipo, seccao: a.submissao.seccao?.nome?.pt ?? '' }))
  }

  // o que o avaliador vê: o título, o resumo, as palavras-chave e o ficheiro — nunca os autores nem a instituição
  async avaliacao(ctx, avaliacaoId) {
    ctx.actor.exigir('revista.avaliar')
    const a = await this.prisma.revistaAvaliacao.findUnique({ where: { id: avaliacaoId }, include: { submissao: { include: { seccao: true, ficheiros: { orderBy: { versao: 'desc' } } } } } })
    if (!a || a.avaliadorId !== ctx.actor.id) throw new NaoEncontrado('Avaliação não encontrada.')
    const s = a.submissao
    const f = s.ficheiros[0]
    return {
      id: a.id, estado: a.estado, parecer: a.parecer, paraAutor: a.paraAutor, paraEditor: a.paraEditor, prazo: a.prazo, ronda: a.ronda,
      texto: { id: s.id, codigo: s.codigo, titulo: s.titulo, resumo: s.resumo, palavras: s.palavras, lingua: s.lingua, tipo: (await this.tipos())[s.tipo] ?? s.tipo, seccao: s.seccao?.nome?.pt ?? '', ficheiroId: f?.id ?? null, versao: f?.versao ?? 1 },
    }
  }

  async entregarParecer(ctx, avaliacaoId, { parecer, paraAutor = '', paraEditor = '', recusar = false }) {
    ctx.actor.exigir('revista.avaliar')
    const a = await this.prisma.revistaAvaliacao.findUnique({ where: { id: avaliacaoId }, include: { submissao: true } })
    if (!a || a.avaliadorId !== ctx.actor.id) throw new NaoEncontrado('Avaliação não encontrada.')
    if (a.estado !== 'pedida') throw new Conflito('Esta avaliação já foi entregue.')
    if (recusar) {
      await this.prisma.revistaAvaliacao.update({ where: { id: a.id }, data: { estado: 'recusou', entregueEm: this.relogio.agora(), paraEditor: texto(paraEditor, 2000, 'paraEditor', 'Motivo') } })
    } else {
      if (!['aceitar', 'correcoes', 'recusar'].includes(parecer)) throw new ErroValidacao('Escolha o parecer: aceitar, pedir correcções ou recusar.', { campo: 'parecer' })
      await this.prisma.revistaAvaliacao.update({ where: { id: a.id }, data: { estado: 'entregue', parecer, entregueEm: this.relogio.agora(), paraAutor: texto(paraAutor, 8000, 'paraAutor', 'Comentários para o autor', { min: parecer === 'aceitar' ? 0 : 20 }), paraEditor: texto(paraEditor, 4000, 'paraEditor', 'Comentários para o editor') } })
    }
    await this.auditoria.registar(ctx, { acao: recusar ? 'recusar_avaliacao_revista' : 'entregar_parecer_revista', colecao: 'revista', alvoId: a.submissaoId, alvoTitulo: a.submissao.codigo })
    return this.avaliacao(ctx, avaliacaoId)
  }

  // ---------- decisão dos directores ----------
  async #avisarDirectores(s, mensagem) {
    const c = await this.#config()
    const directores = await this.#comPermissao('revista.decidir')
    const quem = c.aprovadores.length ? directores.filter((d) => c.aprovadores.includes(d.id)) : directores
    for (const d of quem) if (emailValido(d.email) && !/@pessoal\.interno$/.test(d.email)) await this.#enviar(c, d.email, `${c.nome}: decisão pendente (${s.codigo})`, `${mensagem}\n\nEntre no Sistema da Revista, em «Textos».`)
  }

  /*
    Cada director decide uma vez por ronda: «aprovar», «correcoes» (devolve ao autor) ou «recusar», com o motivo
    (obrigatório para correcções e recusa). Aceite = todos os directores da configuração aprovaram (sem directores
    configurados, basta um).
  */
  async decidir(ctx, id, { decisao, motivo = '' }) {
    ctx.actor.exigir('revista.decidir')
    const s = await this.#submissao(id)
    if (s.estado !== 'em_decisao') throw new Conflito('Este texto não está à espera da decisão dos directores.')
    if (!['aprovar', 'correcoes', 'recusar'].includes(decisao)) throw new ErroValidacao('Decisão desconhecida.')
    if (s.decisoes.some((d) => d.ronda === s.ronda && d.utilizadorId === ctx.actor.id)) throw new Conflito('Já decidiu sobre este texto.')
    const c = await this.#config()
    if (c.aprovadores.length && !c.aprovadores.includes(ctx.actor.id)) throw new SemPermissao('Não é um dos directores que decidem sobre os textos (Configuração da revista).')
    const m = texto(motivo, 4000, 'motivo', 'Motivo', { min: decisao === 'aprovar' ? 0 : 10 })
    await this.prisma.revistaDecisao.create({ data: { submissaoId: id, utilizadorId: ctx.actor.id, nome: ctx.actor.nome ?? '', decisao, motivo: m, ronda: s.ronda } })
    const daRonda = [...s.decisoes.filter((d) => d.ronda === s.ronda), { utilizadorId: ctx.actor.id, decisao }]
    let estado = null
    if (decisao === 'recusar') estado = 'recusada'
    else if (decisao === 'correcoes') estado = 'correcoes'
    else {
      const precisam = c.aprovadores.length ? c.aprovadores : [ctx.actor.id]
      if (precisam.every((x) => daRonda.some((d) => d.utilizadorId === x && d.decisao === 'aprovar'))) estado = 'aceite'
    }
    if (estado) {
      await this.prisma.revistaSubmissao.update({ where: { id }, data: { estado } })
      const avisos = {
        aceite: `O texto «${s.titulo}» foi aceite pela direcção da revista. Segue agora para a revisão, a tradução e a paginação.`,
        correcoes: `A direcção da revista pede correcções ao texto «${s.titulo}». Veja os comentários na página da revista (com o código ${s.codigo} e este e-mail) e envie lá a versão corrigida.`,
        recusada: `O texto «${s.titulo}» não foi aceite pela direcção da revista. Veja os motivos na página da revista (com o código ${s.codigo} e este e-mail).`,
      }
      await this.#enviar(c, s.contactoEmail, `${c.nome}: decisão sobre o seu texto (${s.codigo})`, `${avisos[estado]}\n\n${c.nome}`)
    }
    await this.auditoria.registar(ctx, { acao: `decidir_revista_${decisao}`, colecao: 'revista', alvoId: id, alvoTitulo: `${s.codigo} — ${s.titulo}` })
    return this.ficha(ctx, id)
  }

  // o painel inicial: os números de cada estado e o que espera por mim
  async resumo(ctx) {
    ctx.actor.exigir('revista.ver', 'revista.avaliar')
    const contagem = Object.fromEntries((await this.prisma.revistaSubmissao.groupBy({ by: ['estado'], _count: true })).map((g) => [g.estado, g._count]))
    const minhasAvaliacoes = ctx.actor.pode('revista.avaliar') ? await this.prisma.revistaAvaliacao.count({ where: { avaliadorId: ctx.actor.id, estado: 'pedida' } }) : 0
    let porDecidir = 0
    if (ctx.actor.pode('revista.decidir')) {
      const l = await this.prisma.revistaSubmissao.findMany({ where: { estado: 'em_decisao' }, select: { ronda: true, decisoes: { select: { utilizadorId: true, ronda: true } } } })
      porDecidir = l.filter((s) => !s.decisoes.some((d) => d.ronda === s.ronda && d.utilizadorId === ctx.actor.id)).length
    }
    if (!EQUIPA.some((p) => ctx.actor.pode(p))) return { contagem, minhasAvaliacoes, porDecidir, estados: ESTADOS }
    // o painel editorial: o ano, a aceitação, o tempo até à decisão, as avaliações em atraso, as línguas, as instituições
    const agora = this.relogio.agora()
    const inicioAno = new Date(Date.UTC(agora.getUTCFullYear(), 0, 1))
    const todos = await this.prisma.revistaSubmissao.findMany({ select: { id: true, codigo: true, titulo: true, estado: true, lingua: true, instituicao: true, tipo: true, criadoEm: true, atualizadoEm: true, seccao: { select: { nome: true, cor: true } }, decisoes: { select: { em: true }, orderBy: { em: 'desc' }, take: 1 } }, orderBy: { criadoEm: 'desc' } })
    const decididos = todos.filter((x) => ['aceite', 'recusada'].includes(x.estado))
    const dias = decididos.map((x) => ((x.decisoes[0]?.em ?? x.atualizadoEm) - x.criadoEm) / 86_400_000).filter((d) => d >= 0)
    const contar = (f) => { const m = {}; for (const x of todos) { const k = f(x) || '—'; m[k] = (m[k] ?? 0) + 1 } return Object.entries(m).sort((a, b) => b[1] - a[1]) }
    const atrasadas = await this.prisma.revistaAvaliacao.count({ where: { estado: 'pedida', prazo: { lt: agora } } })
    const numeros = await this.prisma.revistaNumero.findMany({ orderBy: { numero: 'desc' }, take: 6, select: { id: true, numero: true, titulo: true, data: true, estado: true, _count: { select: { itens: true } } } })
    return {
      contagem, minhasAvaliacoes, porDecidir, estados: ESTADOS,
      total: todos.length, desteAno: todos.filter((x) => x.criadoEm >= inicioAno).length,
      aceitacao: decididos.length ? Math.round((decididos.filter((x) => x.estado === 'aceite').length / decididos.length) * 100) : null,
      diasAteDecisao: dias.length ? Math.round(dias.reduce((a, b) => a + b, 0) / dias.length) : null,
      avaliacoesAtrasadas: atrasadas,
      porLingua: contar((x) => x.lingua), porInstituicao: contar((x) => x.instituicao).slice(0, 8), porSeccao: contar((x) => x.seccao?.nome?.pt),
      numeros: numeros.map(({ _count, ...n }) => ({ ...n, textos: _count.itens })),
      ultimos: todos.slice(0, 8).map((x) => ({ id: x.id, codigo: x.codigo, titulo: x.titulo, estado: x.estado, instituicao: x.instituicao, lingua: x.lingua, criadoEm: x.criadoEm, seccao: x.seccao })),
    }
  }
}
