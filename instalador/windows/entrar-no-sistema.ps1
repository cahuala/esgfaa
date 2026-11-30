<#
  Entrar nos sistemas da ESG instalados neste servidor (Gestão Escolar, Gestão do Site, Biblioteca, Cibersegurança):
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
  @{ n = 4; nome = 'Sistema de Cibersegurança'; pasta = 'C:\ESG-Ciberseguranca'; env = 'ciberseguranca.env'; svc = 'ESG-Ciberseguranca' }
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
  & $node "--env-file=$env" 'scripts\repor-administrador.js' $email
} finally { Pop-Location }
Write-Host ''
Write-Host 'Entre no painel com esse e-mail e essa palavra-passe; o sistema pede logo uma nova.' -ForegroundColor Green
