<#
.SYNOPSIS
Monitora o workspace do Limiar e bloqueia alteracoes que nao sejam documentacao.

.DESCRIPTION
Compara os arquivos do workspace com um baseline salvo em .git\limiar-agent-monitor.
Criar, modificar ou apagar arquivos de documentacao (.md, .mdx, .markdown, .rst,
.txt, .adoc, .pdf) e permitido e registrado no log. Qualquer outra alteracao gera
.git\limiar-agent-monitor\violation.json e encerra o monitor com codigo 2.

Caches e ferramentas pesadas ficam fora do snapshot: .git, node_modules, .local,
target, src-tauri/target e src-tauri/gen.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\monitor-agents.ps1 -Init
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\monitor-agents.ps1 -IntervalSeconds 1
#>
[CmdletBinding()]
param(
    [ValidateRange(1, 3600)]
    [int]$IntervalSeconds = 1,

    [ValidateRange(1, 3600)]
    [int]$HeartbeatPolls = 300,

    [string]$Root = '',

    [switch]$Init,

    [switch]$Once
)

$ErrorActionPreference = 'Stop'
if (!$Root) { $Root = Split-Path -Parent $PSScriptRoot }
$Root = [IO.Path]::GetFullPath($Root).TrimEnd('\', '/')
$GitDir = Join-Path $Root '.git'
$StateDir = Join-Path $GitDir 'limiar-agent-monitor'
$BaselinePath = Join-Path $StateDir 'baseline.json'
$LogPath = Join-Path $StateDir 'events.log'
$ViolationPath = Join-Path $StateDir 'violation.json'
$PidPath = Join-Path $StateDir 'monitor.pid'

# Caminhos relativos normalizados com "/" e em minusculas para comparacao.
$ExcludedPrefixes = @(
    '.git/',
    'node_modules/',
    '.local/',
    'target/',
    'src-tauri/target/',
    'src-tauri/gen/'
)
$DocExtensions = @('.md', '.mdx', '.markdown', '.rst', '.txt', '.adoc', '.pdf')

if (!(Test-Path -LiteralPath $GitDir -PathType Container)) {
    throw "Repositorio Git nao encontrado em $Root. Rode git init antes de monitorar."
}
New-Item -ItemType Directory -Path $StateDir -Force | Out-Null

function ConvertTo-RelativePath([string]$FullPath) {
    return $FullPath.Substring($Root.Length + 1).Replace('\', '/')
}

function Test-Excluded([string]$Relative) {
    $probe = ($Relative + '/').ToLowerInvariant()
    foreach ($prefix in $ExcludedPrefixes) {
        if ($probe.StartsWith($prefix, [StringComparison]::Ordinal)) { return $true }
    }
    return $false
}

function Test-IsDoc([string]$Relative) {
    $extension = [IO.Path]::GetExtension($Relative).ToLowerInvariant()
    return $DocExtensions -contains $extension
}

function Get-Sha256([string]$Path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $share = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
    $stream = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, $share)
    try {
        $hash = $sha.ComputeHash($stream)
        return ([BitConverter]::ToString($hash)).Replace('-', '').ToLowerInvariant()
    }
    finally {
        $stream.Dispose()
        $sha.Dispose()
    }
}

function Read-Baseline {
    $baseline = @{}
    if (!(Test-Path -LiteralPath $BaselinePath -PathType Leaf)) { return $baseline }
    $raw = Get-Content -LiteralPath $BaselinePath -Raw -Encoding UTF8
    if (!$raw -or !$raw.Trim()) { return $baseline }
    $parsed = $raw | ConvertFrom-Json
    foreach ($property in $parsed.PSObject.Properties) {
        $baseline[$property.Name] = @{
            Len = [long]$property.Value.len
            Ticks = [long]$property.Value.ticks
            Sha = [string]$property.Value.sha
        }
    }
    return $baseline
}

function Write-Baseline($Snapshot) {
    $ordered = [ordered]@{}
    foreach ($relative in ($Snapshot.Keys | Sort-Object)) {
        $state = $Snapshot[$relative]
        $ordered[$relative] = [ordered]@{
            len = [long]$state.Len
            ticks = [long]$state.Ticks
            sha = [string]$state.Sha
        }
    }
    $ordered | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $BaselinePath -Encoding UTF8
}

function Get-Snapshot($Previous) {
    $snapshot = @{}
    $pending = New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($Root)

    while ($pending.Count -gt 0) {
        $directory = $pending.Pop()
        foreach ($entry in [IO.Directory]::EnumerateFileSystemEntries($directory)) {
            $relative = ConvertTo-RelativePath $entry
            if (Test-Excluded $relative) { continue }

            $attributes = [IO.File]::GetAttributes($entry)
            if (($attributes -band [IO.FileAttributes]::Directory) -ne 0) {
                if (($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
                $pending.Push($entry)
                continue
            }

            try {
                $info = New-Object IO.FileInfo($entry)
                $length = [long]$info.Length
                $ticks = [long]$info.LastWriteTimeUtc.Ticks
            }
            catch [IO.FileNotFoundException] { continue }
            catch [IO.DirectoryNotFoundException] { continue }

            $sha = $null
            if ($Previous.ContainsKey($relative)) {
                $old = $Previous[$relative]
                if ($old.Len -eq $length -and $old.Ticks -eq $ticks) {
                    $sha = $old.Sha
                }
            }
            if ($null -eq $sha) {
                try {
                    $sha = Get-Sha256 $entry
                }
                catch [IO.FileNotFoundException] { continue }
                catch [IO.DirectoryNotFoundException] { continue }
            }

            $snapshot[$relative] = @{ Len = $length; Ticks = $ticks; Sha = $sha }
        }
    }
    return $snapshot
}

function Get-Changes($Baseline, $Current) {
    $changes = New-Object 'System.Collections.Generic.List[object]'
    foreach ($relative in $Current.Keys) {
        if (!$Baseline.ContainsKey($relative)) {
            $changes.Add([pscustomobject]@{
                Kind = 'created'
                Path = $relative
                Doc = (Test-IsDoc $relative)
            })
        }
        elseif ($Baseline[$relative].Sha -ne $Current[$relative].Sha) {
            $changes.Add([pscustomobject]@{
                Kind = 'modified'
                Path = $relative
                Doc = (Test-IsDoc $relative)
            })
        }
    }
    foreach ($relative in $Baseline.Keys) {
        if (!$Current.ContainsKey($relative)) {
            $changes.Add([pscustomobject]@{
                Kind = 'deleted'
                Path = $relative
                Doc = (Test-IsDoc $relative)
            })
        }
    }
    return @($changes | Sort-Object -Property Path, Kind)
}

function Write-Log([string]$Message) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Add-Content -LiteralPath $LogPath -Value $line -Encoding UTF8
    [Console]::Out.WriteLine($line)
    [Console]::Out.Flush()
}

function Test-MetadataChanged($Baseline, $Current) {
    foreach ($relative in $Current.Keys) {
        if ($Baseline.ContainsKey($relative)) {
            $old = $Baseline[$relative]
            $new = $Current[$relative]
            if ($old.Len -ne $new.Len -or $old.Ticks -ne $new.Ticks) { return $true }
        }
    }
    return $false
}

function Invoke-MonitorCheck {
    $baseline = Read-Baseline
    $snapshot = Get-Snapshot $baseline
    $changes = @(Get-Changes $baseline $snapshot)

    if ($changes.Count -eq 0) {
        # Atualizacoes que mudaram apenas metadados (ex.: tocar sem alterar conteudo).
        if (Test-MetadataChanged $baseline $snapshot) { Write-Baseline $snapshot }
        return 0
    }

    $blocked = @($changes | Where-Object { -not $_.Doc })
    if ($blocked.Count -gt 0) {
        $summary = ($blocked | ForEach-Object { '{0} {1}' -f $_.Kind, $_.Path }) -join '; '
        $detail = [ordered]@{
            detectedAt = (Get-Date).ToString('o')
            root = $Root
            changes = @($changes | ForEach-Object {
                [ordered]@{ kind = $_.Kind; path = $_.Path; doc = [bool]$_.Doc }
            })
        }
        $detail | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $ViolationPath -Encoding UTF8
        foreach ($change in $changes) {
            $tag = if ($change.Doc) { 'doc permitida' } else { 'BLOQUEADA' }
            Write-Log ('{0}: {1} {2}' -f $tag, $change.Kind, $change.Path)
        }
        Write-Log ('VIOLACAO: alteracao nao-doc detectada: ' + $summary)
        return 2
    }

    $summary = ($changes | ForEach-Object { '{0} {1}' -f $_.Kind, $_.Path }) -join '; '
    Write-Log ('Mudancas permitidas (doc): ' + $summary)
    Write-Baseline $snapshot
    return 0
}

if ($Init) {
    if (Test-Path -LiteralPath $ViolationPath) { Remove-Item -LiteralPath $ViolationPath -Force }
    $snapshot = Get-Snapshot @{}
    Write-Baseline $snapshot
    Write-Log ('Baseline registrado: {0} arquivos monitorados (caches de build excluidos).' -f $snapshot.Count)
    exit 0
}

if (!(Test-Path -LiteralPath $BaselinePath -PathType Leaf)) {
    throw "Baseline ausente. Rode o script com -Init antes de monitorar."
}

if ($Once) {
    $code = Invoke-MonitorCheck
    if ($code -eq 0) { Write-Output 'Monitor: nenhuma alteracao proibida desde o baseline.' }
    exit $code
}

if (Test-Path -LiteralPath $PidPath) {
    $oldPidText = (Get-Content -LiteralPath $PidPath -Raw -ErrorAction SilentlyContinue).Trim()
    $oldPid = 0
    if ([int]::TryParse($oldPidText, [ref]$oldPid)) {
        $oldProcess = Get-Process -Id $oldPid -ErrorAction SilentlyContinue
        if ($oldProcess -and @('powershell', 'pwsh') -contains $oldProcess.ProcessName) {
            throw "Ja existe um monitor ativo (PID $oldPid)."
        }
    }
    Remove-Item -LiteralPath $PidPath -Force -ErrorAction SilentlyContinue
}

$exitCode = 0
if (Test-Path -LiteralPath $ViolationPath) { Remove-Item -LiteralPath $ViolationPath -Force }
Set-Content -LiteralPath $PidPath -Value $PID -Encoding ASCII
try {
    $fileCount = (Read-Baseline).Count
    Write-Log ('Monitor iniciado em {0}. PID {1}. Intervalo: {2}s. Baseline: {3} arquivos.' -f $Root, $PID, $IntervalSeconds, $fileCount)
    $polls = 0
    while ($true) {
        try {
            $exitCode = Invoke-MonitorCheck
        }
        catch {
            # Erros transitorios (arquivo removido durante a leitura, lock etc.) nao encerram o monitor.
            Write-Log ('Falha transitoria ignorada: ' + $_.Exception.Message)
            $exitCode = 0
        }
        if ($exitCode -ne 0) { break }
        $polls++
        if (($polls % $HeartbeatPolls) -eq 0) {
            Write-Log ('Heartbeat: monitor ativo. Baseline: {0} arquivos.' -f (Read-Baseline).Count)
        }
        Start-Sleep -Seconds $IntervalSeconds
    }
}
finally {
    $recordedPid = ''
    if (Test-Path -LiteralPath $PidPath) {
        $recordedPid = (Get-Content -LiteralPath $PidPath -Raw -ErrorAction SilentlyContinue).Trim()
    }
    if ($recordedPid -eq [string]$PID) {
        Remove-Item -LiteralPath $PidPath -Force -ErrorAction SilentlyContinue
    }
}
exit $exitCode
