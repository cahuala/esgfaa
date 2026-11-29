#!/usr/bin/env node
/*
  Gera a referência das rotas das duas APIs (docs/documentacao/API-GESTAO.md e API-PESSOAL.md) lendo os ficheiros
  de rotas: o método, o endereço, a validação (esquema zod), o serviço chamado e o comentário que está por cima.
  Assim a documentação nunca diverge do código: depois de mudar rotas, correr `node scripts/documentar-api.mjs`.
*/
import fs from 'node:fs'
import path from 'node:path'

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const ler = (f) => fs.readFileSync(path.join(raiz, f), 'utf8')

function rotasDe(ficheiro, prefixo, porSegmento = false) {
  const linhas = ler(ficheiro).split('\n')
  const rotas = []
  let seccao = ''
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
    const sec = l.match(/^\s*\/\/\s*-{3,}\s*(.+?)\s*-{3,}\s*$/)
    if (sec) { seccao = sec[1]; continue }
    const m = l.match(/^\s*(?:r|router)\.(get|post|put|patch|delete)\(\s*['`]([^'`]+)['`]/)
    if (!m) continue
    // o comentário imediatamente acima da rota
    const coment = []
    for (let k = i - 1; k >= 0 && /^\s*\/\//.test(linhas[k]); k--) {
      const t = linhas[k].replace(/^\s*\/\/\s?/, '').trim()
      if (/^-{3,}/.test(t)) break
      coment.unshift(t)
    }
    // o bloco da rota vai até à próxima rota
    let fim = i + 1
    while (fim < linhas.length && !/^\s*(?:r|router)\.(get|post|put|patch|delete|use)\(/.test(linhas[fim]) && fim - i < 40) fim++
    const bloco = linhas.slice(i, fim).join('\n')
    // a validação: o esquema de cada parte (params, query, body); um esquema escrito na própria rota diz-se assim
    const val = bloco.match(/validar\(\{(.*)/)
    const validacao = val ? ['params', 'query', 'body'].flatMap((k) => {
      const x = val[1].match(new RegExp(`\\b${k}\\s*:\\s*([\\w.]+)`))
      return x ? [`${k}: ${/^z\./.test(x[1]) || x[1] === 'z' ? 'esquema na rota' : x[1].replace(/^E\./, '').replace(/\.shape.*$/, '')}`] : []
    }).join(', ') : ''
    const chamada = bloco.match(/([\w.]+)\(\s*(?:ctx|u)\(req\)/) || bloco.match(/await\s+([\w.]+)\(/)
    const servico = chamada && !/^(res|req|validar|enviar)\b/.test(chamada[1]) ? chamada[1].replace(/^(servicos|s)\./, '') : ''
    const seg = m[2].split('/')[1] || ''
    rotas.push({
      seccao: porSegmento ? (seg.startsWith(':') ? 'geral' : seg || 'geral') : seccao, metodo: m[1].toUpperCase(), caminho: prefixo + (m[2] === '/' ? '' : m[2]),
      validacao, servico, descricao: coment.join(' '), robo: /exigirProva|provaRobo/.test(l), ficheiro: /enviarFicheiro|ficheiro\b/.test(l),
    })
  }
  return rotas
}

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ')
function tabela(rotas) {
  const grupos = new Map()
  for (const r of rotas) { const g = r.seccao || 'Geral'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(r) }
  let out = ''
  for (const [g, lista] of grupos) {
    out += `\n#### ${g.charAt(0).toUpperCase()}${g.slice(1)}\n\n| Método | Endereço | Validação | Serviço | Notas |\n|---|---|---|---|---|\n`
    for (const r of lista) {
      const notas = [r.descricao, r.robo ? 'pede a prova anti-robô' : '', r.ficheiro ? 'ficheiro' : ''].filter(Boolean).join(' · ')
      out += `| \`${r.metodo}\` | \`${esc(r.caminho)}\` | ${esc(r.validacao)} | ${r.servico ? `\`${esc(r.servico)}\`` : ''} | ${esc(notas)} |\n`
    }
  }
  return out
}

function documento(titulo, intro, partes) {
  let total = 0
  let corpo = ''
  for (const p of partes) {
    const rotas = rotasDe(p.ficheiro, p.prefixo, p.porSegmento)
    total += rotas.length
    corpo += `\n## ${p.titulo}\n\n${p.texto}\n\nFicheiro: [\`${p.ficheiro}\`](../../${p.ficheiro}) · ${rotas.length} rotas.\n${tabela(rotas)}`
  }
  return `# ${titulo}\n\n> Gerado por \`node scripts/documentar-api.mjs\` a partir do código (não editar à mão). ${total} rotas.\n\n${intro}\n${corpo}`
}

const GESTAO = [
  { titulo: 'Público (site e biblioteca no site)', ficheiro: 'api/src/interfaces/http/rotas/publico.js', prefixo: '/api/publico', texto: 'Sem sessão. Conteúdos do site, contactos, comentários e gostos, a biblioteca no site (catálogo aprovado pelo Comandante e marcação de visitas). Os formulários pedem a prova anti-robô (desafio de trabalho, sem serviços externos). Limite de pedidos por IP.' },
  { titulo: 'Painel de administração', ficheiro: 'api/src/interfaces/http/rotas/admin.js', prefixo: '/api/admin', texto: 'Sessão do painel em cookie HttpOnly (`/api/admin/entrar`), só a partir das redes internas configuradas (`PAINEL_REDES`). Cada serviço confirma a permissão do papel (`actor.exigir("recurso.acao")`): as regras estão no servidor, não no menu. Os papéis que a exigem só passam do perfil depois de ligar a verificação em dois passos.' },
  { titulo: 'Académico (Repartição de Administração Escolar)', ficheiro: 'api/src/interfaces/http/rotas/secretaria.js', prefixo: '/api/admin/academico', texto: 'Dentro do painel. Anos lectivos, cursos, planos, turmas, cadeiras, matrículas, notas e pautas, homologação, documentos académicos, diplomas, horários, salas.' },
  { titulo: 'Biblioteca (painel do bibliotecário)', ficheiro: 'api/src/interfaces/http/rotas/biblioteca.js', prefixo: '/api/admin/biblioteca', texto: 'Dentro do painel, permissões `biblioteca.ver` e `biblioteca.gerir`. Catálogo, exemplares, empréstimos, reservas, leitores, salas de leitura, sugestões, inventário, relatórios, horário, planta e visitas.' },
  { titulo: 'Integridade académica', ficheiro: 'api/src/interfaces/http/rotas/integridade.js', prefixo: '/api/admin/integridade', texto: 'Dentro do painel, permissões `integridade.ver` e `integridade.gerir`.' },
  { titulo: 'Traduções', ficheiro: 'api/src/interfaces/http/rotas/traducoes.js', prefixo: '/api/admin/traducoes', texto: 'Dentro do painel. Textos da interface e tradução automática (LibreTranslate local).' },
  { titulo: 'Portal académico (estudantes e docentes)', ficheiro: 'api/src/interfaces/http/rotas/portal.js', prefixo: '/api/portal', texto: 'Sessão do portal em cookie HttpOnly. O que cada um vê é decidido no servidor pela matrícula (estudante) ou pela docência da cadeira (regente, assistente).' },
  { titulo: 'Pacotes SCORM e H5P', ficheiro: 'api/src/interfaces/http/rotas/pacotes.js', prefixo: '/api/pacotes', texto: 'Endereço assinado e temporário (8 horas), criado pelo portal para quem tem acesso à atividade.' },
  { titulo: 'LTI 1.3 (ferramentas externas)', ficheiro: 'api/src/interfaces/http/rotas/lti.js', prefixo: '/api/lti', texto: 'O portal é a plataforma LTI: publica as chaves (JWKS) e assina (RS256) o pedido de entrada na ferramenta.' },
  { titulo: 'Integração com o Sistema de Pessoal', ficheiro: 'api/src/interfaces/http/rotas/integracao.js', prefixo: '/api/integracao', texto: 'Só entre servidores: pedidos assinados com HMAC-SHA256 e a hora (janela de 5 minutos), com o segredo partilhado `INTEGRACAO_SEGREDO`. O Pessoal envia as pessoas (docentes e estudantes), os cargos e quem assina.' },
  { titulo: 'Replicação entre sistemas', ficheiro: 'api/src/interfaces/http/rotas/replicacao.js', prefixo: '/api/replicacao', texto: 'Só no servidor online. Cada sistema interno (Gestão Escolar, Site, Biblioteca) troca as alterações das tabelas de que é dono (ver `api/src/dominio/replicacao/donos.js`) num pedido assinado com HMAC.' },
]
const PESSOAL = [
  { titulo: 'API do Sistema de Gestão de Pessoal', ficheiro: 'api-pessoal/src/http/rotas.js', prefixo: '/api', porSegmento: true, texto: 'Só na rede interna. Sessão em cookie HttpOnly; depois de autenticar, `podeNaRota(papel, método, caminho)` decide antes de chegar ao serviço (por área: ver nas leituras, alterar nas escritas), e os serviços voltam a confirmar o que é sensível. Todas as alterações ficam na auditoria.' },
  { titulo: 'Consulta das fichas pelos outros sistemas', ficheiro: 'api-pessoal/src/http/integracao.js', prefixo: '/api/integracao', texto: 'Só a Gestão Escolar e a Biblioteca, na rede interna, em pedido assinado (INTEGRACAO_CHAVE, cabeçalhos X-Esg-*). Devolve os dados pessoais pedidos, sem os guardar do outro lado; cada consulta fica na auditoria.' },
  { titulo: 'Relógios de ponto (protocolo ADMS/iclock)', ficheiro: 'api-pessoal/src/http/aparelhosPonto.js', prefixo: '/iclock', texto: 'Os relógios biométricos enviam as marcações. Só aceita aparelhos registados (número de série) e das redes configuradas.' },
]

const pasta = path.join(raiz, 'docs/documentacao')
fs.mkdirSync(pasta, { recursive: true })
fs.writeFileSync(path.join(pasta, 'API-GESTAO.md'), documento('Referência da API da Gestão Escolar, Site, Biblioteca e Portal (`api/`)',
  'Um só código (`api/`) serve vários sistemas separados, conforme `SISTEMA` (escolar, site, biblioteca, ciberseguranca, online): cada um só monta as rotas que lhe pertencem (ver `api/src/interfaces/http/app.js`). Respostas em JSON; erros como `{ "erro": "mensagem", "codigo": "..." }` com o estado HTTP certo (400 validação, 401 sem sessão, 403 sem permissão, 404, 409 conflito, 429 limite). As entradas são validadas com zod (`api/src/interfaces/http/esquemas.js`); a coluna «Validação» diz que esquema valida os parâmetros (`params`), a consulta (`query`) e o corpo (`body`).', GESTAO))
fs.writeFileSync(path.join(pasta, 'API-PESSOAL.md'), documento('Referência da API do Sistema de Gestão de Pessoal (`api-pessoal/`)',
  'Servidor próprio, só na rede interna, com base de dados própria. Respostas em JSON; erros como `{ "erro": "mensagem", "codigo": "..." }`. Validação com zod (`api-pessoal/src/http/esquemas.js`).', PESSOAL))
console.log('docs/documentacao/API-GESTAO.md e API-PESSOAL.md gerados')
