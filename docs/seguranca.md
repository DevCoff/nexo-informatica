# Segurança e privacidade — Nexo Informática

Este documento reúne as medidas técnicas de segurança e privacidade aplicadas na loja virtual Nexo Informática, as configurações recomendadas por ambiente, os procedimentos de resposta a incidentes e a proposta técnica futura para autenticação em dois fatores (2FA) administrativa.

> A aplicação é um projeto acadêmico com catálogo fictício e pagamentos exclusivamente simulados. As medidas abaixo seguem boas práticas defensivas proporcionais à arquitetura PHP/PDO/MySQL, sem afirmar segurança absoluta ou ausência de vulnerabilidades.

## 1. Sessões e autenticação

- **Cookies de sessão (`nexo_sessao`):** configurados em `src/sessao.php` com `HttpOnly`, `SameSite=Lax`, `use_strict_mode=1`, `use_only_cookies=1` e `Secure` obrigatório quando `APP_ENV=production` ou sob HTTPS.
- **Regeneração de identificador:** `session_regenerate_id(true)` executado no cadastro, no login e na troca de senha, renovando também o token CSRF (`X-CSRF-Token`).
- **Expiração por inatividade no servidor:**
  - Administrador: padrão de **15 minutos** (`SESSION_IDLE_ADMIN=900`).
  - Cliente: padrão de **60 minutos** (`SESSION_IDLE_CLIENTE=3600`).
  - Os valores são configuráveis por variáveis de ambiente (entre `5` e `86400` segundos) e verificados em todas as rotas privadas pelo servidor.
- **Invalidação de sessões após troca de senha:** a coluna `usuarios.sessao_versao` (migration `003_seguranca_sessao_privacidade.sql`) é incrementada atomicamente quando a senha é alterada. A sessão atual recebe a nova versão; demais sessões abertas em outros dispositivos passam a ser rejeitadas com HTTP `401` na próxima requisição.
- **Encerramento seguro de sessão (logout):**
  - O frontend exige confirmação HTTP `200` do servidor para declarar o logout concluído.
  - Em caso de falha de rede ou indisponibilidade, a área privada é bloqueada imediatamente no navegador, dados em memória são limpos e uma flag mínima booleana (`nexo-logout-pendente=1`, sem tokens ou dados pessoais) é gravada no `localStorage`.
  - Mesmo após recarregar a página, abrir novas abas ou fechar e reabrir o navegador, a área privada permanece bloqueada enquanto o logout estiver pendente, e o navegador tenta concluir o encerramento automaticamente ao reconectar (além do botão manual **Tentar encerrar sessão novamente**).
  - O logout é sincronizado entre abas abertas via `BroadcastChannel` e evento `storage` (gravando apenas tipo e timestamp, sem dados pessoais).
  - Respostas privadas enviam `Cache-Control: no-store, no-cache, must-revalidate` e a interface revalida o estado em `pageshow`, evitando que o botão Voltar exiba telas privadas após o encerramento.
- **Identificação de IP e proxies confiáveis (`TRUSTED_PROXIES` / `TRUSTED_PROXY_HOPS`):**
  - `ip_requisicao()` (em `src/sessao.php`, compartilhado por `conta.php` e `contato.php`) **não confia** em cabeçalhos encaminhados (`X-Forwarded-For` ou `X-Forwarded-Proto`) quando `REMOTE_ADDR` não pertence a um proxy confiável configurado.
  - Em conformidade com a documentação oficial do Render (`render.com/articles/how-render-handles-ddos-attacks`), utiliza exclusivamente `X-Forwarded-For` quando atrás de proxy confiável — **não** presume garantia documental para `True-Client-IP` ou `CF-Connecting-IP`.
  - Em ambiente local ou Docker direto (`TRUSTED_PROXIES=none` ou variável ausente fora do Render), utiliza exclusivamente `REMOTE_ADDR`.
  - Atrás de proxy confiável (`TRUSTED_PROXIES=private`, lista de IPs/CIDRs ou ambiente Render), descarta saltos privados/confiáveis do final do `X-Forwarded-For` e seleciona da direita para a esquerda (ou pela profundidade explícita em `TRUSTED_PROXY_HOPS`, ex.: `2` em cadeias Cloudflare + load balancer), evitando que cabeçalhos falsificados pelo cliente no início da lista burlem o limite por IP.
  - **Limitação documentada:** como a topologia de borda do Render combina Cloudflare e load balancer interno sem publicar uma lista fixa de IPs de borda para validação individual, se `TRUSTED_PROXY_HOPS` não for calibrado para a cadeia observada no ambiente, múltiplos clientes atrás do mesmo PoP podem compartilhar o bucket por IP; por isso, a proteção independente por conta (atraso progressivo por e-mail) atua como defesa complementar sem depender exclusivamente do IP.
