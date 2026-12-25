# Junta os logs do modpack, pra mandar quando o jogo crashar, travar ou lagar.
#
# Dois cliques no enviar-logs.bat: cria o .zip na Área de Trabalho e, se o webhook do
# Discord estiver configurado, manda também pro canal do grupo.
#
# -Auto: o mod ThreadWatch roda sozinho quando o jogo fecha (-EsperarPid) e quando abre
#        (-Inicio, olha a sessão anterior). Ao fechar, manda sempre que a pessoa entrou num mundo
#        (sozinha, hospedando ou no mundo de outro): se não deu problema, vai um relatório leve, só com
#        os arquivos da sessão. Crash, travamento, jogo que fechou do nada (-Morreu) e problema de
#        multiplayer vão completos. Quem só abriu o menu e fechou não manda nada.
#        Se o envio não terminou (PC desligado logo depois, sem internet), vai na próxima vez que o
#        jogo abrir ou fechar (logs\.relatorio-pendente).
# -Diag: o ThreadWatch chama com o jogo aberto quando os scripts de diagnóstico ([diag]) acusam
#        o jogador "morto-vivo" (vida 0 sem morrer), e de novo ao fechar se isso aconteceu.
#
# Todo relatório traz um resumo de multiplayer (se teve): quem hospedou, quem entrou e por qual
# IP (Radmin e rede local aparecem, IP público fica escondido), atraso do servidor, quedas.
# O de quem hospedou leva também as estatísticas e as quests de cada jogador do mundo, pra medir
# com quais mods o grupo mexeu (pack\metricas_mods.py).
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
    [string]$Java = '',
    [switch]$Diag            # bug de morte detectado pelo diagnóstico do KubeJS
)
$ErrorActionPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$inst = $PSScriptRoot
$agora = Get-Date
$stamp = $agora.ToString('yyyy-MM-dd_HH-mm')
if ($Auto) { $stamp += "-$PID" }  # fechar e abrir no mesmo minuto: um envio não apaga os arquivos do outro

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

function Semente([string]$levelDat) {
    # a semente identifica o mundo: assim relatórios repetidos do mesmo mundo não são somados duas vezes
    try {
        $fs = [IO.File]::Open($levelDat, 'Open', 'Read', 'ReadWrite')
        try {
            $ms = New-Object IO.MemoryStream
            (New-Object IO.Compression.GZipStream($fs, [IO.Compression.CompressionMode]::Decompress)).CopyTo($ms)
        } finally { $fs.Dispose() }
        $b = $ms.ToArray()
        $chave = "$([char]4)$([char]0)$([char]4)seed"
        $i = [Text.Encoding]::GetEncoding(28591).GetString($b).IndexOf($chave, [StringComparison]::Ordinal)
        if ($i -ge 0) {
            [byte[]]$v = $b[($i + $chave.Length)..($i + $chave.Length + 7)]
            [array]::Reverse($v)
            return [string][BitConverter]::ToInt64($v, 0)
        }
    } catch {}
    return 'sem-semente'
}

