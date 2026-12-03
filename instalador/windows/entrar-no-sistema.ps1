<#
  Entrar nos sistemas da ESG instalados neste servidor (Gestão Escolar, Gestão do Site, Biblioteca, Cibersegurança, Sistema do Comandante):
  1. mostra o endereço certo do painel de cada um (com a porta: cada sistema tem a sua; sem ela abre-se outro sistema)
     e se o serviço está a correr;
  2. se se pedir, dá uma palavra-passe nova ao administrador de um deles (quando ninguém consegue entrar).
  A palavra-passe só aparece no ecrã: não fica escrita no pendrive nem no servidor.
#>
$ErrorActionPreference = 'Stop'
$Sistemas = @(
  @{ n = 1; nome = 'Sistema de Gestão Escolar'; pasta = 'C:\ESG-Gestao-Escolar'; env = 'escolar.env'; svc = 'ESG-Escolar' },
  @{ n = 2; nome = 'Sistema de Gestão do Site'; pasta = 'C:\ESG-Gestao-Site'; env = 'site.env'; svc = 'ESG-Site' },
  @{ n = 3; nome = 'Sistema de Biblioteca'; pasta = 'C:\ESG-Biblioteca'; env = 'biblioteca.env'; svc = 'ESG-Biblioteca' },
  @{ n = 4; nome = 'Sistema de Cibersegurança'; pasta = 'C:\ESG-Ciberseguranca'; env = 'ciberseguranca.env'; svc = 'ESG-Ciberseguranca' },
  @{ n = 5; nome = 'Sistema do Comandante'; pasta = 'C:\ESG-Comandante'; env = 'comandante.env'; svc = 'ESG-Comandante' }
)
function LerVar($f, $k) { (Select-String -Path $f -Pattern "^$k=(.*)$" -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 1 }
$ip = (Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress | Select-Object -First 1

Write-Host ''
Write-Host 'SISTEMAS INSTALADOS NESTE SERVIDOR' -ForegroundColor Cyan
Write-Host '(o painel abre-se SEMPRE com /painel/ no fim e com a porta do sistema)' -ForegroundColor Cyan
$instalados = @()
foreach ($s in $Sistemas) {
  $env = Join-Path $s.pasta "config\$($s.env)"
  if (-not (Test-Path $env)) { continue }
  $instalados += $s
  $end = LerVar $env 'ENDERECO'
  $porta = LerVar $env 'PORTA_WEB'
  $url = if ($porta -and $porta -ne '443') { "https://${end}:$porta/painel/" } else { "https://$end/painel/" }
  $porIp = if ($ip) { if ($porta -and $porta -ne '443') { "https://${ip}:$porta/painel/" } else { "https://$ip/painel/" } } else { '' }
  $estado = @(Get-Service -Name "$($s.svc)", "$($s.svc)-Web" -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Name): $(if ($_.Status -eq 'Running') { 'a correr' } else { 'PARADO' })" }) -join ' · '
  Write-Host ''
  Write-Host "  [$($s.n)] $($s.nome)" -ForegroundColor Green
  Write-Host "      Painel:            $url"
  if ($porIp) { Write-Host "      Pelo IP (sem DNS): $porIp   (o navegador avisa do certificado: avançar)" }
  Write-Host "      Administrador:     $(LerVar $env 'ADMIN_EMAIL')"
  Write-Host "      Serviços:          $estado"
}
if (-not $instalados.Count) { Write-Host '  Nenhum sistema da ESG instalado neste servidor.' -ForegroundColor Yellow; exit 0 }

Write-Host ''
Write-Host 'Nos outros computadores, o nome (ex.: biblioteca.esg.emfaa.gov.ao) tem de estar no DNS da Escola;' -ForegroundColor DarkGray
Write-Host 'enquanto não estiver, use o endereço pelo IP. Sem a porta e sem /painel/ abre-se outro sistema (ou o site).' -ForegroundColor DarkGray
Write-Host ''
# a verificação em dois passos foi retirada em todos os sistemas (decisão da Escola): desliga-se já aqui, sem esperar
# pelas actualizações (o Sistema de Pessoal só a deixa de pedir depois do seu ACTUALIZAR de 30/11/2026 ou mais recente)
$todos = @($Sistemas | ForEach-Object { @{ nome = $_.nome; env = (Join-Path $_.pasta "config\$($_.env)"); svc = $_.svc } }) + @(@{ nome = 'Sistema de Pessoal'; env = 'C:\ESG-Pessoal\config\pessoal.env'; svc = 'ESG-Pessoal' })
$com2 = @($todos | Where-Object { (Test-Path $_.env) -and -not (@(Get-Content $_.env -Encoding UTF8) -contains 'DOIS_FATORES=nao') })
if ($com2.Count) {
  $r = "$(Read-Host "A verificação em dois passos ainda está ligada em $($com2.Count) sistema(s): $(($com2 | ForEach-Object { $_.nome }) -join ', '). Desligar já? (S/n)")".Trim()
  if ($r -notmatch '^[nN]') {
    foreach ($x in $com2) {
      $l = @(Get-Content $x.env -Encoding UTF8 | Where-Object { $_ -notmatch '^DOIS_FATORES=' }) + 'DOIS_FATORES=nao'
      [IO.File]::WriteAllLines($x.env, [string[]]$l, (New-Object Text.UTF8Encoding $false))
      if (Get-Service $x.svc -ErrorAction SilentlyContinue) { Restart-Service $x.svc -Force -ErrorAction SilentlyContinue }
      Write-Host "  $($x.nome): verificação em dois passos desligada (reiniciado)" -ForegroundColor Green
    }
    Write-Host ''
  }
} else { Write-Host 'A verificação em dois passos já está desligada em todos os sistemas.' -ForegroundColor Green; Write-Host '' }

$q = "$(Read-Host 'Dar uma palavra-passe nova ao administrador de qual sistema? (número; Enter = nenhum)')".Trim()
if (-not $q) { exit 0 }
$s = $instalados | Where-Object { "$($_.n)" -eq $q } | Select-Object -First 1
if (-not $s) { Write-Host 'Número inválido.' -ForegroundColor Red; exit 1 }
$env = Join-Path $s.pasta "config\$($s.env)"
$node = Join-Path $s.pasta 'node\node.exe'
# o script vem no pendrive (os sistemas instalados antes de 30/11/2026 ainda não o têm)
$doPendrive = Join-Path (Split-Path -Parent $PSScriptRoot) 'sistema\api\scripts\repor-administrador.js'
$noSistema = Join-Path $s.pasta 'sistema\api\scripts\repor-administrador.js'
if (Test-Path $doPendrive) { Copy-Item $doPendrive $noSistema -Force }
if (-not (Test-Path $noSistema)) { Write-Host 'Falta o script repor-administrador.js: use o pendrive ESG-GESTAO mais recente.' -ForegroundColor Red; exit 1 }
Push-Location (Join-Path $s.pasta 'sistema\api')
try {
  & $node "--env-file=$env" 'scripts\repor-administrador.js'
  $padrao = LerVar $env 'ADMIN_EMAIL'
  $email = "$(Read-Host "E-mail do administrador [$padrao]")".Trim()
  if (-not $email) { $email = $padrao }
  Write-Host ''
  # (no PowerShell 5.1, juntar o stderr de um programa com «Stop» faz de cada aviso um erro: aqui não)
  $ErrorActionPreference = 'Continue'
  $saida = (& $node "--env-file=$env" 'scripts\repor-administrador.js' $email 2>&1 | Out-String)
  $ErrorActionPreference = 'Stop'
  Write-Host $saida -ForegroundColor Yellow
  # a palavra-passe também numa janela à parte (não se perde no meio do texto); só no ecrã, não fica escrita
  if ($saida -match 'Palavra-passe:\s+(\S+)') {
    $senha = $Matches[1]
    try {
      Add-Type -AssemblyName System.Windows.Forms
      [void][System.Windows.Forms.MessageBox]::Show("$($s.nome)`n`nE-mail:  $email`nPalavra-passe:  $senha`n`nEntre no painel com estes dados; o sistema pede logo uma palavra-passe nova.`n(Anote-a agora: não fica escrita em lado nenhum.)", 'Palavra-passe nova do administrador')
    } catch {}
  } else { Write-Host 'Não saiu palavra-passe nova: veja a mensagem acima (o e-mail é de um administrador?).' -ForegroundColor Red }
} finally { Pop-Location }
Write-Host ''
Write-Host 'Entre no painel com esse e-mail e essa palavra-passe; o sistema pede logo uma nova.' -ForegroundColor Green
