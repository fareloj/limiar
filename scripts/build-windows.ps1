# Compila a versão portátil. O arquivo local de configuração continua separado do executável.
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $project
try {
    . "$PSScriptRoot\windows-env.ps1"
    $target = Join-Path $project 'Limiar-assistente.exe'
    $running = Get-Process -Name Limiar -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $target }
    if ($running) {
        throw 'Feche a janela do Limiar antes de substituir o executável.'
    }
    # O Tauri escreve avisos informativos em stderr; em PowerShell 7 isso não pode abortar o build.
    $previousErrorAction = $ErrorActionPreference
    $previousNativePreference = $null
    if (Test-Path variable:PSNativeCommandUseErrorActionPreference) {
        $previousNativePreference = $PSNativeCommandUseErrorActionPreference
        $PSNativeCommandUseErrorActionPreference = $false
    }
    $ErrorActionPreference = 'Continue'
    try {
        npm.cmd run release
        $code = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousErrorAction
        if ($null -ne $previousNativePreference) {
            $PSNativeCommandUseErrorActionPreference = $previousNativePreference
        }
    }
    if ($code -ne 0) { throw 'A compilação do Limiar falhou.' }
    Copy-Item -LiteralPath '.\src-tauri\target\release\limiar.exe' -Destination $target -Force
    Get-Item -LiteralPath $target | Select-Object FullName, Length, LastWriteTime
}
finally {
    Pop-Location
}