function Copiar-Estatisticas {
    # só quem hospeda tem: o mundo guarda as estatísticas e as quests de todos os jogadores.
    # Vai o último mundo salvo, em estatisticas\<semente>\<pasta do mundo>\ (lido pelo metricas_mods.py)
    $dat = Get-ChildItem -LiteralPath (Join-Path $inst 'saves') -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Get-Item -LiteralPath (Join-Path $_.FullName 'level.dat') -ErrorAction SilentlyContinue } |
        Sort-Object LastWriteTime | Select-Object -Last 1
    if (-not $dat) { return }
    # nome curto: o relatório baixado não pode passar dos 260 caracteres de caminho do Windows
    $nome = $dat.Directory.Name
    if ($nome.Length -gt 16) { $nome = $nome.Substring(0, 16).TrimEnd(' ', '.') }
    $sub = "estatisticas\$(Semente $dat.FullName)\$nome"
    foreach ($pasta in 'stats', 'ftbquests', 'advancements') {
        Get-ChildItem -LiteralPath (Join-Path $dat.Directory.FullName $pasta) -File -ErrorAction SilentlyContinue |
            Where-Object { $_.Extension -in '.json', '.snbt' } |
            ForEach-Object { Copiar $_ "$sub\$pasta" }
    }
    # contador de telas e dimensões (medidor_uso.js). É binário: copia sem passar pelo Copiar, que trata como texto
    $contador = Join-Path $dat.Directory.FullName 'kubejs_persistent_data.nbt'
    if (Test-Path -LiteralPath $contador) {
        try {
            $destino = Join-Path $tmp $sub
            New-Item -ItemType Directory $destino -Force | Out-Null
            Copy-Item -LiteralPath $contador -Destination $destino -ErrorAction Stop
            $script:n++
        } catch { Write-Host "  não consegui ler o contador de uso: $($_.Exception.Message)" }
    }
}

function Primeiro([string]$arq, [string]$padrao) {
    if (-not (Test-Path $arq)) { return $null }
    $m = Select-String -Path $arq -Pattern $padrao -List -ErrorAction SilentlyContinue
    if ($m) { return $m.Matches[0].Groups[1].Value }
    return $null
}

function Rotulo-IP([string]$ip) {
    # IP do Radmin e de rede local aparecem (ajudam a ver se o amigo usou o IP certo); IP público não
    if ($ip -match '^26\.\d+\.\d+\.\d+$') { return "$ip (Radmin)" }
    if ($ip -eq 'localhost' -or $ip -match '^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)') { return "$ip (rede local)" }
    if ($ip -match '^[\d\.]+$') { return 'IP público (escondido)' }
    return 'endereço (escondido)'
}

