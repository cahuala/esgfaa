import { ErroValidacao, NaoEncontrado } from '../dominio/comum/erros.js'
import { limparPermissoes } from '../dominio/identidade/permissoes.js'

/*
  Avisos a quem trabalha no painel, mesmo com o sistema fechado: no telemóvel e no computador (Web Push, o padrão
  dos navegadores — sem serviço contratado) e por e-mail. Cada pessoa liga os avisos em cada aparelho seu.
  Ex.: o bibliotecário recebe cada pedido de visita que chega do site.
  Uma falha de envio nunca estraga a acção que originou o aviso.
*/
export class ServicoAvisosEquipa {
  constructor({ prisma, utilizadores, papeis, correio = null, push = null, registar = () => {} }) {
    Object.assign(this, { prisma, utilizadores, papeis, correio, push, registar })
  }

  // ---------- este aparelho ----------

  chave() {
    if (!this.push) throw new NaoEncontrado('Os avisos no aparelho não estão disponíveis neste servidor.')
    return { chave: this.push.chavePublica }
  }

  async estado(ctx) {
    return { disponivel: Boolean(this.push), aparelhos: await this.prisma.subscricaoPainel.count({ where: { utilizadorId: ctx.actor.id } }), email: Boolean(this.correio?.real) }
  }

  async subscrever(ctx, { endpoint, keys, aparelho = '' }) {
    if (!this.push) throw new NaoEncontrado('Os avisos no aparelho não estão disponíveis neste servidor.')
    if (!/^https:\/\//.test(String(endpoint || '')) || !keys?.p256dh || !keys?.auth) throw new ErroValidacao('Subscrição inválida.', { campo: 'endpoint' })
    const dados = { utilizadorId: ctx.actor.id, p256dh: String(keys.p256dh), auth: String(keys.auth), aparelho: String(aparelho).slice(0, 80) }
    await this.prisma.subscricaoPainel.upsert({ where: { endpoint }, create: { endpoint, ...dados }, update: dados })
    return this.estado(ctx)
  }

  async cancelar(ctx, { endpoint }) {
    await this.prisma.subscricaoPainel.deleteMany({ where: { endpoint: String(endpoint || ''), utilizadorId: ctx.actor.id } })
    return this.estado(ctx)
  }

  // «Experimentar»: um aviso só para os aparelhos de quem pediu
  async experimentar(ctx) {
    const n = await this.#enviarPush([ctx.actor.id], { titulo: 'Avisos ligados', texto: 'Este aparelho vai receber os avisos do sistema, mesmo com ele fechado.', ligacao: '/' })
    return { enviados: n }
  }

  // ---------- quem recebe ----------

  // contas ativas do painel que têm a permissão (as da conta ou, sem elas, as do papel)
  async destinatarios(permissao) {
    const papeis = new Map((await this.papeis.listar()).map((p) => [p.id, p.permissoes]))
    return (await this.utilizadores.listar()).filter((u) => {
      if (!u.ativo || u.aprovacao) return false
      const tem = u.permissoes ? limparPermissoes(u.permissoes) : papeis.get(u.papel) ?? []
      return tem.includes(permissao)
    })
  }

  /*
    aviso: { permissao, titulo, texto, ligacao, assunto?, emails? }
    Telemóvel/computador: quem tem a permissão e ligou os avisos. E-mail: os endereços indicados ou, sem eles, as
    contas com a permissão (sem o Administrador). Devolve quantos aparelhos e e-mails receberam.
  */
  async avisar({ permissao, titulo, texto, ligacao = '/', assunto = '', emails = [], semEmail = false }) {
    const r = { aparelhos: 0, emails: 0 }
    try {
      const contas = await this.destinatarios(permissao)
      if (this.push) r.aparelhos = await this.#enviarPush(contas.map((u) => u.id), { titulo, texto, ligacao })
      if (this.correio?.real && !semEmail) {
        const para = emails.length ? emails : contas.filter((u) => u.papel !== 'administrador').map((u) => u.email)
        for (const email of [...new Set(para)]) {
          const ok = await this.correio.enviar({ para: email, assunto: `[ESG] ${assunto || titulo}`, texto: `${titulo}\n\n${texto}\n\nAbra o sistema para tratar.\n\nEscola Superior de Guerra — aviso automático.` })
            .then(() => true).catch((e) => { this.registar({ nivel: 'erro', mensagem: 'Falha no aviso por e-mail à equipa', erro: e.message }); return false })
          if (ok) r.emails++
        }
      }
    } catch (e) {
      this.registar({ nivel: 'erro', mensagem: 'Falha nos avisos à equipa', erro: e.message })
    }
    return r
  }

  /*
    Um pedido de documento de um estudante (feito no portal): avisa a Repartição nos aparelhos (sem e-mail: são
    muitos e já aparecem no menu). Só os pedidos por tratar e recentes (a primeira troca traz os antigos).
  */
  async pedidoDocumento(id, agora = new Date()) {
    const p = await this.prisma.pedido.findUnique({ where: { id: Number(id) }, include: { estudante: { select: { nome: true } } } })
    if (!p || p.estado !== 'pendente' || agora.getTime() - new Date(p.criadoEm).getTime() > 24 * 3600 * 1000) return null
    return this.avisar({ permissao: 'academico.gerir', titulo: 'Novo pedido de documento', texto: `${p.estudante?.nome ?? 'Estudante'}: ${p.tipo}`, ligacao: '/academico/pedidos', semEmail: true })
  }

  // um aviso nos aparelhos destas contas (quem já escolheu a quem avisar)
  enviarAparelhos(ids, carga) {
    return this.#enviarPush(ids, carga).catch((e) => { this.registar({ nivel: 'erro', mensagem: 'Falha nos avisos nos aparelhos', erro: e.message }); return 0 })
  }

  // um aviso por aparelho; os aparelhos que já não aceitam saem da lista
  async #enviarPush(ids, carga) {
    if (!this.push || !ids.length) return 0
    let n = 0
    for (const s of await this.prisma.subscricaoPainel.findMany({ where: { utilizadorId: { in: ids } } })) {
      const r = await this.push.enviar(s, carga).catch((e) => {
        this.registar({ nivel: 'aviso', mensagem: 'Aviso no aparelho não entregue', erro: e.message })
        return 'falhou'
      })
      if (r === 'expirada') await this.prisma.subscricaoPainel.deleteMany({ where: { endpoint: s.endpoint } })
      if (r === 'ok') n++
    }
    return n
  }
}
