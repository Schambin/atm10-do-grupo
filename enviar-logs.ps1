# Junta os logs do modpack, pra mandar quando o jogo crashar, travar ou lagar.
#
# Dois cliques no enviar-logs.bat: cria o .zip na Área de Trabalho e, se o webhook do
# Discord estiver configurado, manda também pro canal do grupo.
#
# -Auto: o mod ThreadWatch roda sozinho quando o jogo fecha (-EsperarPid) e quando abre
#        (-Inicio, olha a sessão anterior). Só manda alguma coisa se o jogo crashou, travou ou
#        fechou do nada (-Morreu); se fechou normal, não faz nada.
#
# Vai pro Discord: o .zip com os logs, os links dos logs no mclo.gs e o resumo do PC
# (processador, RAM, placa de vídeo). Token da conta e nome de usuário do Windows são
# apagados antes de qualquer envio.
param(
    [string]$Destino = '',   # só pra teste; normal é a Área de Trabalho
    [switch]$Auto,
    [string]$Webhook = '',   # normal é vir do relatorio.dat do pack
    [string]$Mclogs = 'https://api.mclo.gs/1/log',
    [switch]$Inicio,         # chamado ao abrir o jogo: o log da sessão anterior já virou .log.gz
    [switch]$Morreu,         # a sessão anterior não fechou direito (sem crash-report nenhum)
    [int]$EsperarPid = 0,    # chamado ao fechar: espera o jogo terminar de fechar
    [string]$Java = ''
)
$ErrorActionPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$inst = $PSScriptRoot
$agora = Get-Date
$stamp = $agora.ToString('yyyy-MM-dd_HH-mm')

if ($EsperarPid) {
    # o jogo ainda está terminando de fechar (gravando log, crash-report)
    Wait-Process -Id $EsperarPid -Timeout 120 -ErrorAction SilentlyContinue
}

# webhook: -Webhook, senão relatorio-webhook.txt (pra testar), senão o relatorio.dat do pack
# (embaralhado, só pra não ficar o endereço legível no repositório público)
$arqWebhook = Join-Path $inst 'relatorio-webhook.txt'
$arqDat = Join-Path $inst 'relatorio.dat'
if (-not $Webhook -and (Test-Path $arqWebhook)) {
    $Webhook = (Get-Content $arqWebhook -Raw).Trim()
}
if (-not $Webhook -and (Test-Path $arqDat)) {
    try {
        $b = [Convert]::FromBase64String((Get-Content $arqDat -Raw).Trim())
        $k = [Text.Encoding]::ASCII.GetBytes('atm10-do-grupo')
        for ($i = 0; $i -lt $b.Length; $i++) { $b[$i] = $b[$i] -bxor $k[$i % $k.Length] }
        [array]::Reverse($b)
        $Webhook = [Text.Encoding]::ASCII.GetString($b)
    } catch {}
}

function Limpar([string]$texto) {
    # token da conta Microsoft e afins nunca vão
    $texto = [regex]::Replace($texto, '(--accessToken[,= ]+)[^,\]\s]+', '$1***')
    $texto = [regex]::Replace($texto, '(--xuid[,= ]+)[^,\]\s]+', '$1***')
    $texto = [regex]::Replace($texto, 'eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]*', '***')
    $texto = [regex]::Replace($texto, '(?i)((?:access|refresh|xbl|xsts)?_?token|session(?:id)?)("?\s*[:=]\s*"?)[A-Za-z0-9_\-\.]{16,}', '$1$2***')
    # nome de usuário do Windows nos caminhos (C:\Users\fulano\...)
    if ($env:USERNAME) {
        $texto = [regex]::Replace($texto, '(?i)([\\/]Users[\\/])' + [regex]::Escape($env:USERNAME) + '(?=[\\/]|$)', '$1***')
    }
    # o webhook não vai em log nenhum
    if ($Webhook) { $texto = $texto.Replace($Webhook, '***') }
    return $texto
}