function Analisar-Multiplayer([string]$arq) {
    # o que aconteceu de multiplayer na sessão, do lado de quem hospedou e de quem entrou
    $r = @{ papel = $null; texto = ''; grave = $false }
    if (-not $arq -or -not (Test-Path $arq)) { return $r }
    try { $linhas = (Ler $arq) -split "`n" } catch { return $r }
    $linhas = $linhas -match 'ConnectScreen/\]|getsockopt: |Client disconnected with reason|Started serving on|isPublic: |PlayerList/\]: \S+\[/|lost connection: |Can''t keep up|Setting user: '
    $T = '^\[\S+ (\d\d:\d\d):\d\d\.\d+\] '
    $eu = $null; $porta = $null; $publico = $null
    $tentativas = @(); $falhas = @(); $quedas = @(); $entraram = @(); $sairam = @()
    $lagQtd = 0; $lagMax = 0; $lagMp = 0
    foreach ($l in $linhas) {
        $l = $l.TrimEnd()
        if ($l -match 'Setting user: (\S+)') { $eu = $Matches[1] }
        elseif ($l -match ($T + '.*ConnectScreen/\]: Connecting to ([^,]+), (\d+)')) { $tentativas += "$($Matches[1]) $(Rotulo-IP $Matches[2].Trim()) porta $($Matches[3])" }
        elseif ($l -match '(Connection (?:timed out|refused)): getsockopt: (?:[^/\s]*/)?([^:\s]+):(\d+)') { $falhas += "$($Matches[1]) ($(Rotulo-IP $Matches[2]) porta $($Matches[3]))" }
        elseif ($l -match ($T + '.*Client disconnected with reason: (.*)$')) { $quedas += "$($Matches[1]) $($Matches[2])" }
        elseif ($l -match 'Started serving on (\d+)') { $porta = $Matches[1] }
        elseif ($l -match 'isPublic: (\w+)') { $publico = $Matches[1] }
        elseif ($l -match ($T + '.*PlayerList/\]: (\S+)\[/([^:\]]+):\d+\] logged in')) { $entraram += "$($Matches[1]) $($Matches[2]) de $(Rotulo-IP $Matches[3])" }
        elseif ($l -match ($T + '.*lost connection: (.*)$')) {
            $quem = ($l -replace '^.*\]: ', '') -replace ' lost connection: .*$', ''
            if ($quem -ne $eu -and $quem -notmatch '[\(/]') { $sairam += "$($Matches[1]) $quem ($($Matches[2]))" }
        }
        elseif ($l -match 'Running (\d+)ms') {
            $ms = [int]$Matches[1]; $lagQtd++
            if ($ms -gt $lagMax) { $lagMax = $ms }
            if ($entraram.Count) { $lagMp++ }
        }
    }
    $t = @()
    if ($porta -or $entraram.Count) {
        $r.papel = 'hospedando'
        $lan = if ($porta) { "abriu LAN na porta $porta" } else { 'abriu o mundo' }
        if ($publico) { $lan += " (UPnP isPublic: $publico; no Radmin isso não importa)" }
        $t += $lan
        $t += if ($entraram.Count) { 'entraram: ' + ($entraram -join '; ') } else { 'ninguém entrou' }
        if ($sairam.Count) { $t += 'saíram: ' + ($sairam -join '; ') }
        if ($lagQtd) {
            $t += "servidor atrasado: $lagQtd avisos, pior atraso {0:N1} s ($lagMp com gente conectada). É isso que faz um parar de ver o outro se mexer." -f ($lagMax / 1000)
            $r.grave = $entraram.Count -and ($lagMax -ge 10000 -or $lagMp -ge 20)
        } else { $t += 'servidor sem atraso' }
    }
    if ($tentativas.Count) {
        if (-not $r.papel) { $r.papel = 'entrando' }
        $t += 'tentou entrar em: ' + (($tentativas | Select-Object -Last 4) -join '; ')
        if ($falhas.Count) { $t += 'não conectou: ' + (($falhas | Select-Object -Unique | Select-Object -Last 4) -join '; ') }
        if ($quedas.Count) { $t += 'caiu: ' + (($quedas | Select-Object -Last 3) -join '; ') }
        if ($falhas.Count -or $quedas.Count) { $r.grave = $true }
    }
    $txt = Limpar ($t -join "`n")
    if ($txt.Length -gt 1000) { $txt = $txt.Substring(0, 997) + '...' }
    $r.texto = $txt
    return $r
}

$latest = Join-Path $inst 'logs\latest.log'
# log da sessão que deu problema: ao abrir o jogo, o da anterior já foi compactado
$logSessao = $latest
if ($Inicio) {
    $ant = Get-ChildItem (Join-Path $inst 'logs') -Filter '20*.log.gz' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1
    $logSessao = if ($ant) { $ant.FullName } else { $null }
}
$mp = Analisar-Multiplayer $logSessao

# resumo de desempenho (ThreadWatch 0.7): tempos de carga, memória, atrasos do servidor e quem causou.
# Lido já no começo: ao abrir o jogo, o da sessão nova só aparece depois de 30 s.
$desempenho = $null
$arqResumo = Get-ChildItem (Join-Path $inst 'logs') -Filter 'resumo-*.txt' -File -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
if ($arqResumo -and $arqResumo.LastWriteTime -gt $agora.AddDays(-2)) {
    try {
        $desempenho = (Limpar (Ler $arqResumo.FullName)).Trim()
        if ($desempenho.Length -gt 1000) { $desempenho = $desempenho.Substring(0, 997) + '...' }
    } catch {}
}