- **Hashing e proteção contra força bruta:**
  - Senhas usam `password_hash(..., PASSWORD_DEFAULT)` e `password_verify()`, com atualização automática via `password_needs_rehash()` no login e respostas genéricas (`401` / `429`) que não revelam se um e-mail existe.
  - **Limite por IP:** janela deslizante de até `15` falhas em `15` minutos (`Retry-After`).
  - **Proteção independente por conta:** atraso progressivo curto por e-mail normalizado (`0s` nas 3 primeiras falhas, depois `2s`, `4s`, `8s`, `15s`, `30s`, teto de `60s`), com decaimento automático após `15` minutos sem falhas e limpeza imediata ao autenticar com sucesso — sem bloqueio permanente de contas legítimas.
- **Reautenticação administrativa:** operações administrativas sensíveis (desativar produto e cancelar pedido) exigem confirmação recente de senha (`ADMIN_REAUTH_TTL`, padrão `300` segundos) via `POST admin.php` (`acao: reautenticar`), sempre validada no servidor.

## 2. Cabeçalhos HTTP de segurança

Configurados no `Dockerfile` (Apache `mod_headers`) e nos endpoints PHP:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
- `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` (com `'unsafe-inline'` restrito exclusivamente ao arquivo estático `offline.html`).
- `Cache-Control: no-store, no-cache, must-revalidate` em `index.php` e todos os endpoints autenticados/privados (`conta.php`, `favoritos.php`, `enderecos.php`, `pedidos.php`, `admin.php`).

## 3. Proteção de dados e armazenamento

- **Banco de dados:** consultas 100% parametrizadas com PDO (`ATTR_EMULATE_PREPARES => false`), privilégios mínimos por tabela/coluna (ver `banco/README.md`) e conexão TLS validada em produção (`DB_SSL=true`, `DB_SSL_VERIFY=true`, `DB_SSL_CA`).
- **Isolamento de contas:** endereços, favoritos e pedidos são sempre filtrados pelo `usuario_id` da sessão autenticada no servidor. Campos internos (`senha_hash`, `ip_hash`, `hash_envio`) nunca são retornados ao navegador.
- **Armazenamento no navegador:**
  - `localStorage` guarda apenas o carrinho local (`sacola`), favoritos de visitante (removidos ao entrar/sair), resumos locais da versão portátil offline e um marcador técnico `{ tipo, ts }` para sincronizar logout entre abas. Senhas, tokens de sessão, endereços e dados administrativos nunca são salvos em `localStorage`, `sessionStorage` ou `IndexedDB`.
  - O Service Worker (`public/sw.js`) faz cache exclusivamente de arquivos estáticos públicos (CSS, JS, SVGs, ícones e `offline.html`). Endpoints PHP e respostas dinâmicas nunca entram no `Cache Storage`.
- **Exclusão de conta pelo cliente e política de retenção:**
  - Clientes podem excluir a própria conta em `#conta` digitando `EXCLUIR` e confirmando a senha atual (`POST conta.php`, `acao: excluir_conta`).
  - **Removidos imediatamente:** registro do usuário (`usuarios`), todos os endereços (`enderecos`) e todos os favoritos (`favoritos`).
  - **Preservados de forma anonimizada:** histórico de pedidos simulados (`pedidos` e `itens_pedido`), com `usuario_id = NULL`, `endereco_id = NULL` e `endereco_resumo` substituído por `'Endereço removido após exclusão da conta'`.
  - **Mensagens de contato (`contatos`):** **não** são excluídas automaticamente por coincidência de e-mail, pois o formulário público não exige autenticação e a exclusão automática por e-mail permitiria que terceiros apagassem registros de atendimento alheios. Solicitações de revisão ou remoção exigem referência ao protocolo via `#contato`.
  - **Backups:** dumps históricos anteriores permanecem protegidos conforme a política de retenção/rotação local descrita em `docs/backup.md` até expiração ou substituição.
  - **Proteção administrativa:** contas com `papel = 'admin'` são bloqueadas na interface e no servidor (`HTTP 403`) contra exclusão pública. Privilégios mínimos exigidos para o recurso no `nexo_app`: `DELETE` exclusivamente em `enderecos` e `usuarios` (além de `favoritos`), mantendo `pedidos`, `itens_pedido`, `contatos`, `produtos` e `categorias` sem `DELETE`.

## 4. Proteção de backups e configurações