function Ler([string]$arq) {
    # abre mesmo com o jogo aberto escrevendo no arquivo
    $fs = [IO.File]::Open($arq, 'Open', 'Read', 'ReadWrite')
    try {
        if ($arq.EndsWith('.gz')) { $fs = New-Object IO.Compression.GZipStream($fs, [IO.Compression.CompressionMode]::Decompress) }
        $sr = New-Object IO.StreamReader($fs, [Text.Encoding]::UTF8)
        return $sr.ReadToEnd()
    } finally { $fs.Dispose() }
}

function Copiar([IO.FileInfo]$f, [string]$sub) {
    $dest = Join-Path $tmp $sub
    New-Item -ItemType Directory $dest -Force | Out-Null
    $nome = $f.Name -replace '\.gz$', ''
    try {
        [IO.File]::WriteAllText((Join-Path $dest $nome), (Limpar (Ler $f.FullName)), (New-Object Text.UTF8Encoding($false)))
        $script:n++
    } catch {
        Write-Host "  não consegui ler $($f.Name): $($_.Exception.Message)"
    }
}

function Recentes([string]$pasta, [string]$filtro, [int]$dias) {
    $p = Join-Path $inst $pasta
    if (-not (Test-Path $p)) { return @() }
    Get-ChildItem $p -Filter $filtro -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $agora.AddDays(-$dias) }
}

function Novos([string]$pasta, [string]$filtro) {
    $p = Join-Path $inst $pasta
    if (-not (Test-Path $p)) { return @() }
    @(Get-ChildItem $p -Filter $filtro -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $desde } | Sort-Object LastWriteTime)
}

function Primeiro([string]$arq, [string]$padrao) {
    if (-not (Test-Path $arq)) { return $null }
    $m = Select-String -Path $arq -Pattern $padrao -List -ErrorAction SilentlyContinue
    if ($m) { return $m.Matches[0].Groups[1].Value }
    return $null
}

$latest = Join-Path $inst 'logs\latest.log'
# log da sessão que deu problema: ao abrir o jogo, o da anterior já foi compactado
$logSessao = $latest
if ($Inicio) {
    $ant = Get-ChildItem (Join-Path $inst 'logs') -Filter '20*.log.gz' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1
    $logSessao = if ($ant) { $ant.FullName } else { $null }
}

# ---- no modo automático: só segue se aconteceu alguma coisa nesta sessão ----
$crashes = @(); $javaCrash = @(); $travas = @(); $fechouDoNada = $false; $ultimaLinha = $null
if ($Auto) {
    if (-not $Webhook) { exit 0 }
    $marca = Join-Path $inst 'logs\.ultimo-relatorio'
    $desde = if (Test-Path $marca) { (Get-Item $marca).LastWriteTime } else { $agora.AddHours(-3) }
    $crashes = Novos 'crash-reports' '*.txt'
    $javaCrash = Novos '.' 'hs_err_pid*.log'
    $travas = Novos 'logs' 'travamento-*.txt'
    $fechouDoNada = [bool]$Morreu
    if ($Inicio -and $logSessao) {
        # sessão anterior sem 'Stopping!' = morta à força. Pega também quando morreu no carregamento,
        # antes de o ThreadWatch existir (aí o .sessao-aberta nem chegou a ser criado)
        $visto = Join-Path $inst 'logs\.ultimo-log-visto'
        $id = "$(Split-Path $logSessao -Leaf) $((Get-Item $logSessao).Length)"
        $jaVisto = (Test-Path $visto) -and ((Get-Content $visto -Raw).Trim() -eq $id)
        Set-Content $visto $id
        if (-not $jaVisto) {
            $textoAnt = Ler $logSessao
            if (-not $textoAnt.Contains('Stopping!')) {
                $fechouDoNada = $true
                $ultimaLinha = (($textoAnt.TrimEnd() -split "`r?`n") | Select-Object -Last 1)
            }
        }
    }
    New-Item -ItemType Directory (Split-Path $marca) -Force | Out-Null
    Set-Content $marca $agora.ToString('o')
    if (-not ($crashes.Count -or $javaCrash.Count -or $travas.Count -or $fechouDoNada)) { exit 0 }
}