# ---- no modo automático: só segue se aconteceu alguma coisa nesta sessão ----
$crashes = @(); $javaCrash = @(); $travas = @(); $fechouDoNada = $false; $ultimaLinha = $null
$crashNoLog = $null; $quando = $null
$leve = $false; $atrasado = $false; $meuPendente = $false
if ($Auto) {
    if (-not $Webhook) { exit 0 }
    $marca = Join-Path $inst 'logs\.ultimo-relatorio'
    $desde = if (Test-Path $marca) { (Get-Item $marca).LastWriteTime } else { $agora.AddHours(-3) }
    # envio que não terminou da outra vez: recomeça de onde ele começou (o arquivo guarda pid|desde)
    $pendente = Join-Path $inst 'logs\.relatorio-pendente'
    $outroEnviando = $false
    if (($EsperarPid -or $Inicio) -and (Test-Path $pendente)) {
        try {
            $pd = (Get-Content $pendente -Raw).Trim() -split '\|'
            $outro = Get-Process -Id ([int]$pd[0]) -ErrorAction SilentlyContinue
            $d = New-Object DateTime ([long]$pd[1])
            if ($outro -and $outro.ProcessName -eq 'powershell') {
                $outroEnviando = $true   # fechou e já abriu de novo: o outro ainda está mandando
            } elseif ($d -gt $agora.AddDays(-2)) {
                $atrasado = $true
                if ($d -lt $desde) { $desde = $d }
            }
        } catch {}
        if (-not $outroEnviando -and -not $atrasado) { Remove-Item $pendente -Force -ErrorAction SilentlyContinue }
    }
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
                # horário da sessão, pra ninguém achar que é o jogo que acabou de abrir
                $horas = [regex]::Matches($textoAnt, '(?m)^\[(?:\d\d\w{3}\d{4} )?(\d\d:\d\d):\d\d')
                $dia = if ((Split-Path $logSessao -Leaf) -match '^\d{4}-(\d\d)-(\d\d)') { "$($Matches[2])/$($Matches[1]) " } else { '' }
                if ($horas.Count) { $quando = "sessão de $dia$($horas[0].Groups[1].Value)–$($horas[$horas.Count - 1].Groups[1].Value)" }
                # o crash-report às vezes só sai no log (o jogo trava antes de salvar o arquivo)
                $iCrash = $textoAnt.IndexOf('---- Minecraft Crash Report ----')
                if ($iCrash -ge 0) {
                    $crashNoLog = Join-Path $env:TEMP "crash-no-log-$stamp.txt"
                    $trecho = $textoAnt.Substring($iCrash)
                    if ($trecho.Length -gt 400000) { $trecho = $trecho.Substring(0, 400000) }
                    [IO.File]::WriteAllText($crashNoLog, $trecho, (New-Object Text.UTF8Encoding($false)))
                }
            }
        }
    }
    New-Item -ItemType Directory (Split-Path $marca) -Force | Out-Null
    Set-Content $marca $agora.ToString('o')
    # problema de multiplayer só conta ao fechar o jogo (ao abrir seria o mesmo log de novo)
    $mpGrave = $mp.grave -and -not $Inicio
    $hospedou = $mp.papel -eq 'hospedando' -and $EsperarPid
    # a linha "jogando:" do resumo só existe se a pessoa entrou num mundo
    $jogou = $EsperarPid -and $desempenho -match '(?m)^jogando:'
    $problema = $crashes.Count -or $javaCrash.Count -or $travas.Count -or $fechouDoNada -or $mpGrave -or $Diag -or $atrasado
    if (-not ($problema -or $hospedou -or $jogou)) { exit 0 }
    $leve = -not $problema
    if (($EsperarPid -or $Inicio) -and -not $outroEnviando) {
        Set-Content $pendente "$PID|$($desde.Ticks)"
        $meuPendente = $true
    }
}

$tmp = Join-Path $env:TEMP "logs-modpack-$stamp"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory $tmp | Out-Null

