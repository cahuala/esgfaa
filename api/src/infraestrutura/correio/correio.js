import nodemailer from 'nodemailer'

/*
  Envio de e-mails do portal. Com SMTP_URL configurado usa esse servidor (smtp:// ou smtps://);
  sem ele, guarda os e-mails em memória (desenvolvimento e testes) — nada sai do servidor.
*/
export function criarCorreio({ smtp, remetente, registar = () => {} }) {
  if (!smtp) return new CorreioEmMemoria()
  const transporte = nodemailer.createTransport(smtp)
  // o servidor e a porta (sem a conta nem a palavra-passe), para o ecrã do correio
  let servidor = ''
  try { const u = new URL(smtp); servidor = `${u.hostname}:${u.port || (u.protocol === 'smtps:' ? 465 : 587)}` } catch { /* endereço estranho */ }
  return {
    real: true,
    servidor,
    remetente,
    // o e-mail de experiência: aqui o erro volta a quem pediu (não fica só no registo)
    async experimentar(para) {
      await transporte.sendMail({ from: remetente, to: para, subject: 'Escola Superior de Guerra — e-mail de experiência', text: 'Este e-mail confirma que o sistema já consegue enviar correio: os avisos e as respostas por e-mail passam a sair.\n\nEscola Superior de Guerra — aviso automático.' })
      return true
    },
    async enviar({ para, assunto, texto, html }) {
      try {
        await transporte.sendMail({ from: remetente, to: para, subject: assunto, text: texto, html })
        return true
      } catch (erro) {
        registar({ nivel: 'erro', mensagem: 'Falha ao enviar e-mail', para, erro: erro.message })
        return false
      }
    },
  }
}

export class CorreioEmMemoria {
  constructor() {
    this.real = false
    this.enviados = []
  }

  async enviar(mensagem) {
    this.enviados.push(mensagem)
    if (this.enviados.length > 500) this.enviados.shift()
    return true
  }
}
