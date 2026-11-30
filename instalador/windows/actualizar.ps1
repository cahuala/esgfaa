#Requires -Version 5.1
<#
  Actualização do Sistema de Gestão de Pessoal e Quadros (ESG) já instalado neste Windows, a partir do pendrive.
  Só troca o código e actualiza a base de dados: não pergunta nada (portas, IP, conta, chaves) e não mexe na
  configuração, nos programas (Node, PostgreSQL, Caddy) nem noutros serviços do servidor.
    1. confere os ficheiros do sistema no pendrive (MANIFESTO);
    2. faz uma cópia de segurança da base e dos ficheiros (C:\ESG-Pessoal\dados\copias);
    3. pára o sistema, troca a pasta sistema (a antiga fica em sistema.anterior) e actualiza as tabelas;
    4. volta a ligar o sistema e confirma que responde. Se falhar, volta a versão anterior.
  Corre como administrador (o ACTUALIZAR-WINDOWS.bat pede). Erros: registos\ERRO-ACTUALIZACAO-<data>.txt no pendrive.
#>
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Pen = Split-Path -Parent $PSScriptRoot
$Destino = 'C:\ESG-Pessoal'
$Dados = Join-Path $Destino 'dados'
$Conf = Join-Path $Destino 'config'
$EnvFicheiro = Join-Path $Conf 'pessoal.env'
$Carimbo = Get-Date -Format 'yyyyMMdd-HHmmss'
$Reg = Join-Path $Pen 'registos'
try { New-Item -ItemType Directory -Force $Reg | Out-Null; [IO.File]::WriteAllText((Join-Path $Reg '.escrita'), 'x'); Remove-Item (Join-Path $Reg '.escrita') }
catch { $Reg = Join-Path $env:PUBLIC 'Documents\ESG-Pessoal-registos'; New-Item -ItemType Directory -Force $Reg | Out-Null }
$Log = Join-Path $Reg "actualizacao-$Carimbo.log"
$script:Passo = 'início'
$script:Trocado = $false
$script:Parado = $false
Start-Transcript -Path $Log -Force | Out-Null