$script:n = 0
Write-Host 'Juntando os logs...'
# sessão atual / última sessão
# o debug.log (o maior arquivo do zip) só vai em relatório manual, de crash ou de jogo que fechou do nada;
# em relatório de travamento, de multiplayer ou do diagnóstico de morte o latest.log basta
$levaDebug = (-not $Auto) -or $crashes.Count -or $javaCrash.Count -or $crashNoLog -or $fechouDoNada
foreach ($nome in 'latest.log', 'debug.log', 'threadwatch.log', 'stderr_stream.log') {
    if ($nome -eq 'debug.log' -and -not $levaDebug) { continue }
    $f = Join-Path $inst "logs\$nome"
    if (Test-Path $f) { Copiar (Get-Item $f) 'logs' }
}
# sessões anteriores (se o jogo foi aberto de novo depois do problema)
if (-not $leve) {
    Recentes 'logs' '20*.log.gz' 2 | Sort-Object LastWriteTime -Descending | Select-Object -First 3 | ForEach-Object { Copiar $_ 'logs\anteriores' }
}
function Medidas([string]$filtro) {
    # relatório leve: só o que é desta sessão
    if ($leve) { Novos 'logs' $filtro } else { Recentes 'logs' $filtro 2 }
}
# travamentos (ThreadWatch), crashes do jogo e do Java
# só os desta sessão (os novos desde o último relatório) e, no mínimo, os 5 mais recentes; teto de 15.
# Antes iam todos os dos últimos 7 dias: dezenas de arquivos velhos, uns 24 MB por zip.
$travZip = @(if (-not $leve) { Recentes 'logs' 'travamento-*.txt' 7 | Sort-Object LastWriteTime -Descending })
$qtdTrav = [math]::Min(15, [math]::Max(5, $travas.Count))
$travZip | Select-Object -First $qtdTrav | ForEach-Object { Copiar $_ 'travamentos' }
if ($travZip.Count -gt $qtdTrav) { Write-Host "  (travamentos: $qtdTrav de $($travZip.Count) dos últimos 7 dias)" }
# perfil por mod (ThreadWatch 0.5): quanto tempo cada mod ocupou na abertura, na entrada e jogando
Medidas 'perfil-*.txt' | ForEach-Object { Copiar $_ 'perfil' }
# engasgos (ThreadWatch 0.6): travadas curtas da tela jogando, com a tela aberta e o mod
Medidas 'engasgos-*.txt' | ForEach-Object { Copiar $_ 'engasgos' }
# sessão (ThreadWatch 0.7): memória, CPU, limpezas e atrasos do servidor ao longo da partida
Medidas 'sessao-*.txt' | ForEach-Object { Copiar $_ 'sessao' }
Medidas 'resumo-*.txt' | ForEach-Object { Copiar $_ 'sessao' }
Recentes 'logs\kubejs' '*.log' 2 | ForEach-Object { Copiar $_ 'kubejs' }
if (-not $leve) {
    Recentes 'crash-reports' '*.txt' 7 | ForEach-Object { Copiar $_ 'crash-reports' }
    Recentes '.' 'hs_err_pid*.log' 7 | ForEach-Object { Copiar $_ 'crash-java' }
    Recentes 'logs\crash_assistant' '*' 7 | ForEach-Object { Copiar $_ 'crash_assistant' }
}

