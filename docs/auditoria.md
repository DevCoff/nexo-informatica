# Auditoria Técnica Pré-Entrega — Nexo Informática

Registro objetivo da auditoria defensiva de segurança, desempenho, resiliência, recuperação de falhas e experiência do usuário realizada ao final da Milestone 06C (`main` em `c85fab6`).

## 1. Escopo e ambiente utilizado

- **Código auditado:** branch `audit/pre-entrega` a partir de `main` (`c85fab6`), após integração da modularização do frontend (`public/js/comum/`, `conta/`, `pedidos/`, `admin/`, `catalogo/`) e do backend (`src/repositorios/admin/`, `src/sessao/`).
- **Ambiente local isolado (desempenho, falhas e UX):**
  - Sistema: Windows 11 (`win32 10.0.26300`), 12 CPUs lógicas, 15,9 GB RAM.
  - Servidor web: Apache `2.4.58` (MPM WinNT, `ThreadsPerChild=64`) + `mod_php` PHP `8.2.12` escutando apenas em `127.0.0.1:18080`.
  - Banco de dados: MariaDB `10.4.32` inicializado em diretório temporário efêmero (`mysql_install_db`) em `127.0.0.1:33099`, com dados exclusivamente fictícios (`@exemplo.invalid`) e removido ao término da bateria.
  - **Observação sobre Docker:** o Docker não está instalado na estação local (restrição de não instalar Docker/WSL localmente). A compatibilidade com **Docker + PHP 8.3.38 Apache + MySQL 8.4 LTS** é validada integralmente no GitHub Actions (`.github/workflows/ci.yml`), incluindo testes de banco, concorrência, backup/restauração SHA-256 e persistência após reinício dos contêineres.
- **Restrições respeitadas:** nenhum teste de carga ou teste destrutivo foi executado contra o Render, TiDB Cloud ou banco de produção (`nexo`). Produção foi validada exclusivamente em leitura.

## 2. Achados da auditoria defensiva (por gravidade)

### Crítica / Alta
- **Nenhum achado encontrado.**
  - Autenticação, autorização administrativa, isolamento de contas A/B, `sessao_versao`, cookies (`HttpOnly`, `SameSite=Lax`, `Secure` em produção), CSRF, validação `FOR UPDATE` de estoque, idempotência de pedidos e deduplicação de respostas atrasadas validados.
  - Nenhum arquivo `.env`, credencial, backup `.sql`, chave privada ou `dist/` versionado no Git.
  - Nenhum endpoint vaza `getMessage()`, stack traces, `var_dump`/`print_r` ou `senha_hash`.

### Média (corrigidos nesta auditoria)
1. **`public/catalogo.php` sem `Cache-Control: no-store` e sem restrição de método HTTP:**
   - *Risco:* navegadores ou proxies intermediários poderiam aplicar cache heurístico sobre preços e estoque dinâmicos logo após uma compra ou alteração administrativa; requisições `POST`/`DELETE` eram aceitas como `GET`.
   - *Correção:* adicionado `Cache-Control: no-store, no-cache, must-revalidate` e restrição explícita a `GET`/`HEAD` (HTTP `405` + `Allow: GET, HEAD` para demais métodos), com teste de regressão em `testes/seguranca.mjs`.
2. **Reautenticação administrativa em `public/admin.php` sem limitação de tentativas:**
   - *Risco:* em caso de sequestro de sessão administrativa ativa, um atacante poderia tentar adivinhar `senha_atual` (`acao=reautenticar`) ou `senha_confirmacao` (ações sensíveis) sem atraso progressivo.
   - *Correção:* aplicado backoff progressivo por conta (`admin_reauth:<usuario_id>`) reutilizando `login_espera_restante_conta`, `login_registrar_falha_conta` e `login_limpar_falhas_conta` (HTTP `429` + `Retry-After` após a 3ª falha, sem bloquear permanentemente), com teste de regressão em `testes/sessao.php`.

### Baixa (corrigido nesta auditoria)
3. **`public/contato.php` sem `Cache-Control: no-store`:**
   - *Risco:* resposta JSON contendo protocolo de atendimento poderia ser mantida em cache intermediário.
   - *Correção:* adicionado `Cache-Control: no-store, no-cache, must-revalidate`, validado em `testes/seguranca.mjs`.

### Informativas (recomendações futuras, sem alteração estrutural)
- **Rate limiting em arquivos temporários (`sys_get_temp_dir()`):** adequado para instância única gratuita, mas não compartilhado entre múltiplas réplicas e reiniciado a cada redeploy/spin-down do Render Free.
- **Lock de arquivo de sessão PHP:** requisições paralelas autenticadas da *mesma* sessão aguardam liberação do arquivo de sessão até o fim do script; em cenários de alto paralelismo por usuário, chamar `session_write_close()` em endpoints somente leitura após ler a sessão reduz a latência de cauda.
- **Cadastro público (`conta.php?acao=cadastro`):** atualmente sem limite específico por IP (além da unicidade de e-mail e validação de senha); recomenda-se adicionar limitação dedicada em ambiente aberto a tráfego real.
- **2FA TOTP para administradores:** proposta técnica já documentada em `docs/seguranca.md` para etapa futura.

