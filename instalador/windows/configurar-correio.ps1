<#
  O correio dos sistemas (SMTP): sem ele, nenhum e-mail sai — os avisos ao Comandante, as respostas aos visitantes da
  biblioteca, as notificações do portal por e-mail, as contas novas dos docentes.
  1. Pergunta o servidor de correio da Escola (ex.: mail.esg.emfaa.gov.ao), a porta (465 ou 587), a conta e a
     palavra-passe, e o endereço que aparece como remetente.
  2. Escreve SMTP_URL e EMAIL_REMETENTE na configuração de cada sistema instalado neste servidor (Gestão Escolar,
     Gestão do Site, Biblioteca, Comandante, Cibersegurança), com uma cópia do ficheiro antes, e reinicia-os.
  3. Verifica se o servidor de correio aceita a ligação.
  Depois, no painel: Segurança › «Correio» › «Enviar um e-mail de experiência».
  A palavra-passe não aparece no ecrã nem no relatório.
#>
$ErrorActionPreference = 'Stop'
$Pen = Split-Path -Parent $PSScriptRoot
$Reg = Join-Path $Pen 'registos'
New-Item -ItemType Directory -Force $Reg | Out-Null
$Carimbo = Get-Date -Format 'yyyyMMdd-HHmmss'
$Sistemas = @(
  @{ nome = 'Sistema de Gestão Escolar'; env = 'C:\ESG-Gestao-Escolar\config\escolar.env'; svc = 'ESG-Escolar' },
  @{ nome = 'Sistema de Gestão do Site'; env = 'C:\ESG-Gestao-Site\config\site.env'; svc = 'ESG-Site' },
  @{ nome = 'Sistema de Biblioteca'; env = 'C:\ESG-Biblioteca\config\biblioteca.env'; svc = 'ESG-Biblioteca' },
  @{ nome = 'Sistema do Comandante'; env = 'C:\ESG-Comandante\config\comandante.env'; svc = 'ESG-Comandante' },
  @{ nome = 'Sistema de Cibersegurança'; env = 'C:\ESG-Ciberseguranca\config\ciberseguranca.env'; svc = 'ESG-Ciberseguranca' }
)
$relatorio = @("CONFIGURAR O CORREIO — $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') — $env:COMPUTERNAME", '')
function Diz($t, $cor = 'Gray') { Write-Host $t -ForegroundColor $cor; $script:relatorio += $t }
function LerVar($f, $n) { if (Test-Path $f) { (Select-String -Path $f -Pattern "^$n=(.*)$" -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 1 } }

$instalados = @($Sistemas | Where-Object { Test-Path $_.env })
if (-not $instalados.Count) { Diz 'Nenhum sistema da Gestão está instalado neste servidor.' 'Red'; exit 1 }
Diz "Sistemas instalados: $(($instalados | ForEach-Object { $_.nome }) -join ', ')"
Diz ''
Write-Host 'O servidor de correio da Escola (peça os dados ao responsável pelo correio).' -ForegroundColor Cyan
$servidor = (Read-Host 'Servidor (ex.: mail.esg.emfaa.gov.ao)').Trim()
if (-not $servidor) { Diz 'Sem servidor: nada mudou.' 'Yellow'; exit 1 }
$porta = (Read-Host 'Porta [465]').Trim(); if (-not $porta) { $porta = '465' }
$conta = (Read-Host 'Conta (o endereço com que se entra no correio)').Trim()
$seguro = Read-Host 'Palavra-passe da conta' -AsSecureString
$senha = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro))
$remetente = (Read-Host "Remetente (o nome e o endereço que aparecem) [Escola Superior de Guerra <$conta>]").Trim()
if (-not $remetente) { $remetente = "Escola Superior de Guerra <$conta>" }

# smtps (ligação cifrada desde o início) na 465; smtp com STARTTLS nas outras
$esquema = if ($porta -eq '465') { 'smtps' } else { 'smtp' }
$cred = if ($conta) { "$([uri]::EscapeDataString($conta)):$([uri]::EscapeDataString($senha))@" } else { '' }
$url = "${esquema}://$cred${servidor}:$porta"

Diz ''
Diz "A verificar a ligação a ${servidor}:$porta…"
try {
  $c = New-Object Net.Sockets.TcpClient
  $tentativa = $c.BeginConnect($servidor, [int]$porta, $null, $null)
  if (-not $tentativa.AsyncWaitHandle.WaitOne(8000)) { throw 'não respondeu em 8 segundos' }
  $c.EndConnect($tentativa); $c.Close()
  Diz "  O servidor de correio responde na porta $porta." 'Green'
} catch {
  Diz "  ATENÇÃO: o servidor de correio não respondeu ($($_.Exception.Message)). A configuração fica gravada; confirme o endereço, a porta e a firewall." 'Yellow'
}

Diz ''
foreach ($s in $instalados) {
  $linhas = @(Get-Content $s.env -Encoding UTF8)
  Copy-Item $s.env "$($s.env).antes-correio-$Carimbo" -Force
  $novas = @($linhas | Where-Object { $_ -notmatch '^(SMTP_URL|EMAIL_REMETENTE)=' }) + @("SMTP_URL=$url", "EMAIL_REMETENTE=$remetente")
  [IO.File]::WriteAllLines($s.env, [string[]]$novas, (New-Object Text.UTF8Encoding $false))
  if (Get-Service $s.svc -ErrorAction SilentlyContinue) { Restart-Service $s.svc -Force -ErrorAction SilentlyContinue }
  Diz "  $($s.nome): correio configurado (cópia: $($s.env).antes-correio-$Carimbo); reiniciado." 'Green'
}
Diz ''
Diz "Remetente: $remetente · servidor: ${servidor}:$porta ($esquema)"
Diz 'Experimente agora no painel: Segurança › «Correio» › «Enviar um e-mail de experiência».' 'Cyan'
$f = Join-Path $Reg "CONFIGURAR-CORREIO-$Carimbo.txt"
[IO.File]::WriteAllLines($f, [string[]]$relatorio, (New-Object Text.UTF8Encoding $true))
Write-Host ''
Write-Host "Relatório: $f"
