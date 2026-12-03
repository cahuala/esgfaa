<#
  Os sistemas deste servidor deixaram de se falar (a Gestão Escolar e a Biblioteca não lêem as fichas do Pessoal, o
  Pessoal não envia os docentes e os estudantes) porque estão ligados à Cibersegurança e ela não está a funcionar
  (por exemplo, depois de uma instalação dela que falhou).
  1. Vê se a Cibersegurança responde. Se responder, não há nada a fazer (diz se algum sistema não responde).
  2. Se não responder: em cada sistema (Pessoal, Gestão Escolar, Gestão do Site, Biblioteca) tira da configuração a
     ligação à Cibersegurança (CIBERSEGURANCA_URL e CIBERSEGURANCA_CHAVE; fica uma cópia do ficheiro antes) e
     reinicia-o: voltam a falar directamente, com a ligação assinada de sempre. Não mexe em dados.
  Quando a Cibersegurança ficar bem instalada (INSTALAR-CIBERSEGURANCA), ela volta a ligá-los.
#>
$ErrorActionPreference = 'Stop'
$Pen = Split-Path -Parent $PSScriptRoot
$Reg = Join-Path $Pen 'registos'
New-Item -ItemType Directory -Force $Reg | Out-Null
$Carimbo = Get-Date -Format 'yyyyMMdd-HHmmss'
$Sistemas = @(
  @{ nome = 'Sistema de Pessoal'; env = 'C:\ESG-Pessoal\config\pessoal.env'; svc = 'ESG-Pessoal' },
  @{ nome = 'Sistema de Gestão Escolar'; env = 'C:\ESG-Gestao-Escolar\config\escolar.env'; svc = 'ESG-Escolar' },
  @{ nome = 'Sistema de Gestão do Site'; env = 'C:\ESG-Gestao-Site\config\site.env'; svc = 'ESG-Site' },
  @{ nome = 'Sistema de Biblioteca'; env = 'C:\ESG-Biblioteca\config\biblioteca.env'; svc = 'ESG-Biblioteca' },
  @{ nome = 'Sistema do Comandante'; env = 'C:\ESG-Comandante\config\comandante.env'; svc = 'ESG-Comandante' }
)
$CiberEnv = 'C:\ESG-Ciberseguranca\config\ciberseguranca.env'
function LerVar($f, $n) { if (Test-Path $f) { (Select-String -Path $f -Pattern "^$n=(.*)$" -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 1 } }
function Responde($porta) {
  if (-not $porta) { return $false }
  try { (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$porta/api/saude" -TimeoutSec 5).Content -match '"ok":true' } catch { $false }
}
$relatorio = @("RELIGAR OS SISTEMAS SEM A CIBERSEGURANÇA — $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') — $env:COMPUTERNAME", '')
function Diz($t, $cor = 'Gray') { Write-Host $t -ForegroundColor $cor; $script:relatorio += $t }

$portaCiber = LerVar $CiberEnv 'PORT'
if ($portaCiber -and (Responde $portaCiber)) {
  Diz "A Cibersegurança está a funcionar (porta $portaCiber): os sistemas falam por ela. Não se mexeu em nada." 'Green'
} else {
  Diz "A Cibersegurança não responde$(if ($portaCiber) { " (porta $portaCiber)" } else { ' (não está instalada)' }): os sistemas voltam a falar directamente." 'Yellow'
  foreach ($s in $Sistemas) {
    if (-not (Test-Path $s.env)) { continue }
    $linhas = @(Get-Content $s.env -Encoding UTF8)
    if (-not ($linhas -match '^CIBERSEGURANCA_(URL|CHAVE)=.')) { Diz "  $($s.nome): já fala directamente."; continue }
    Copy-Item $s.env "$($s.env).antes-religar-$Carimbo" -Force
    $novas = @($linhas | Where-Object { $_ -notmatch '^CIBERSEGURANCA_(URL|CHAVE)=' })
    [IO.File]::WriteAllLines($s.env, [string[]]$novas, (New-Object Text.UTF8Encoding $false))
    if (Get-Service $s.svc -ErrorAction SilentlyContinue) { Restart-Service $s.svc -Force -ErrorAction SilentlyContinue }
    Diz "  $($s.nome): ligação à Cibersegurança retirada (cópia: $($s.env).antes-religar-$Carimbo); reiniciado." 'Green'
  }
}
Diz ''
Diz 'Os sistemas agora:'
Start-Sleep 5
foreach ($s in $Sistemas) {
  if (-not (Test-Path $s.env)) { continue }
  $porta = LerVar $s.env 'PORT'
  $ok = $false
  for ($i = 0; $i -lt 20 -and -not $ok; $i++) { $ok = Responde $porta; if (-not $ok) { Start-Sleep 3 } }
  Diz "  $($s.nome): $(if ($ok) { 'responde' } else { "NÃO RESPONDE (veja services.msc: $($s.svc))" })" $(if ($ok) { 'Green' } else { 'Red' })
}
$f = Join-Path $Reg "RELIGAR-SISTEMAS-$Carimbo.txt"
[IO.File]::WriteAllLines($f, [string[]]$relatorio, (New-Object Text.UTF8Encoding $true))
Write-Host ''
Write-Host "Relatório: $f"