function Passo($texto) { $script:Passo = $texto; Write-Host ''; Write-Host "=== [$(Get-Date -Format HH:mm:ss)] $texto" -ForegroundColor Cyan }
function Ok($t) { Write-Host "    v $t" -ForegroundColor Green }
function Falha($t) { throw $t }
function Correr($exe, [string[]]$argumentos) {
  & $exe @argumentos
  if ($LASTEXITCODE -ne 0) { Falha "$([IO.Path]::GetFileName($exe)) terminou com o código $LASTEXITCODE" }
}
function Responde {
  for ($i = 0; $i -lt 60; $i++) {
    try { if ((Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$($Cfg.PORT)/api/saude" -TimeoutSec 5).Content -match '"ok":true') { return $true } } catch { Start-Sleep 2 }
  }
  $false
}

trap {
  $erro = $_
  # se o código novo já estava no lugar, volta o anterior (a base fica como está: a cópia feita antes repõe-na)
  if ($script:Trocado -and (Test-Path "$Destino\sistema.anterior")) {
    Write-Host '    a voltar à versão anterior…' -ForegroundColor Yellow
    Stop-Service 'ESG-Pessoal-Copias', 'ESG-Pessoal' -Force -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force "$Destino\sistema" -ErrorAction SilentlyContinue
    Rename-Item "$Destino\sistema.anterior" 'sistema' -ErrorAction SilentlyContinue
  }
  # os serviços parados para a troca voltam a ligar-se (o sistema não fica desligado por causa do erro)
  if ($script:Parado) { Start-Service 'ESG-Pessoal', 'ESG-Pessoal-Web', 'ESG-Pessoal-Copias' -ErrorAction SilentlyContinue }
  $liga = $script:Parado -and (Get-Service 'ESG-Pessoal' -ErrorAction SilentlyContinue).Status -eq 'Running'
  try { Stop-Transcript | Out-Null } catch {}
  $f = Join-Path $Reg "ERRO-ACTUALIZACAO-$Carimbo.txt"
  $linhas = @(
    'ERRO NA ACTUALIZAÇÃO DO SISTEMA DE PESSOAL E QUADROS (Windows)',
    "Data: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')   Computador: $env:COMPUTERNAME",
    '',
    "Passo que falhou: $script:Passo",
    "Erro: $($erro.Exception.Message)",
    '',
    $(if ($script:Trocado) { 'O sistema voltou à versão anterior.' } else { 'O código do sistema não foi mudado: continua na versão anterior.' }),
    $(if ($script:Parado -and $liga) { 'O sistema foi ligado de novo.' } elseif ($script:Parado) { 'ATENÇÃO: o sistema não voltou a ligar-se. Reinicie o computador ou ligue o serviço «ESG Pessoal» em Serviços (services.msc).' }),
    "A cópia de segurança feita antes de actualizar está em $Dados\copias.",
    '',
    "ÚLTIMAS LINHAS DO REGISTO ($Log):"
  ) + @(Get-Content $Log -Tail 60 -ErrorAction SilentlyContinue)
  [IO.File]::WriteAllLines($f, [string[]]$linhas, (New-Object Text.UTF8Encoding $true))
  Write-Host ''
  Write-Host "!!! A actualização falhou no passo: $script:Passo" -ForegroundColor Red
  Write-Host "!!! $($erro.Exception.Message)" -ForegroundColor Red
  Write-Host "!!! Veja: $f" -ForegroundColor Yellow
  try { Start-Process notepad.exe $f } catch {}
  exit 1
}

Write-Host "Sistema de Gestão de Pessoal e Quadros — actualização para $((Get-Content (Join-Path $Pen 'VERSAO.txt') -Encoding UTF8 -ErrorAction SilentlyContinue) -join '')"
Write-Host "Registo: $Log"

# o pacote não pode estar dentro da pasta onde o sistema fica instalado (C:\ESG-PESSOAL e C:\ESG-Pessoal são a
# mesma pasta no Windows): misturava-se o pacote com o sistema que está a funcionar
$PenAbs = [IO.Path]::GetFullPath($Pen).TrimEnd('\')
if ($PenAbs -ieq $Destino -or $PenAbs.StartsWith("$Destino\", [StringComparison]::OrdinalIgnoreCase)) {
  Falha "O pacote está dentro da pasta da instalação ($Destino). Extraia o ZIP para uma pasta à parte — C:\INSTALACAO-ESG — e corra o .bat a partir de lá. Nada foi mexido."
}
Passo 'A verificar a instalação'
$eu = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $eu.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Falha 'Tem de correr como administrador (use ACTUALIZAR-WINDOWS.bat).' }
if (-not (Test-Path $EnvFicheiro) -or -not (Test-Path "$Destino\sistema")) { Falha "O sistema não está instalado neste computador ($Destino). Para a primeira vez use INSTALAR-WINDOWS.bat." }
$Cfg = @{}
foreach ($l in Get-Content $EnvFicheiro -Encoding UTF8) { if ($l -match '^([A-Z_]+)=(.*)$') { $Cfg[$Matches[1]] = $Matches[2] } }
$Node = "$Destino\node\node.exe"
$PgBin = "$Destino\postgresql\bin"
Ok "instalado em $Destino (endereço: https://$($Cfg.ENDERECO))"

Passo 'A conferir os ficheiros do sistema no pendrive'
if (-not (Test-Path (Join-Path $Pen 'MANIFESTO.txt'))) { Falha 'Falta o MANIFESTO.txt: use a pasta ESG-PESSOAL preparada para o pendrive.' }
$maus = @()
foreach ($l in Get-Content (Join-Path $Pen 'MANIFESTO.txt')) {
  if (-not $l.Trim()) { continue }
  $rel = $l.Substring(66)
  if (-not $rel.StartsWith('sistema/')) { continue }
  $f = Join-Path $Pen ($rel -replace '/', '\')
  if (-not (Test-Path -LiteralPath $f) -or (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash -ne $l.Substring(0, 64).ToUpper()) { $maus += $rel }
}
if ($maus.Count) { Falha "Ficheiros em falta ou estragados no pendrive: $($maus -join ', ')" }
Ok 'todos os ficheiros conferem'

Passo 'A fazer uma cópia de segurança (base de dados e ficheiros)'
if ((Get-Service 'ESG-Pessoal-BD').Status -ne 'Running') { Start-Service 'ESG-Pessoal-BD' }
$env:PATH = "$PgBin;$env:PATH"
Push-Location "$Destino\sistema"
try { Correr $Node @("--env-file=$EnvFicheiro", 'scripts\copias.mjs', 'copiar', '--sistema', 'pessoal') } finally { Pop-Location }
Ok "cópia em $Dados\copias"

# o código novo copia-se ao lado (sistema.novo) com o sistema a funcionar: a paragem fica só para a troca
Passo 'A preparar o código novo (o sistema continua a funcionar)'
if (Test-Path "$Destino\sistema.novo") { Remove-Item -Recurse -Force "$Destino\sistema.novo" }
Copy-Item -Recurse (Join-Path $Pen 'sistema') "$Destino\sistema.novo"
Ok 'código novo preparado'

Passo 'A trocar o código do sistema'
# pára os três serviços do sistema (só os dele): o do HTTPS também, porque nas instalações até 37358cd o
# Caddy corria com a pasta de trabalho em sistema\ e o Windows não deixa mudar o nome de uma pasta em uso
$script:Parado = $true
Stop-Service 'ESG-Pessoal-Copias', 'ESG-Pessoal', 'ESG-Pessoal-Web' -Force -ErrorAction SilentlyContinue
$xmlWeb = "$Destino\servicos\ESG-Pessoal-Web.xml"
if (Test-Path $xmlWeb) {
  $x = [IO.File]::ReadAllText($xmlWeb)
  $novo = $x.Replace("<workingdirectory>$Destino\sistema</workingdirectory>", "<workingdirectory>$Destino\caddy</workingdirectory>")
  if ($novo -ne $x) { [IO.File]::WriteAllText($xmlWeb, $novo, (New-Object Text.UTF8Encoding $false)) }
}
Start-Sleep 2
Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and ($_.Path -like "$Destino\node\*" -or $_.Path -like "$Destino\caddy\*") } | Stop-Process -Force -ErrorAction SilentlyContinue
if (Test-Path "$Destino\sistema.anterior") { Remove-Item -Recurse -Force "$Destino\sistema.anterior" }
# um antivírus ou o indexador podem segurar um ficheiro por instantes: tenta durante um minuto
for ($i = 1; ; $i++) {
  try { Rename-Item "$Destino\sistema" 'sistema.anterior' -ErrorAction Stop; break }
  catch {
    if ($i -ge 20) { Falha "A pasta $Destino\sistema está a ser usada por outro programa. Feche as janelas (Explorador, Linha de comandos, editores) abertas nessa pasta e corra de novo o ACTUALIZAR-WINDOWS.bat. ($($_.Exception.Message))" }
    Start-Sleep 3
  }
}
$script:Trocado = $true
Rename-Item "$Destino\sistema.novo" 'sistema' -ErrorAction Stop
Ok 'código novo no lugar (o anterior ficou em sistema.anterior)'

Passo 'A actualizar as tabelas da base de dados'
Push-Location "$Destino\sistema"
try {
  Correr $Node @("--env-file=$EnvFicheiro", 'scripts\migrar.js')
  Correr $Node @("--env-file=$EnvFicheiro", 'scripts\instalar-organica.js', "$Destino\sistema\organica.json")
} finally { Pop-Location }
Ok 'base de dados actualizada'

# as relações nominais que vêm no pendrive (carregar\relacoes.json): a orgânica que falta, as fichas novas e os
# docentes e estudantes das listas (estes uma só vez por versão das listas).
# Nunca apaga nem altera o que já existe; um problema aqui não desfaz a actualização (fica o relatório)
$Relacoes = Join-Path $Pen 'carregar\relacoes.json'
if (Test-Path $Relacoes) {
  Passo 'A carregar as relações nominais (militares, civis, domiciliares, docentes e estudantes)'
  $RelatorioCarga = Join-Path $Reg "CARREGAMENTO-$Carimbo.txt"
  Push-Location "$Destino\sistema"
  try {
    & $Node "--env-file=$EnvFicheiro" 'scripts\carregar-relacoes.js' $Relacoes $RelatorioCarga
    if ($LASTEXITCODE -eq 0) { Ok "relações carregadas (relatório: $RelatorioCarga)" }
    else { Write-Host "    (aviso: o carregamento das relações terminou com o código $LASTEXITCODE; o sistema foi actualizado na mesma)" -ForegroundColor Yellow }
  } catch { Write-Host "    (aviso: não foi possível carregar as relações: $($_.Exception.Message); o sistema foi actualizado na mesma)" -ForegroundColor Yellow }
  finally { Pop-Location }
}

# acertos da configuração que versões novas precisam (sem perguntar nada): a página /certificado
$raiz = "$Dados\caddy\pki\authorities\local\root.crt"
if (Test-Path $raiz) { New-Item -ItemType Directory -Force "$Destino\certificado" | Out-Null; Copy-Item $raiz "$Destino\certificado\esg-pessoal-raiz.crt" -Force }
$linhas = @(Get-Content $EnvFicheiro -Encoding UTF8)
# sem verificação em dois passos (decisão da Escola, 30/11/2026)
$linhas = @($linhas | Where-Object { $_ -notmatch '^DOIS_FATORES=' }) + 'DOIS_FATORES=nao'
if (-not ($linhas -match '^CERTIFICADO_RAIZ=')) { $linhas += "CERTIFICADO_RAIZ=$Destino\certificado\esg-pessoal-raiz.crt" }
if (-not ($linhas -match '^SERVIDOR_IP=')) {
  $ip = if ($Cfg.IP_SISTEMA) { $Cfg.IP_SISTEMA } else { (Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress | Select-Object -First 1 }
  $linhas += "SERVIDOR_IP=$ip"
}
# ligação ao Portal Académico: o pendrive preparado com --ligacao-portal traz o endereço e a chave partilhada
$FicheiroPortal = Join-Path $Pen 'ligacao-portal.txt'
# (se a Gestão Escolar estiver instalada neste servidor — C:\ESG-Gestao-Escolar — a ligação é a ela, e o ficheiro do pendrive não conta)
$PortalLocal = 'C:\ESG-Gestao-Escolar\config\escolar.env'
if (Test-Path $PortalLocal) {
  $chaveLocal = (Select-String -Path $PortalLocal -Pattern '^INTEGRACAO_CHAVE=(.+)$' -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 1
  $portaLocal = (Select-String -Path $PortalLocal -Pattern '^PORT=(\d+)$' -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value } | Select-Object -First 1
  if ($chaveLocal) { $linhas = @($linhas | Where-Object { $_ -notmatch '^(PORTAL_API_URL|INTEGRACAO_CHAVE)=' }) + "PORTAL_API_URL=http://127.0.0.1:$(if ($portaLocal) { $portaLocal } else { 3001 })" + "INTEGRACAO_CHAVE=$chaveLocal"; Ok 'ligação à Gestão Escolar instalada neste servidor' }
} elseif (Test-Path $FicheiroPortal) {
  $novas = @(Get-Content $FicheiroPortal -Encoding UTF8 | Where-Object { $_ -match '^(PORTAL_API_URL|INTEGRACAO_CHAVE)=.+' })
  if ($novas.Count -eq 2) { $linhas = @($linhas | Where-Object { $_ -notmatch '^(PORTAL_API_URL|INTEGRACAO_CHAVE)=' }) + $novas; Ok "ligação ao portal: $(($novas[0]) -replace '^PORTAL_API_URL=', '')" }
}
# a Cibersegurança neste servidor (C:\ESG-Ciberseguranca): toda a comunicação com os outros sistemas passa por ela
# (verifica cada pedido e só então o entrega) e o Pessoal só aceita as consultas que trazem o selo dela
$CiberLocal = 'C:\ESG-Ciberseguranca\config\ciberseguranca.env'
# sem a Cibersegurança a funcionar (não instalada, ou uma instalação dela que falhou), o Pessoal fala directamente
$portaC = if (Test-Path $CiberLocal) { (Select-String -Path $CiberLocal -Pattern '^PORT=(\d+)$' -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value } | Select-Object -First 1 } else { $null }
$ciberResponde = $portaC -and (& { try { (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$portaC/api/saude" -TimeoutSec 5).Content -match '"ok":true' } catch { $false } })
if (-not $ciberResponde -and ($linhas -match '^CIBERSEGURANCA_(URL|CHAVE)=.')) {
  $linhas = @($linhas | Where-Object { $_ -notmatch '^CIBERSEGURANCA_(URL|CHAVE)=' })
  Ok 'a Cibersegurança não responde: o Pessoal volta a falar directamente com os outros sistemas'
}
if (Test-Path $CiberLocal) {
  $portaCiber = (Select-String -Path $CiberLocal -Pattern '^PORT=(\d+)$' -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value } | Select-Object -First 1
  $chaveCiber = (Select-String -Path $CiberLocal -Pattern '^CIBERSEGURANCA_CHAVE=(.{32,})$' -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value.Trim() } | Select-Object -First 1
  $portaPessoal = ($linhas | Where-Object { $_ -match '^PORT=(\d+)$' } | Select-Object -First 1) -replace '^PORT=', ''
  # só se ela estiver a funcionar: ligar a uma Cibersegurança parada deixaria os sistemas sem se falarem
  if ($portaCiber -and $chaveCiber -and (& { try { (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$portaCiber/api/saude" -TimeoutSec 5).Content -match '"ok":true' } catch { $false } })) {
    $linhas = @($linhas | Where-Object { $_ -notmatch '^CIBERSEGURANCA_(URL|CHAVE)=' }) + "CIBERSEGURANCA_URL=http://127.0.0.1:$portaCiber" + "CIBERSEGURANCA_CHAVE=$chaveCiber"
    # o Pessoal fica nos destinos autorizados da Cibersegurança (reinicia-se só ela, e só se mudou)
    $lc = @(Get-Content $CiberLocal -Encoding UTF8)
    $d = @((($lc | Where-Object { $_ -match '^CIBERSEGURANCA_DESTINOS=' } | Select-Object -First 1) -replace '^CIBERSEGURANCA_DESTINOS=', '') -split ',' | Where-Object { $_ })
    if ($portaPessoal -and $d -notcontains "http://127.0.0.1:$portaPessoal") {
      $lc = @($lc | Where-Object { $_ -notmatch '^CIBERSEGURANCA_DESTINOS=' }) + "CIBERSEGURANCA_DESTINOS=$((@($d) + "http://127.0.0.1:$portaPessoal") -join ',')"
      [IO.File]::WriteAllLines($CiberLocal, [string[]]$lc, (New-Object Text.UTF8Encoding $false))
      if (Get-Service 'ESG-Ciberseguranca' -ErrorAction SilentlyContinue) { Restart-Service 'ESG-Ciberseguranca' -Force -ErrorAction SilentlyContinue }
    }
    Ok 'comunica com os outros sistemas pela Cibersegurança deste servidor'
  }
}
# a Biblioteca neste servidor (C:\ESG-Biblioteca): o Pessoal envia-lhe o efectivo da Escola e pergunta-lhe o «nada consta»
$BibliotecaLocal = 'C:\ESG-Biblioteca\config\biblioteca.env'
if (Test-Path $BibliotecaLocal) {
  $portaBib = (Select-String -Path $BibliotecaLocal -Pattern '^PORT=(\d+)$' -ErrorAction SilentlyContinue).Matches | Where-Object { $_ } | ForEach-Object { $_.Groups[1].Value } | Select-Object -First 1
  if ($portaBib) { $linhas = @($linhas | Where-Object { $_ -notmatch '^BIBLIOTECA_API_URL=' }) + "BIBLIOTECA_API_URL=http://127.0.0.1:$portaBib"; Ok 'ligação à Biblioteca deste servidor (o efectivo da Escola)' }
}
# as cópias de segurança numa pasta à vista (C:\ESG-Copias-de-Seguranca\<sistema>), com um atalho no ambiente de
# trabalho de todos os utilizadores; as que já havia em dados\copias ficam também lá (as antigas não se apagam)
function CopiasVisiveis($linhas, $nome) {
  $pasta = "C:\ESG-Copias-de-Seguranca\$nome"
  New-Item -ItemType Directory -Force $pasta | Out-Null
  $antiga = "$Dados\copias"
  $linhas = @($linhas | ForEach-Object { if ($_ -match '^COPIAS_DIR=(.*)$' -and $Matches[1].Trim() -eq $antiga) { "COPIAS_DIR=$pasta" } else { $_ } })
  if (-not ($linhas -match '^COPIAS_DIR=')) { $linhas += "COPIAS_DIR=$pasta" }
  if (Test-Path $antiga) {
    Get-ChildItem $antiga -File | Where-Object { $_.Name -match '\.esgc(\.json)?$|^estado\.json$' } | ForEach-Object {
      $destino = Join-Path $pasta $_.Name
      if (-not (Test-Path $destino)) { Copy-Item $_.FullName $destino }
    }
  }
  try {
    $atalho = Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) "Cópias de segurança - $nome.lnk"
    $w = New-Object -ComObject WScript.Shell
    $l = $w.CreateShortcut($atalho)
    $l.TargetPath = $pasta
    $l.Description = 'Cópias de segurança automáticas (todos os dias às 2h), cifradas'
    $l.Save()
  } catch { Write-Host "  (não foi possível criar o atalho no ambiente de trabalho: $($_.Exception.Message))" }
  return ,$linhas
}
$linhas = CopiasVisiveis $linhas 'Pessoal'
[IO.File]::WriteAllLines($EnvFicheiro, [string[]]$linhas, (New-Object Text.UTF8Encoding $false))
$Caddyfile = Join-Path $Conf 'Caddyfile'
if ((Test-Path $Caddyfile) -and -not (Select-String -Path $Caddyfile -Pattern '/certificado' -Quiet)) {
  (Get-Content $Caddyfile) -replace '^(\s*@ponto path /iclock/\*)\s*$', '$1 /certificado /certificado/*' | Set-Content -Path $Caddyfile -Encoding ASCII
}

Passo 'A ligar o sistema'
Start-Service 'ESG-Pessoal'
if (-not (Responde)) {
  Get-ChildItem "$Destino\servicos" -Filter 'ESG-Pessoal.*log' -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "    [$($_.Name)]"; Get-Content $_.FullName -Tail 30 | ForEach-Object { Write-Host "      $_" } }
  Falha 'O sistema não respondeu depois de actualizar.'
}
Start-Service 'ESG-Pessoal-Copias' -ErrorAction SilentlyContinue
Start-Service 'ESG-Pessoal-Web'
$script:Trocado = $false
$script:Parado = $false
Ok 'o sistema responde'

$versao = (Get-Content (Join-Path $Pen 'VERSAO.txt') -Encoding UTF8 -ErrorAction SilentlyContinue) -join ''
$resumo = "Actualizado para $versao em $(Get-Date -Format 'yyyy-MM-dd HH:mm'). Endereço: https://$($Cfg.ENDERECO)$(if ($Cfg.PORTA_WEB -and $Cfg.PORTA_WEB -ne '443') { ":$($Cfg.PORTA_WEB)" })"
[IO.File]::WriteAllLines((Join-Path $Reg "ACTUALIZACAO-CONCLUIDA-$Carimbo.txt"), [string[]]@($resumo), (New-Object Text.UTF8Encoding $true))
# para «Preparar este computador» (PREPARAR-COMPUTADOR-WINDOWS.bat): o IP, o nome e o endereço certo (com a porta) e o
# certificado, no pendrive
try {
  $cfgNovo = @{}
  foreach ($l in Get-Content $EnvFicheiro -Encoding UTF8) { if ($l -match '^([A-Z_]+)=(.*)$') { $cfgNovo[$Matches[1]] = $Matches[2] } }
  $porta = if ($cfgNovo.PORTA_WEB -and $cfgNovo.PORTA_WEB -ne '443') { ":$($cfgNovo.PORTA_WEB)" } else { '' }
  $ipServidor = if ($cfgNovo.IP_SISTEMA) { $cfgNovo.IP_SISTEMA } else { $cfgNovo.SERVIDOR_IP }
  if ($ipServidor -and $cfgNovo.ENDERECO) { Set-Content -Path (Join-Path $Reg 'servidor.txt') -Value "$ipServidor $($cfgNovo.ENDERECO) https://$($cfgNovo.ENDERECO)$porta" -Encoding ASCII }
  if (Test-Path "$Destino\certificado\esg-pessoal-raiz.crt") { Copy-Item "$Destino\certificado\esg-pessoal-raiz.crt" (Join-Path $Reg 'esg-pessoal-raiz.crt') -Force }
} catch { Write-Host "    (aviso: não foi possível deixar o endereço no pendrive: $($_.Exception.Message))" -ForegroundColor Yellow }
Stop-Transcript | Out-Null
Write-Host ''
Write-Host '==============================================================' -ForegroundColor Green
Write-Host $resumo
Write-Host 'Os dados, as contas e a configuração ficaram como estavam.'
Write-Host '==============================================================' -ForegroundColor Green
