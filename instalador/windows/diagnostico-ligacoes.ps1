<#
  Diagnóstico da ligação entre o Sistema de Pessoal e a Gestão Escolar (e a Biblioteca) neste servidor: porque é que
  os docentes e os estudantes não chegam. Escreve um relatório no pendrive (registos\DIAGNOSTICO-LIGACOES-*.txt):
  as configurações (o endereço, se as chaves são iguais — sem as mostrar —, a Cibersegurança), se cada sistema
  responde, a fila de envio do Pessoal e os erros, um envio de teste vazio, e quantos docentes e estudantes há em
  cada lado. Não muda nada.
#>
$ErrorActionPreference = 'Continue'
$Pen = Split-Path -Parent $PSScriptRoot
$Reg = Join-Path $Pen 'registos'
New-Item -ItemType Directory -Force $Reg | Out-Null
$Carimbo = Get-Date -Format 'yyyyMMdd-HHmmss'
$Rel = @("DIAGNÓSTICO DAS LIGAÇÕES — $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') — $env:COMPUTERNAME", '')
function Diz($t) { Write-Host $t; $script:Rel += $t }
function LerVar($f, $n) { if (Test-Path $f) { (Select-String -Path $f -Pattern "^$n=(.*)$" -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 1 } }
function Impressao($t) { if (-not $t) { return '(vazia)' }; $h = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($t)); ($h[0..3] | ForEach-Object { $_.ToString('x2') }) -join '' }
function Responde($porta) { if (-not $porta) { return 'sem porta' }; try { if ((Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$porta/api/saude" -TimeoutSec 5).Content -match '"ok":true') { 'responde' } else { 'responde mal' } } catch { 'NÃO RESPONDE' } }

$P = @{ nome = 'Pessoal'; env = 'C:\ESG-Pessoal\config\pessoal.env'; pasta = 'C:\ESG-Pessoal'; scripts = 'C:\ESG-Pessoal\sistema\scripts'; sistema = 'C:\ESG-Pessoal\sistema' }
$E = @{ nome = 'Gestão Escolar'; env = 'C:\ESG-Gestao-Escolar\config\escolar.env'; pasta = 'C:\ESG-Gestao-Escolar'; scripts = 'C:\ESG-Gestao-Escolar\sistema\api\scripts'; sistema = 'C:\ESG-Gestao-Escolar\sistema\api' }
$B = @{ nome = 'Biblioteca'; env = 'C:\ESG-Biblioteca\config\biblioteca.env' }
$C = @{ nome = 'Cibersegurança'; env = 'C:\ESG-Ciberseguranca\config\ciberseguranca.env' }
$GSite = @{ nome = 'Gestão do Site'; env = 'C:\ESG-Gestao-Site\config\site.env' }
$GComandante = @{ nome = 'Sistema do Comandante'; env = 'C:\ESG-Comandante\config\comandante.env' }

Diz 'CONFIGURAÇÕES'
foreach ($s in $P, $E, $GSite, $B, $C, $GComandante) {
  if (-not (Test-Path $s.env)) { Diz "  $($s.nome): não está instalado"; continue }
  $porta = LerVar $s.env 'PORT'
  Diz "  $($s.nome): porta $porta — $(Responde $porta) · chave partilhada $(Impressao (LerVar $s.env 'INTEGRACAO_CHAVE')) · Cibersegurança: $(if (LerVar $s.env 'CIBERSEGURANCA_URL') { 'envia por ela' } else { 'não' })$(if ((LerVar $s.env 'CIBERSEGURANCA_CHAVE') -and $s.nome -ne 'Cibersegurança') { ', EXIGE o selo dela' } else { '' })"
}
$portaE = LerVar $E.env 'PORT'
$urlP = LerVar $P.env 'PORTAL_API_URL'
Diz ''
Diz "  O Pessoal envia para: $(if ($urlP) { $urlP } else { 'NINGUÉM (PORTAL_API_URL vazio)' })$(if ($portaE -and $urlP -and $urlP -ne "http://127.0.0.1:$portaE") { "  ← ATENÇÃO: a Gestão Escolar deste servidor está em http://127.0.0.1:$portaE" } else { '' })"
$kP = Impressao (LerVar $P.env 'INTEGRACAO_CHAVE'); $kE = Impressao (LerVar $E.env 'INTEGRACAO_CHAVE')
Diz "  Chave do Pessoal e da Gestão Escolar: $(if ($kP -eq $kE) { 'IGUAIS (certo)' } else { 'DIFERENTES — a Gestão Escolar recusa o que o Pessoal envia' })"
if (Test-Path $B.env) { Diz "  Chave da Biblioteca e do Pessoal: $(if ((Impressao (LerVar $B.env 'INTEGRACAO_CHAVE')) -eq $kP) { 'IGUAIS (certo)' } else { 'DIFERENTES — a Biblioteca não lê as fichas do Pessoal' })" }

# os diagnósticos de cada sistema (os scripts vêm no pendrive)
$aqui = $PSScriptRoot
foreach ($par in @(@($P, 'diagnostico-ligacao-pessoal.js'), @($E, $null))) {
  $s = $par[0]
  if (-not (Test-Path $s.env)) { continue }
  $origem = if ($par[1]) { Join-Path $aqui $par[1] } else { Join-Path $Pen 'sistema\api\scripts\diagnostico-ligacao.js' }
  $destino = Join-Path $s.scripts 'diagnostico-ligacao.js'
  if (Test-Path $origem) { Copy-Item $origem $destino -Force }
  $node = Join-Path $s.pasta 'node\node.exe'
  Diz ''
  Push-Location $s.sistema
  try { & $node "--env-file=$($s.env)" 'scripts\diagnostico-ligacao.js' 2>&1 | ForEach-Object { Diz "$_" } } catch { Diz "  (não foi possível correr o diagnóstico do $($s.nome): $($_.Exception.Message))" } finally { Pop-Location }
}

# o registo do serviço do Pessoal (os erros de envio mais recentes)
$log = Get-ChildItem 'C:\ESG-Pessoal\servicos' -Filter 'ESG-Pessoal*.err.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($log) { Diz ''; Diz "ÚLTIMAS LINHAS DE $($log.FullName)"; Get-Content $log.FullName -Tail 25 -ErrorAction SilentlyContinue | ForEach-Object { Diz "  $_" } }

$f = Join-Path $Reg "DIAGNOSTICO-LIGACOES-$Carimbo.txt"
[IO.File]::WriteAllLines($f, [string[]]$Rel, (New-Object Text.UTF8Encoding $true))
Write-Host ''
Write-Host "Relatório: $f   (traga-o no pendrive)" -ForegroundColor Green
try { Start-Process notepad.exe $f } catch {}