$tmp = Join-Path $env:TEMP "logs-modpack-$stamp"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory $tmp | Out-Null

$script:n = 0
Write-Host 'Juntando os logs...'
# sessão atual / última sessão
foreach ($nome in 'latest.log', 'debug.log', 'threadwatch.log', 'stderr_stream.log') {
    $f = Join-Path $inst "logs\$nome"
    if (Test-Path $f) { Copiar (Get-Item $f) 'logs' }
}
# sessões anteriores (se o jogo foi aberto de novo depois do problema)
Recentes 'logs' '20*.log.gz' 2 | Sort-Object LastWriteTime -Descending | Select-Object -First 3 | ForEach-Object { Copiar $_ 'logs\anteriores' }
# travamentos (ThreadWatch), crashes do jogo e do Java
Recentes 'logs' 'travamento-*.txt' 7 | ForEach-Object { Copiar $_ 'travamentos' }
Recentes 'crash-reports' '*.txt' 7 | ForEach-Object { Copiar $_ 'crash-reports' }
Recentes '.' 'hs_err_pid*.log' 7 | ForEach-Object { Copiar $_ 'crash-java' }
Recentes 'logs\kubejs' '*.log' 2 | ForEach-Object { Copiar $_ 'kubejs' }
Recentes 'logs\crash_assistant' '*' 7 | ForEach-Object { Copiar $_ 'crash_assistant' }

# lista de mods (pra ver se o pack de quem mandou está igual ao nosso)
$mods = Join-Path $inst 'mods'
$qtdMods = 0
if (Test-Path $mods) {
    $listaMods = Get-ChildItem $mods -File -Filter '*.jar' | Sort-Object Name | ForEach-Object { $_.Name }
    $qtdMods = @($listaMods).Count
    $listaMods | Out-File (Join-Path $tmp 'mods.txt') -Encoding utf8
}

