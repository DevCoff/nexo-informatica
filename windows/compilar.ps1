<#
.SYNOPSIS
Compila o inicializador nativo Windows x64 NexoInformatica.exe a partir de windows/NexoInformatica.cs.

.DESCRIPTION
Utiliza o compilador C# nativo do .NET Framework 4.x x64 presente no Windows 10/11,
sem exigir SDKs externos, Electron ou compactadores de executáveis.
#>
param(
    [string]$Saida = (Join-Path $PSScriptRoot 'build\NexoInformatica.exe')
)

$ErrorActionPreference = 'Stop'

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
    throw "Compilador C# x64 não encontrado em: $csc"
}

$fonte = Join-Path $PSScriptRoot 'NexoInformatica.cs'
if (-not (Test-Path $fonte)) {
    throw "Código-fonte não encontrado em: $fonte"
}

$dirSaida = Split-Path -Parent $Saida
if ($dirSaida -and -not (Test-Path $dirSaida)) {
    New-Item -ItemType Directory -Force -Path $dirSaida | Out-Null
}

$argsCompilacao = @(
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    '/codepage:65001',
    '/utf8output',
    '/reference:System.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll',
    "/out:$Saida",
    $fonte
)

& $csc @argsCompilacao
if ($LASTEXITCODE -ne 0) {
    throw "Falha na compilação de NexoInformatica.exe (código $LASTEXITCODE)."
}

$arq = Get-Item $Saida
$hash = (Get-FileHash -Path $Saida -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host "Compilado com sucesso: $($arq.FullName)"
Write-Host "Tamanho: $($arq.Length) bytes ($([math]::Round($arq.Length / 1KB, 2)) KB)"
Write-Host "SHA-256: $hash"
