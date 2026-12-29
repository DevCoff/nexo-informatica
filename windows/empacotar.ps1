<#
.SYNOPSIS
Empacota a distribuição acadêmica Windows x64 da Nexo Informática e gera o ZIP técnico provisório.

.DESCRIPTION
1. Gera a versão portátil dist/Nexo.html via node montar.mjs.
2. Compila NexoInformatica.exe (C# x64) via windows/compilar.ps1.
3. Baixa (se necessário) e valida SHA-256 da distribuição oficial PHP 8.3.38 NTS x64.
4. Monta a pasta de entrega com somente os componentes necessários, licenças, LEIA-ME.txt e SHA256SUMS.txt.
5. Gera o ZIP técnico provisório validando ausência de segredos e limite de 40 MB.
#>
param(
    [string]$DestinoEntrega = 'E:\Nexos\Entrega-Projeto-IV',
    [string]$CaminhoZip = 'E:\Nexos\NexoInformatica-Entrega-Tecnica.zip',
    [string]$CachePhp = (Join-Path $env:TEMP 'nexo_php_cache')
)

$ErrorActionPreference = 'Stop'

$raizRepo = Split-Path -Parent $PSScriptRoot
$phpVersao = '8.3.38'
$phpArquivo = "php-$phpVersao-nts-Win32-vs16-x64.zip"
$phpUrl = "https://windows.php.net/downloads/releases/$phpArquivo"
$phpSha256Esperado = '609140c75d5a7af995ab350be3f5a0013940b9c36bfb5d7396ce11c94a50ca03'

# 1. Atualizar dist/Nexo.html
Push-Location $raizRepo
try {
    & node montar.mjs
    if ($LASTEXITCODE -ne 0) { throw "Falha ao executar node montar.mjs" }
} finally {
    Pop-Location
}

# 2. Compilar NexoInformatica.exe
$exeBuild = Join-Path $PSScriptRoot 'build\NexoInformatica.exe'
& (Join-Path $PSScriptRoot 'compilar.ps1') -Saida $exeBuild

# 3. Obter e validar PHP 8.3.38 oficial x64
New-Item -ItemType Directory -Force -Path $CachePhp | Out-Null
$phpZip = Join-Path $CachePhp $phpArquivo
if (-not (Test-Path $phpZip)) {
    Write-Host "Baixando PHP $phpVersao oficial de $phpUrl ..."
    Invoke-WebRequest -Uri $phpUrl -Headers @{ 'User-Agent' = 'NexoInformatica-Build/1.0' } -OutFile $phpZip
}
$phpShaAtual = (Get-FileHash -Path $phpZip -Algorithm SHA256).Hash.ToLowerInvariant()
if ($phpShaAtual -ne $phpSha256Esperado) {
    throw "Integridade SHA-256 do PHP falhou! Esperado: $phpSha256Esperado | Obtido: $phpShaAtual"
}
$phpExtraido = Join-Path $CachePhp "php-$phpVersao-extracted"
if (-not (Test-Path (Join-Path $phpExtraido 'php.exe'))) {
    if (Test-Path $phpExtraido) { Remove-Item -Recurse -Force $phpExtraido }
    Expand-Archive -Path $phpZip -DestinationPath $phpExtraido -Force
}

# 4. Limpar apenas os diretórios técnicos dentro de DestinoEntrega (preservando eventuais arquivos pessoais do usuário)
New-Item -ItemType Directory -Force -Path $DestinoEntrega | Out-Null
$itensTecnicos = @('NexoInformatica', 'Codigo-Fonte', 'Versao-Portatil', 'LICENCAS', 'LEIA-ME.txt', 'SHA256SUMS.txt')
foreach ($item in $itensTecnicos) {
    $alvo = Join-Path $DestinoEntrega $item
    if (Test-Path $alvo) { Remove-Item -Recurse -Force $alvo }
}

# 5. Montar NexoInformatica/
$dirApp = Join-Path $DestinoEntrega 'NexoInformatica'
$dirPhp = Join-Path $dirApp 'php'
$dirPhpExt = Join-Path $dirPhp 'ext'
New-Item -ItemType Directory -Force -Path $dirPhpExt | Out-Null

Copy-Item -Path $exeBuild -Destination (Join-Path $dirApp 'NexoInformatica.exe')
Copy-Item -Path (Join-Path $phpExtraido 'php.exe') -Destination $dirPhp
Copy-Item -Path (Join-Path $phpExtraido 'php8.dll') -Destination $dirPhp
Copy-Item -Path (Join-Path $phpExtraido 'license.txt') -Destination $dirPhp
Copy-Item -Path (Join-Path $phpExtraido 'ext\php_mbstring.dll') -Destination $dirPhpExt
Copy-Item -Path (Join-Path $PSScriptRoot 'php.ini') -Destination (Join-Path $dirPhp 'php.ini')

foreach ($pasta in @('public', 'src', 'banco')) {
    Copy-Item -Path (Join-Path $raizRepo $pasta) -Destination (Join-Path $dirApp $pasta) -Recurse
}
# Remover subpasta docker de banco/ dentro do executável (mantida completa em Codigo-Fonte/)
$dockerNoApp = Join-Path $dirApp 'banco\docker'
if (Test-Path $dockerNoApp) { Remove-Item -Recurse -Force $dockerNoApp }

# 6. Montar Codigo-Fonte/ (somente arquivos rastreados/limpos, sem .git, .env*, binários ou backups)
$dirFonte = Join-Path $DestinoEntrega 'Codigo-Fonte'
New-Item -ItemType Directory -Force -Path $dirFonte | Out-Null

$excluirDirs = @('.git', 'dist', 'backups', '.vscode', '.idea', '__pycache__', '.venv')
$excluirRel = @('windows\build')
Get-ChildItem -Path $raizRepo -Force | ForEach-Object {
    $nome = $_.Name
    if ($excluirDirs -contains $nome) { return }
    if ($nome -like '.env*' -and $nome -ne '.env.example') { return }
    if ($nome -match '\.(exe|dll|zip|log|pem|crt|sha256)$' -or $nome -like '*.sql.bak' -or $nome -like '*.dump.sql') { return }
    if ($nome -eq 'compose.override.yaml') { return }

    $dest = Join-Path $dirFonte $nome
    if ($_.PSIsContainer) {
        Copy-Item -Path $_.FullName -Destination $dest -Recurse -Force
    } else {
        Copy-Item -Path $_.FullName -Destination $dest -Force
    }
}
foreach ($rel in $excluirRel) {
    $p = Join-Path $dirFonte $rel
    if (Test-Path $p) { Remove-Item -Recurse -Force $p }
}
# Varredura defensiva extra dentro de Codigo-Fonte/ e NexoInformatica/
Get-ChildItem -Path $dirFonte -Recurse -Force -File | Where-Object {
    ($_.Name -like '.env*' -and $_.Name -ne '.env.example') -or
    $_.Name -match '\.(exe|dll|zip|log|pem|crt|sha256)$' -or
    $_.Name -like '*.sql.bak' -or $_.Name -like '*.dump.sql'
} | Remove-Item -Force

# 7. Montar Versao-Portatil/
$dirPortatil = Join-Path $DestinoEntrega 'Versao-Portatil'
New-Item -ItemType Directory -Force -Path $dirPortatil | Out-Null
Copy-Item -Path (Join-Path $raizRepo 'dist\Nexo.html') -Destination (Join-Path $dirPortatil 'Nexo.html')

# 8. Montar LICENCAS/
$dirLicencas = Join-Path $DestinoEntrega 'LICENCAS'
New-Item -ItemType Directory -Force -Path $dirLicencas | Out-Null
Copy-Item -Path (Join-Path $phpExtraido 'license.txt') -Destination (Join-Path $dirLicencas 'PHP-LICENSE-3.01.txt')

$textoLicencas = @"
Nexo Informática — Origem, Integridade e Licenças dos Componentes

1. Código-fonte e ilustrações da Nexo Informática
   - Projeto acadêmico desenvolvido para o Projeto Prático IV (Técnico em Informática para Internet).
   - Repositório: https://github.com/DevCoff/nexo-informatica
   - Todas as 16 ilustrações SVG (public/img/*.svg), ícones da interface e o símbolo geométrico são autorais.

2. Inicializador compilado (NexoInformatica.exe)
   - Código-fonte em C#: Codigo-Fonte/windows/NexoInformatica.cs
   - Compilado para Windows x64 com o compilador nativo C# do .NET Framework 4.x (csc.exe),
     componente nativo presente no Windows 10 e Windows 11.
   - Script de compilação reproduzível: Codigo-Fonte/windows/compilar.ps1

3. Runtime PHP portátil (NexoInformatica/php/)
   - Versão: PHP $phpVersao Non-Thread-Safe (VS16 x64)
   - Origem oficial: $phpUrl
   - SHA-256 do pacote oficial: $phpSha256Esperado
   - Licença: PHP License v3.01 (arquivo PHP-LICENSE-3.01.txt nesta pasta).
   - Componentes incluídos (recorte mínimo sem compactação UPX):
     php.exe, php8.dll, ext/php_mbstring.dll, php.ini e license.txt.

4. Dependência de sistema Windows (Visual C++ Runtime)
   - O binário oficial do PHP 8.3 (VS16 x64) utiliza VCRUNTIME140.dll (Microsoft Visual C++ 2015-2022 Redistributable x64),
     já presente na grande maioria das instalações atualizadas do Windows 10/11.
   - A DLL da Microsoft não é redistribuída avulsa por razões de licenciamento; caso ausente em um
     sistema Windows recém-instalado, pode ser obtida gratuitamente na página oficial da Microsoft
     (Visual C++ Redistributable x64).
"@
[System.IO.File]::WriteAllText((Join-Path $dirLicencas 'ORIGEM-E-LICENCAS.txt'), $textoLicencas, [System.Text.UTF8Encoding]::new($false))

# 9. Criar LEIA-ME.txt
$leiaMe = @"
Nexo Informática — Guia de Execução Local (Entrega Acadêmica)

Aplicação publicada (versão online completa):
https://nexo-informatica-4lj7.onrender.com/

Repositório do projeto:
https://github.com/DevCoff/nexo-informatica

COMO EXECUTAR NO WINDOWS (x64)
1. Extraia todo o conteúdo do arquivo ZIP para uma pasta no computador (não execute de dentro do ZIP).
2. Abra a pasta NexoInformatica e dê um duplo clique em NexoInformatica.exe.
3. O inicializador sobe o servidor PHP portátil em 127.0.0.1 em uma porta livre e abre a loja no navegador.
4. Para encerrar, clique em "Encerrar aplicação" ou feche a janela da Nexo Informática. O processo PHP
   iniciado por ela é finalizado automaticamente, sem alterar PATH, registro ou firewall do Windows.

SOBRE A COMPILAÇÃO E A ARQUITETURA
- NexoInformatica.exe é um executável Windows x64 compilado em C# (.NET Framework 4.x), responsável
  pelo gerenciamento do servidor local e abertura no navegador (código-fonte em Codigo-Fonte/windows/).
- A aplicação web preserva integralmente a arquitetura original: os scripts PHP são executados pelo
  interpretador PHP $phpVersao portátil incluído em NexoInformatica/php/, e o frontend em HTML, CSS
  e JavaScript puro é interpretado diretamente pelo navegador.

DIFERENÇAS ENTRE A VERSÃO LOCAL E A VERSÃO ONLINE
- Versão local (NexoInformatica.exe): funciona sem internet e sem instalar PHP, utilizando o catálogo
  JSON de demonstração (50 produtos fictícios), busca, filtros, ordenação, detalhes, favoritos locais,
  carrinho, simulação local de pedidos, páginas institucionais e FAQ. Recursos dependentes de banco de
  dados (Minha conta, pedidos persistentes, envio de contato ao banco e Painel administrativo) exibem
  aviso claro de indisponibilidade no ambiente local.
- Versão online (Render + TiDB Cloud): inclui banco relacional persistente, cadastro/login com sessão
  e CSRF, favoritos sincronizados, endereços, checkout simulado com controle transacional de estoque e
  painel administrativo. Nenhuma cobrança financeira real é realizada em nenhum ambiente.
- Alternativa sem servidor: a pasta Versao-Portatil contém Nexo.html, arquivo único autocontido que
  abre diretamente no navegador (file://) para conferência rápida da interface.

PRÉ-REQUISITO DO SISTEMA
- Windows 10 ou 11 (64 bits). Caso o sistema não possua o pacote gratuito Microsoft Visual C++
  2015-2022 Redistributable (x64), o inicializador exibirá a orientação correspondente.
"@
[System.IO.File]::WriteAllText((Join-Path $DestinoEntrega 'LEIA-ME.txt'), $leiaMe, [System.Text.UTF8Encoding]::new($false))

# 10. Gerar SHA256SUMS.txt
$linhasHash = New-Object System.Collections.Generic.List[string]
$arquivosEntrega = Get-ChildItem -Path $DestinoEntrega -Recurse -File |
    Where-Object { $_.Name -ne 'SHA256SUMS.txt' } |
    Sort-Object FullName
foreach ($f in $arquivosEntrega) {
    $rel = $f.FullName.Substring($DestinoEntrega.Length).TrimStart('\').Replace('\', '/')
    $h = (Get-FileHash -Path $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $linhasHash.Add("$h  $rel")
}
[System.IO.File]::WriteAllText((Join-Path $DestinoEntrega 'SHA256SUMS.txt'), ($linhasHash -join "`n") + "`n", [System.Text.UTF8Encoding]::new($false))

# 11. Gerar ZIP técnico provisório contendo somente os artefatos técnicos da entrega
if (Test-Path $CaminhoZip) { Remove-Item -Force $CaminhoZip }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipObj = [System.IO.Compression.ZipFile]::Open($CaminhoZip, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($item in $itensTecnicos) {
        $caminhoItem = Join-Path $DestinoEntrega $item
        if (Test-Path $caminhoItem -PathType Container) {
            foreach ($f in (Get-ChildItem -Path $caminhoItem -Recurse -File)) {
                $rel = $f.FullName.Substring($DestinoEntrega.Length).TrimStart('\').Replace('\', '/')
                [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zipObj, $f.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
            }
        } elseif (Test-Path $caminhoItem -PathType Leaf) {
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zipObj, $caminhoItem, $item, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    }
} finally {
    $zipObj.Dispose()
}

# 12. Relatório de tamanhos
$medir = {
    param($p)
    if (Test-Path $p -PathType Container) {
        return ((Get-ChildItem -Path $p -Recurse -File | Measure-Object -Property Length -Sum).Sum)
    }
    return (Get-Item $p).Length
}

$zipInfo = Get-Item $CaminhoZip
$zipMB = [math]::Round($zipInfo.Length / 1MB, 2)
$resumo = [PSCustomObject]@{
    exe_bytes           = & $medir (Join-Path $dirApp 'NexoInformatica.exe')
    php_portatil_bytes  = & $medir $dirPhp
    app_web_bytes       = (& $medir (Join-Path $dirApp 'public')) + (& $medir (Join-Path $dirApp 'src')) + (& $medir (Join-Path $dirApp 'banco'))
    codigo_fonte_bytes  = & $medir $dirFonte
    versao_portatil_bytes = & $medir $dirPortatil
    licencas_e_docs_bytes = (& $medir $dirLicencas) + (& $medir (Join-Path $DestinoEntrega 'LEIA-ME.txt')) + (& $medir (Join-Path $DestinoEntrega 'SHA256SUMS.txt'))
    total_descompactado_bytes = & $medir $DestinoEntrega
    zip_caminho         = $zipInfo.FullName
    zip_bytes           = $zipInfo.Length
    zip_mb              = $zipMB
    zip_sha256          = (Get-FileHash -Path $zipInfo.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
}
$resumo | ConvertTo-Json -Depth 3

if ($zipMB -gt 40) {
    throw "ZIP técnico ultrapassou a meta de 40 MB ($zipMB MB)."
}