## 3. Desempenho e resiliência (ambiente local isolado)

Carga controlada simulando navegação legítima em `/`, `/catalogo.php`, `/conta.php`, `/enderecos.php` e `/pedidos.php` (consultas autenticadas com cookie de sessão fictício). **Não extrapolar valores locais para o plano gratuito do Render ou TiDB Cloud.**

| Usuários virtuais | Requisições | Tempo médio (ms) | Latência p95 (ms) | Latência máx (ms) | Taxa de erro | Memória `httpd` / `mysqld` |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 4 | 10,8 | 16,5 | 16,5 | 0,00% | 26,9 MB / 72,3 MB |
| 10 | 40 | 54,8 | 130,5 | 140,8 | 0,00% | 39,8 MB / 72,7 MB |
| 25 | 75 | 111,0 | 344,0 | 356,2 | 0,00% | 62,2 MB / 72,8 MB |
| 50 | 150 | 241,2 | 641,7 | 3.028,6 | 0,00% | 104,4 MB / 73,7 MB |

- **Observações:** taxa de erro `0%` em todos os patamares, consumo estável de memória e CPU (`httpd` até `1,62s` CPU acumulado; `mysqld` até `0,48s` CPU acumulado), sem degradação ou queda de processos. O pico de latência máxima em 50 VUs (`3.028,6 ms`) decorre da serialização nativa do lock de arquivo de sessão PHP quando múltiplos VUs compartilham o mesmo cookie de sessão.

## 4. Recuperação de falhas (ambiente local isolado)

| Cenário testado | Resultado observado |
| --- | --- |
| Parada abrupta do banco (`mysqld` encerrado) em `GET /catalogo.php` | HTTP `503` com JSON controlado (`{"erro":"Catálogo indisponível"}`), sem exposição de `SQLSTATE`, host, porta ou stack trace. |
| Abertura de `/` com banco fora do ar | Exibe mensagem clara *"Serviço temporariamente indisponível"* com botão *Tentar novamente*; **não** substitui silenciosamente por `produtos.json`. |
| Confirmação de checkout com banco fora do ar | HTTP `503`, mensagem *"Serviço de pedidos temporariamente indisponível."*, permanência em `#revisao` (sem confirmação falsa) e carrinho preservado (`1` item). |
| Reinício do banco e nova tentativa de checkout | `GET /catalogo.php` recupera imediatamente (`200`, 50 produtos); reenvio conclui normalmente com `1` pedido registrado e sacola zerada (`0`), sem duplicação. |
| Perda de rede no navegador (`offline`) durante checkout | Bloqueio local imediato com aviso *"Sem conexão com a internet. O pedido não foi enviado; seu carrinho e sua seleção foram preservados."* e carrinho preservado. |
| Retorno de rede (`online`) e novo envio | Pedido concluído normalmente após reconexão (total de `2` pedidos distintos, sem reenvio automático indevido). |

## 5. Revisão de experiência do usuário (6 resoluções)

Validado via Playwright nas seis resoluções de referência (`320×568`, `390×844`, `412×915`, `768×1024`, `1366×768` e `1920×1080`) percorrendo Início, Catálogo, modal de produto, menu lateral, FAQ, Contato, Minha conta e Painel administrativo autenticado:

- **Rolagem horizontal (overflow):** `0` ocorrências nas 6 resoluções.
- **Imagens quebradas:** `0` nas 6 resoluções.
- **Teclado e diálogos:** `Escape` fecha tanto o modal de produto quanto o menu hambúrguer em todas as resoluções, restaurando foco.
- **Alvos de toque e console:** nenhum botão principal/navegação abaixo de `40×40 px`; `0` erros JavaScript ou violações de CSP em todas as resoluções.

## 6. Limitações da infraestrutura gratuita e recomendações defensivas

1. **Render Web Service Free:** instância entra em suspensão (*spin-down*) após inatividade, causando *cold start* de dezenas de segundos na primeira requisição; disco local é efêmero (reinicia arquivos de sessão e contadores de rate limiting a cada reinício/deploy).
2. **TiDB Cloud Starter (gratuito):** sujeito a cotas mensais de Request Units e limites de conexões simultâneas; conexões TLS obrigatórias aumentam levemente a latência por consulta em relação ao ambiente local.
3. **Recomendações defensivas de baixo custo (sem serviços pagos):**
   - Manter backups lógicos periódicos via `php banco/backup.php` com verificação SHA-256 fora do repositório (`docs/backup.md`).
   - Configurar `TRUSTED_PROXIES` / `TRUSTED_PROXY_HOPS` explicitamente caso mude a camada de proxy à frente do Apache (`docs/seguranca.md`).
   - Caso o projeto escale para múltiplas instâncias no futuro, migrar sessões e rate limiting de arquivos locais para tabela dedicada ou store compartilhado e aplicar `session_write_close()` em endpoints GET somente leitura.

## 7. Pendências para entrega

- **Impeditivas:** nenhuma pendência técnica impeditiva identificada nesta auditoria.
- **Planejadas para etapas seguintes:** compilação distribuível para Windows (Milestone 07), documentação final acadêmica (Milestone 08), criação da tag `v1.0.0` após fechamento das entregas e diagnóstico assistido futuro (Milestone 09).