- **Integridade vs. confidencialidade:** o arquivo `.sha256` gerado por `banco/backup.php` garante **integridade** (detecta corrupção ou adulteração), mas **não garante confidencialidade**, pois o arquivo `.sql` permanece em texto legível.
- **Armazenamento protegido:** mantenha backups fora do repositório Git, fora de `public/` e fora da imagem Docker, com permissões restritas ao proprietário (`chmod 600` no Linux/macOS ou restrição de ACL NTFS no Windows).
- **Criptografia recomendada:** para confidencialidade em repouso ou transporte, utilize ferramentas consolidadas sem implementar criptografia própria — por exemplo `age` (recomendada pela simplicidade) ou `gpg` (`gpg --symmetric --cipher-algo AES256`). Veja exemplos em `docs/backup.md`.
- **Credenciais e arquivos `.env`:** nunca versione `.env`, chaves, dumps ou logs contendo segredos. Mantenha credenciais administrativas separadas do usuário `nexo_app`.

## 5. Resposta a exposição acidental de credenciais ou dados

Se qualquer credencial, arquivo `.env` ou dado pessoal for exposto em commit, log ou backup:

1. **Revogue e rotacione imediatamente** as credenciais afetadas no provedor (TiDB Cloud, Render ou conta administrativa) antes de qualquer limpeza de arquivos.
2. **Identifique o alcance:** verifique quais ambientes ou backups continham o segredo ou dado pessoal.
3. **Remova da árvore de trabalho** e garanta que o padrão conste em `.gitignore` e `.dockerignore`.
4. **Limpeza de histórico Git:** somente após autorização explícita e ciente do impacto em clones existentes, avalie reescrita de histórico (`git filter-repo`) e contate o suporte da plataforma para invalidar caches públicos.
5. **Audite logs e sessões:** force rotação de senhas ou incremente `sessao_versao` para invalidar sessões possivelmente comprometidas.

## 6. Proposta técnica futura — 2FA (TOTP) para administradores

*(Documentação de planejamento — não ativada nesta etapa e não aplicada à conta do proprietário.)*

- **Padrão:** TOTP (RFC 6238), 6 dígitos, janela de 30 segundos, HMAC-SHA1, compatível gratuitamente com aplicativos autenticadores comuns (Aegis, Google Authenticator, 2FAS, Microsoft Authenticator).
- **Dependências:** utilizar biblioteca consolidada e auditável ou primitiva nativa `hash_hmac('sha1', ...)` restrita estritamente ao algoritmo padrão RFC 6238 + RFC 4226 (sem inventar esquemas criptográficos próprios), com geração de segredo via `random_bytes(20)` em Base32 e comparação em tempo constante (`hash_equals`).
- **Armazenamento seguro:**
  - Nova tabela `usuarios_2fa` (`usuario_id`, `segredo_cifrado`, `iv`, `tag`, `ativo`, `ultimo_passo_usado`, `ativado_em`) e tabela `usuarios_2fa_recuperacao` (`id`, `usuario_id`, `codigo_hash`, `usado_em`).
  - O segredo TOTP deve ser cifrado em repouso com `openssl_encrypt(..., 'aes-256-gcm', ...)` usando chave dedicada fora do banco (`APP_2FA_KEY` em variável de ambiente), nunca em texto puro.
  - Registrar `ultimo_passo_usado` para impedir reuso do mesmo código dentro da janela de 30 segundos (proteção contra replay).
- **Fluxo de ativação e recuperação:**
  1. Administrador reautentica a senha, gera segredo temporário (exibido como URI `otpauth://` e chave manual) e confirma um código válido antes de ativar `ativo = 1`.
  2. Na ativação, gerar 8 códigos de recuperação de uso único, exibidos uma única vez ao proprietário e armazenados exclusivamente como hash (`password_hash`).
  3. No login administrativo, após senha válida, exigir etapa intermediária de código TOTP ou código de recuperação antes de conceder sessão administrativa plena.
  4. Como contingência acadêmica/operacional, disponibilizar subcomando CLI administrativo (`php banco/admin.php desativar-2fa --email=...`) executável apenas por quem tem acesso administrativo ao banco.

## 7. Limitações conhecidas

- **Armazenamento temporário do rate limit (`/tmp`):** os contadores de limite por IP e atraso progressivo por conta ficam em arquivos JSON no diretório temporário local da instância. Em cenários com múltiplas réplicas horizontais ou após reinício/redeploy do contêiner no plano gratuito do Render, os contadores são zerados; em uma escala futura com múltiplas instâncias, o mecanismo deve migrar para armazenamento compartilhado (ex.: Redis ou tabela dedicada).
- **Sessões em disco PHP:** sujeitas ao ciclo de vida do contêiner (um redeploy encerra sessões ativas, exigindo novo login).
- **TiDB Cloud Starter:** não aplica privilégios por coluna (`mysql.columns_priv`); o controle de colunas em `usuarios` é aplicado no SGBD em MySQL 8.4 e reforçado na camada de repositório PDO em ambos os bancos.
- **Versão portátil (`dist/Nexo.html`):** executada via `file://`, não utiliza sessões PHP, cabeçalhos HTTP Apache nem banco de dados; destina-se exclusivamente à navegação e simulação local demonstrativa.
