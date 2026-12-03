# Junta os logs do modpack num .zip na Área de Trabalho, pra mandar quando o jogo crashar ou travar.
# Roda pelo enviar-logs.bat (dois cliques). Não envia nada sozinho: só cria o arquivo.
param([string]$Destino = '')  # só pra teste; normal é a Área de Trabalho
$ErrorActionPreference = 'Continue'
$inst = $PSScriptRoot
$agora = Get-Date
$stamp = $agora.ToString('yyyy-MM-dd_HH-mm')
$tmp = Join-Path $env:TEMP "logs-modpack-$stamp"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory $tmp | Out-Null

function Limpar([string]$texto) {
    # token da conta Microsoft e afins nunca vão no zip
    $texto = [regex]::Replace($texto, '(--accessToken[,= ]+)[^,\]\s]+', '$1***')
    $texto = [regex]::Replace($texto, 'eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]*', '***')
    $texto = [regex]::Replace($texto, '(?i)((?:access|refresh|xbl|xsts)?_?token|session(?:id)?)("?\s*[:=]\s*"?)[A-Za-z0-9_\-\.]{16,}', '$1$2***')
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
if (Test-Path $mods) {
    Get-ChildItem $mods -File | Sort-Object Name | ForEach-Object { $_.Name } | Out-File (Join-Path $tmp 'mods.txt') -Encoding utf8
}

# PC de quem mandou
try {
    $cs = Get-CimInstance Win32_ComputerSystem
    $os = Get-CimInstance Win32_OperatingSystem
    $linhas = @(
        "gerado em: $($agora.ToString('yyyy-MM-dd HH:mm:ss'))",
        "windows: $($os.Caption) $($os.Version)",
        "cpu: $((Get-CimInstance Win32_Processor | Select-Object -First 1).Name)",
        ("ram: {0:N1} GB total, {1:N1} GB livre agora" -f ($cs.TotalPhysicalMemory / 1GB), ($os.FreePhysicalMemory * 1KB / 1GB))
    )
    Get-CimInstance Win32_VideoController | ForEach-Object { $linhas += "gpu: $($_.Name) (driver $($_.DriverVersion))" }
    Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { $linhas += ("disco {0} {1:N0} GB livres" -f $_.DeviceID, ($_.FreeSpace / 1GB)) }
    $linhas += 'programas pesados abertos:'
    Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 12 | ForEach-Object { $linhas += ("  {0,-28} {1,6:N0} MB" -f $_.ProcessName, ($_.WorkingSet64 / 1MB)) }
    $linhas | Out-File (Join-Path $tmp 'pc.txt') -Encoding utf8
} catch {}

$desk = if ($Destino) { $Destino } else { [Environment]::GetFolderPath('Desktop') }
$zip = Join-Path $desk "logs-modpack-$stamp.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $tmp '*') -DestinationPath $zip -CompressionLevel Optimal
Remove-Item $tmp -Recurse -Force

$mb = (Get-Item $zip).Length / 1MB
Write-Host ''
Write-Host ("Pronto! {0} arquivos juntados em:" -f $script:n)
Write-Host "  $zip  ($([math]::Round($mb, 1)) MB)"
Write-Host 'Manda esse arquivo no grupo. (Não vai senha nem token da conta nele.)'
if (-not $Destino) { Start-Process explorer.exe "/select,`"$zip`"" }