# PC de quem mandou
$pc = [ordered]@{}
$pesados = @()
try {
    $cs = Get-CimInstance Win32_ComputerSystem
    $os = Get-CimInstance Win32_OperatingSystem
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
    $pc['windows'] = "$($os.Caption) $($os.Version)"
    $pc['cpu'] = "$($cpu.Name.Trim()) ($($cpu.NumberOfCores) núcleos / $($cpu.NumberOfLogicalProcessors) threads)"
    $pc['ram'] = "{0:N1} GB total, {1:N1} GB livre agora" -f ($cs.TotalPhysicalMemory / 1GB), ($os.FreePhysicalMemory * 1KB / 1GB)
    $gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { "$($_.Name) (driver $($_.DriverVersion))" })
    $pc['gpu'] = $gpus -join ' + '
    $cfg = Join-Path (Split-Path $inst) 'instance.cfg'
    if (Test-Path $cfg) {
        $max = (Select-String -Path $cfg -Pattern '^MaxMemAlloc=(\d+)' -List).Matches.Groups[1].Value
        if ($max) { $pc['ram do jogo'] = "{0:N1} GB (Prism)" -f ($max / 1024) }
    }
    if ($Java) {
        $pc['java'] = $Java
    } elseif ($env:INST_JAVA) {
        $pc['java'] = (cmd /c "`"$env:INST_JAVA`" -version 2>&1" | Select-Object -First 1)
    }
    $bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($bat) { $pc['bateria'] = if ($bat.BatteryStatus -eq 2) { 'na tomada' } else { "na bateria ($($bat.EstimatedChargeRemaining)%)" } }
    $disco = Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { "{0} {1:N0} GB livres" -f $_.DeviceID, ($_.FreeSpace / 1GB) }
    $pc['discos'] = $disco -join ', '
    $pesados = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 12 | ForEach-Object { "{0} {1:N0} MB" -f $_.ProcessName, ($_.WorkingSet64 / 1MB) }
    $linhas = @("gerado em: $($agora.ToString('yyyy-MM-dd HH:mm:ss'))")
    foreach ($k in $pc.Keys) { $linhas += "${k}: $($pc[$k])" }
    $linhas += 'programas pesados abertos:'
    $linhas += $pesados | ForEach-Object { "  $_" }
    $linhas | Out-File (Join-Path $tmp 'pc.txt') -Encoding utf8
} catch {}

$desk = if ($Auto) { $env:TEMP } elseif ($Destino) { $Destino } else { [Environment]::GetFolderPath('Desktop') }
$zip = Join-Path $desk "logs-modpack-$stamp.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $tmp '*') -DestinationPath $zip -CompressionLevel Optimal
Remove-Item $tmp -Recurse -Force

if (-not $Auto) {
    $mb = (Get-Item $zip).Length / 1MB
    Write-Host ''
    Write-Host ("Pronto! {0} arquivos juntados em:" -f $script:n)
    Write-Host "  $zip  ($([math]::Round($mb, 1)) MB)"
}

# ---- Discord ----
function Subir-Mclogs([string]$arq, [int]$ultimas = 20000) {
    # mclo.gs aceita até 25 mil linhas: manda o fim do log, que é onde está o problema
    try {
        $linhasLog = (Limpar (Ler $arq)) -split "`r?`n"
        if ($linhasLog.Count -gt $ultimas) { $linhasLog = $linhasLog[($linhasLog.Count - $ultimas)..($linhasLog.Count - 1)] }
        $r = Invoke-RestMethod -Method Post -Uri $Mclogs -Body @{ content = ($linhasLog -join "`n") } -TimeoutSec 30
        if ($r.success) { return $r.url }
    } catch {}
    return $null
}

function Resumo-Crash([string]$arq) {
    $t = (Ler $arq) -split "`r?`n"
    $desc = ($t | Where-Object { $_ -like 'Description:*' } | Select-Object -First 1)
    $i = [array]::IndexOf($t, $desc)
    $erro = if ($i -ge 0) { $t[($i + 1)..[math]::Min($i + 6, $t.Count - 1)] | Where-Object { $_ -match '^\S' } | Select-Object -First 1 } else { $null }
    return (@($desc, $erro) | Where-Object { $_ }) -join "`n"
}