if ($mp.papel -ne 'entrando') {
    try { Copiar-Estatisticas } catch { Write-Host "  estatísticas do mundo não foram: $($_.Exception.Message)" }
}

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
    $maxMB = $null
    $cfg = Join-Path (Split-Path $inst) 'instance.cfg'
    if (Test-Path $cfg) {
        $max = (Select-String -Path $cfg -Pattern '^MaxMemAlloc=(\d+)' -List).Matches.Groups[1].Value
        if ($max) { $maxMB = [int]$max; $pc['ram do jogo'] = "{0:N1} GB (Prism)" -f ($max / 1024) }
    }
    $cfgCf = Join-Path $inst 'minecraftinstance.json'
    if (-not $maxMB -and (Test-Path $cfgCf)) {
        $max = (Select-String -Path $cfgCf -Pattern '"allocatedMemory":\s*(\d+)' -List).Matches.Groups[1].Value
        if ($max) { $maxMB = [int]$max; $pc['ram do jogo'] = "{0:N1} GB (CurseForge)" -f ($max / 1024) }
    }
    if ($maxMB) {
        # mesma tabela do aviso do jogo (config/memorysettings.json): até 16 GB no PC -> 8 GB, mais que isso -> 12 GB
        $totalGB = $cs.TotalPhysicalMemory / 1GB
        $recGB = if ($totalGB -le 16.5) { 8 } else { 12 }
        $jogoGB = $maxMB / 1024
        $sobra = $totalGB - $jogoGB
        if ($jogoGB -gt 16 -or $jogoGB -gt $recGB * 1.4 -or $sobra -lt 6) {
            $pc['ram do jogo'] += " :warning: demais pra esse PC (sobram {0:N1} GB pro Windows); o recomendado é {1} GB" -f $sobra, $recGB
        }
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
    $pag = @(Get-CimInstance Win32_PageFileUsage -ErrorAction SilentlyContinue)
    if ($pag.Count) {
        $pc['paginação'] = "{0:N1} GB em uso, pico {1:N1} GB, tamanho {2:N1} GB" -f (($pag | Measure-Object CurrentUsage -Sum).Sum / 1024), (($pag | Measure-Object PeakUsage -Sum).Sum / 1024), (($pag | Measure-Object AllocatedBaseSize -Sum).Sum / 1024)
    }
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

# ---- linhas do diagnóstico de morte (scripts [diag] do KubeJS) ----
$script:diagAnom = @(); $script:diagArq = $null
if ($Diag -and (Test-Path $latest)) {
    try {
        # linhas [diag] e o que vem logo abaixo delas sem cabeçalho de log (pilhas do console.trace)
        $dl = New-Object Collections.Generic.List[string]; $dentro = $false
        foreach ($l in ((Ler $latest) -split "`r?`n")) {
            if ($l.Contains('[diag')) { $dl.Add($l); $dentro = $true }
            elseif ($dentro -and $l -and $l -notmatch '^\[\d') { $dl.Add($l) }
            else { $dentro = $false }
        }
        $dl = @($dl | Select-Object -Last 20000)
        $script:diagAnom = @($dl | Where-Object { $_.Contains('[diag') -and $_.Contains('ANOMALIA') } | ForEach-Object {
            $x = Limpar ($_ -replace '^.*?\[diag', '[diag'); if ($x.Length -gt 700) { $x.Substring(0, 700) + '...' } else { $x } })
        if ($dl.Count) {
            $script:diagArq = Join-Path $env:TEMP "diag-$stamp.log"
            [IO.File]::WriteAllText($script:diagArq, ($dl -join "`n"), (New-Object Text.UTF8Encoding($false)))
        }
    } catch {}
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
    # logo ao abrir (-Inicio) o jogo ainda não chegou no 'Setting user'; o nick já está nos argumentos da 1ª linha
    if (-not $nick) { $nick = Primeiro (Join-Path $inst 'logs\debug.log') '--username, ([^,\s]+)' }
    if (-not $nick) { $nick = Primeiro $latest '--username, ([^,\s]+)' }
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
    } elseif ($crashNoLog) {
        $titulo = "Crash ($(if ($quando) { $quando } else { 'sessão anterior' })): $nick"; $cor = 15158332
        $principal = $crashNoLog
        $resumo = 'Isso é da última vez que o jogo foi aberto, não do jogo aberto agora. O crash-report saiu só no log: o jogo travou antes de salvar o arquivo em crash-reports.'
        $rc = Resumo-Crash $crashNoLog
        if ($rc) { $resumo += "`n`n" + $rc }
    } elseif ($fechouDoNada) {
        $titulo = "O jogo fechou do nada$(if ($quando) { " ($quando)" }): $nick"; $cor = 15105570
        $resumo = 'Sem crash-report. Pode ser falta de RAM, o Windows matando o processo, o jogo fechado à força (Matar no Prism, Gerenciador de Tarefas) ou o PC desligado com o jogo aberto.'
        if ($Inicio) { $resumo = 'Isso é da última vez que o jogo foi aberto, não do jogo aberto agora. ' + $resumo }
        if ($ultimaLinha) { $resumo += "`n`nÚltima linha do log:`n" + $ultimaLinha.Substring(0, [math]::Min(300, $ultimaLinha.Length)) }
    } elseif ($travas.Count) {
        $titulo = "Travamento: $nick ($($travas.Count)x)"; $cor = 15844367
        $principal = $travas[-1].FullName
        $resumo = ((Ler $principal) -split "`r?`n" | Select-Object -First 2) -join "`n"
    } elseif ($Diag) {
        $titulo = "Bug de morte (vida 0 sem morrer), no jogo de $nick"; $cor = 10038562
        $resumo = 'O diagnóstico pegou alguém com vida 0 sem morrer.'
        if ($EsperarPid) { $resumo += ' (relatório de quando o jogo fechou, com a sessão inteira)' }
        if ($script:diagAnom) { $resumo += "`n`n" + (($script:diagAnom | Select-Object -Last 4) -join "`n`n") }
    } elseif ($Auto -and $mp.grave) {
        $titulo = "Multiplayer: $nick ($($mp.papel))"; $cor = 10181046
        $resumo = if ($mp.papel -eq 'hospedando') { 'O servidor (o PC de quem hospedou) ficou atrasado: os outros param de se ver mexendo, mas o FPS fica normal.' } else { 'Problema pra entrar ou ficar no mundo de outra pessoa.' }
    } elseif ($Auto) {
        $onde = if ($mp.papel -eq 'hospedando') { 'hospedando' } elseif ($mp.papel) { 'no mundo de outra pessoa' } else { 'singleplayer' }
        $titulo = "Sessão ($onde): $nick"; $cor = 3066993
        $resumo = if ($atrasado) { 'O relatório não saiu quando o jogo fechou (PC desligado logo depois ou sem internet) e foi agora.' } else { 'O jogo fechou normal. Relatório de rotina, pra acompanhar o desempenho.' }
    } else {
        $titulo = "Relatório manual: $nick"; $cor = 3447003
        $resumo = 'Mandado pelo enviar-logs.bat.'
    }

    $links = @()
    if ($script:diagArq) {
        $u = Subir-Mclogs $script:diagArq
        if ($u) { $links += "[só as linhas do diagnóstico]($u)" }
    }
    if ($principal) {
        $u = Subir-Mclogs $principal
        if ($u) { $links += "[$(Split-Path $principal -Leaf)]($u)" }
    }
    # no relatório leve o log já vai no zip; link só se o zip não couber no Discord
    if ($logSessao -and (Test-Path $logSessao) -and -not ($leve -and (Get-Item $zip).Length -lt 9MB)) {
        $u = Subir-Mclogs $logSessao
        if ($u) { $links += "[$(if ($Inicio) { 'log da sessão (' + (Split-Path $logSessao -Leaf) + ')' } else { 'latest.log' })]($u)" }
    }

    $campos = @(@{ name = 'jogador'; value = $nick; inline = $true })
    if ($mp.papel) { $campos += @{ name = "multiplayer ($($mp.papel))"; value = $mp.texto; inline = $false } }
    if ($desempenho) { $campos += @{ name = 'desempenho'; value = $desempenho; inline = $false } }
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
        username = "Relatório de $nick"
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
        if ($meuPendente) { Remove-Item $pendente -Force -ErrorAction SilentlyContinue }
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

if ($script:diagArq) { Remove-Item $script:diagArq -Force -ErrorAction SilentlyContinue }
if ($crashNoLog) { Remove-Item $crashNoLog -Force -ErrorAction SilentlyContinue }
if ($Auto) {
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    exit 0
}
if (-not $Destino) { Start-Process explorer.exe "/select,`"$zip`"" }
