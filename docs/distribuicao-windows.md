# Distribuição Windows Portátil — Nexo Informática

Documentação técnica do inicializador compilado (`NexoInformatica.exe`) e do empacotamento portátil para Windows x64 (Etapa 07 / Issue #11).

## 1. Arquitetura da solução

- **Inicializador compilado (`windows/NexoInformatica.cs` → `NexoInformatica.exe`):** aplicativo WinForms x64 em C# compilado com o compilador nativo do .NET Framework 4.x (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`), presente nativamente no Windows 10 e Windows 11. Não utiliza Electron, Chromium embarcado ou compactadores como UPX.
- **Execução da loja:** preserva integralmente a arquitetura original em PHP, HTML, CSS e JavaScript puro. O executável inicia um servidor PHP portátil restrito a `127.0.0.1` usando `public/` como raiz HTTP, aguarda resposta HTTP local e abre o navegador padrão do usuário.
- **Isolamento e encerramento limpo:**
  - Remove variáveis de ambiente de banco (`DB_*`, `RENDER`) no processo filho para impedir qualquer conexão acidental a banco de produção ou externo.
  - Associa o processo `php.exe` a um *Windows Job Object* (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), garantindo que fechar a janela ou encerrar o inicializador finalize somente o processo PHP criado por ele, sem deixar processos órfãos.
  - Não exige privilégios administrativos e não altera `PATH`, registro ou regras de firewall.

## 2. Runtime PHP portátil e licenças

- **Distribuição oficial:** PHP `8.3.38` Non-Thread-Safe (VS16 x64) — `https://windows.php.net/downloads/releases/php-8.3.38-nts-Win32-vs16-x64.zip`.
- **SHA-256 verificado:** `609140c75d5a7af995ab350be3f5a0013940b9c36bfb5d7396ce11c94a50ca03`.
- **Recorte mínimo validado via `deplister.exe`:** `php.exe`, `php8.dll`, `ext/php_mbstring.dll`, `php.ini` (`windows/php.ini`) e `license.txt` (PHP License v3.01). Extensões não utilizadas no modo demonstrativo local (como `intl`/`icudt72.dll` de ~30 MB) são omitidas para manter o pacote técnico bem abaixo da meta de 40 MB.
- **Pré-requisito de sistema:** `VCRUNTIME140.dll` (Microsoft Visual C++ 2015–2022 Redistributable x64), já presente na maioria das instalações atualizadas do Windows 10/11 e não redistribuída avulsa por critério de licenciamento. Caso ausente, o inicializador exibe orientação clara ao usuário.

## 3. Como compilar e empacotar (Windows x64)

```powershell
# Compilar apenas o executável NexoInformatica.exe
powershell -ExecutionPolicy Bypass -File windows\compilar.ps1

# Gerar pasta de entrega e ZIP técnico provisório (<= 40 MB)
powershell -ExecutionPolicy Bypass -File windows\empacotar.ps1
```

Binários compilados (`.exe`, `.dll`, `.zip` e `windows/build/`) ficam fora do histórico Git via `.gitignore`; apenas os fontes, scripts e esta documentação são versionados.

## 4. Comportamento local e limitações

- Opera em modo demonstrativo offline com `public/produtos.json` (50 produtos e 16 ilustrações SVG próprias), busca, filtros, ordenação, detalhes, favoritos locais, carrinho, simulação local de pedidos, páginas institucionais e FAQ.
- Recursos que exigem banco de dados (Minha conta, pedidos persistentes, gravação de contatos e Painel administrativo) exibem aviso explícito de indisponibilidade no ambiente local, sem simular autenticação ou persistência inexistente.
- A pasta `Versao-Portatil/Nexo.html` permanece disponível como alternativa autocontida sem servidor PHP.
- **Limitações conhecidas:** executável sem assinatura digital comercial (pode exibir aviso do Windows SmartScreen em máquinas novas — o usuário pode clicar em *Mais informações → Executar assim mesmo* ou compilar localmente via `windows/compilar.ps1`); requer Windows 10/11 x64 e Visual C++ Redistributable x64.