function Enviar-Discord {
    $nick = Primeiro (Join-Path $inst 'logs\debug.log') 'Setting user: (\S+)'
    if (-not $nick) { $nick = Primeiro $latest 'Setting user: (\S+)' }
    if (-not $nick) { $nick = 'alguém' }

    $principal = $null
    if ($crashes.Count) {
        $titulo = "Crash: $nick"; $cor = 15158332
        $principal = $crashes[-1].FullName
        $resumo = Resumo-Crash $principal
    } elseif ($javaCrash.Count) {
        $titulo = "Crash do Java: $nick"; $cor = 15158332
        $principal = $javaCrash[-1].FullName
        $resumo = ((Ler $principal) -split "`r?`n" | Where-Object { $_ -match '^#\s+\S' } | Select-Object -First 4) -join "`n"
    } elseif ($fechouDoNada) {
        $titulo = "O jogo fechou do nada: $nick"; $cor = 15105570
        $resumo = 'Sem crash-report. Pode ser falta de RAM, o Windows matando o processo, o jogo fechado à força (Matar no Prism, Gerenciador de Tarefas) ou o PC desligado com o jogo aberto.'
        if ($ultimaLinha) { $resumo += "`n`nÚltima linha do log:`n" + $ultimaLinha.Substring(0, [math]::Min(300, $ultimaLinha.Length)) }
    } elseif ($travas.Count) {
        $titulo = "Travamento: $nick ($($travas.Count)x)"; $cor = 15844367
        $principal = $travas[-1].FullName
        $resumo = ((Ler $principal) -split "`r?`n" | Select-Object -First 2) -join "`n"
    } else {
        $titulo = "Relatório manual: $nick"; $cor = 3447003
        $resumo = 'Mandado pelo enviar-logs.bat.'
    }

    $links = @()
    if ($principal) {
        $u = Subir-Mclogs $principal
        if ($u) { $links += "[$(Split-Path $principal -Leaf)]($u)" }
    }
    if ($logSessao -and (Test-Path $logSessao)) {
        $u = Subir-Mclogs $logSessao
        if ($u) { $links += "[$(if ($Inicio) { 'log da sessão (' + (Split-Path $logSessao -Leaf) + ')' } else { 'latest.log' })]($u)" }
    }

    $campos = @()
    foreach ($k in $pc.Keys) {
        if ($k -eq 'discos') { continue }
        $v = Limpar ([string]$pc[$k])
        if ($v.Length -gt 1000) { $v = $v.Substring(0, 1000) }
        $campos += @{ name = $k; value = $v; inline = ($k -in 'ram', 'ram do jogo', 'bateria') }
    }
    if ($pesados) { $campos += @{ name = 'mais pesados abertos'; value = ($pesados | Select-Object -First 6) -join "`n"; inline = $false } }
    $campos += @{ name = 'mods'; value = "$qtdMods jars"; inline = $true }
    if ($links) { $campos += @{ name = 'logs'; value = $links -join "`n"; inline = $false } }

    $resumo = Limpar $resumo
    if ($resumo.Length -gt 3500) { $resumo = $resumo.Substring(0, 3500) }
    $payload = @{
        username = 'Relatórios do pack'
        embeds = @(@{
            title = $titulo
            description = '```' + "`n" + $resumo + "`n" + '```'
            color = $cor
            fields = $campos
            footer = @{ text = $agora.ToString('dd/MM/yyyy HH:mm') }
        })
    } | ConvertTo-Json -Depth 6

    Add-Type -AssemblyName System.Net.Http
    $cli = New-Object System.Net.Http.HttpClient
    $cli.Timeout = [TimeSpan]::FromSeconds(60)
    $form = New-Object System.Net.Http.MultipartFormDataContent
    $form.Add((New-Object System.Net.Http.StringContent($payload, [Text.Encoding]::UTF8, 'application/json')), '"payload_json"')
    $anexou = $false
    if ((Get-Item $zip).Length -lt 9MB) {
        $bytes = New-Object System.Net.Http.ByteArrayContent(, [IO.File]::ReadAllBytes($zip))
        $bytes.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse('application/zip')
        $cd = New-Object System.Net.Http.Headers.ContentDispositionHeaderValue('form-data')
        $cd.Name = '"files[0]"'; $cd.FileName = '"' + (Split-Path $zip -Leaf) + '"'
        $bytes.Headers.ContentDisposition = $cd
        $form.Add($bytes)
        $anexou = $true
    }
    $resp = $cli.PostAsync($Webhook, $form).Result
    if (-not $resp.IsSuccessStatusCode) { throw "Discord respondeu $([int]$resp.StatusCode)" }
    return $anexou
}

if ($Webhook) {
    try {
        $anexou = Enviar-Discord
        if (-not $Auto) {
            Write-Host 'Também mandei pro canal do Discord do grupo.'
            if (-not $anexou) { Write-Host '(o zip passou de 9 MB e foi só o resumo; manda o arquivo no grupo)' }
        }
    } catch {
        if (-not $Auto) { Write-Host "Não consegui mandar pro Discord ($($_.Exception.Message)). Manda o arquivo no grupo." }
    }
} elseif (-not $Auto) {
    Write-Host 'Manda esse arquivo no grupo. (Não vai senha nem token da conta nele.)'
}

if ($Auto) {
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    exit 0
}
if (-not $Destino) { Start-Process explorer.exe "/select,`"$zip`"" }
