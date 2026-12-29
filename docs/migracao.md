# Guia de portabilidade e migração — Nexo Informática

Este guia explica como executar a aplicação localmente com Docker Compose, publicar em outro provedor e migrar o banco do TiDB Cloud para um MySQL convencional sem alterar o código da aplicação.

## Requisitos mínimos

- **Aplicação:** PHP 8.3 (ou 8.2+) com extensão `pdo_mysql`, Apache (ou servidor compatível com `public/` como raiz web) ou Docker com `Dockerfile` da raiz.
- **Banco de dados:** MySQL 8.4 LTS (recomendado), MySQL 8.0+, MariaDB 10.4+ ou TiDB compatível com MySQL (`InnoDB`, `utf8mb4`).
- **Node.js 20+ (opcional):** somente para gerar a cópia portátil offline (`node montar.mjs`) e rodar testes de lógica/Playwright.

## Variáveis de ambiente

Consulte `.env.example` na raiz. Nenhuma credencial é incluída na imagem Docker.

| Variável | Obrigatória | Padrão | Finalidade |
| --- | --- | --- | --- |
| `APP_ENV` | Recomendada | `development` | Define `production` (ativa cookies `Secure`), `test` ou `development`. |
| `PORT` | Em PaaS | `80` | Porta HTTP onde o Apache escuta (`0.0.0.0:$PORT`). |
| `APP_PORT` | Compose | `8080` | Porta local mapeada em `127.0.0.1` no `compose.yaml`. |
| `DB_HOST` | Para banco | vazio | Host do MySQL/TiDB. Sem ele, a loja opera no catálogo JSON. |
| `DB_PORT` | Não | `3306` | Porta TCP do banco (`4000` no TiDB Cloud). |
| `DB_NAME` | Não | `nexo` | Nome do banco de dados. |
| `DB_USER` | Para banco | vazio | Usuário da aplicação (`nexo_app`, privilégios mínimos). |
| `DB_PASSWORD` | Para banco | vazio | Senha do usuário da aplicação. |
| `DB_SSL` | Nuvem | `false` | Ativa conexão TLS/SSL via PDO (`true` em bancos externos). |
| `DB_SSL_CA` | Se `DB_SSL=true` | autodetectado | Caminho do bundle de CAs (ex.: `/etc/ssl/certs/ca-certificates.crt`). |
| `DB_SSL_VERIFY` | Não | `true` | Valida o certificado do servidor TLS (manter `true` em produção). |
| `DB_ROOT_PASSWORD` | Compose | — | Senha administrativa usada apenas na inicialização local do MySQL. |

## Execução local com Docker Compose

O `compose.yaml` reutiliza o `Dockerfile` existente e sobe a aplicação PHP + Apache junto a um MySQL 8.4 LTS em rede interna, com volume persistente (`nexo_mysql_data`), healthcheck e sem expor a porta 3306 na rede externa.

```sh
cp .env.example .env
# Edite .env definindo DB_PASSWORD e DB_ROOT_PASSWORD fictícias para desenvolvimento

docker compose up --build -d
```

Na primeira inicialização de um volume vazio, o MySQL cria automaticamente as 8 tabelas (`banco/schema.sql`) e o usuário `nexo_app` com privilégios mínimos (`banco/docker/02-init-app-user.sh`). A importação do catálogo inicial não é destrutiva e é executada explicitamente:

```sh
# Importar 4 categorias e 50 produtos (idempotente)
docker compose exec -e DB_USER=root -e DB_PASSWORD="$DB_ROOT_PASSWORD" app php /var/www/banco/importar.php

# Opcional: provisionar administrador local via CLI
docker compose exec -e DB_USER=root -e DB_PASSWORD="$DB_ROOT_PASSWORD" app php /var/www/banco/admin.php criar --nome="Admin Local" --email="admin@exemplo.invalid"
```

Acesse `http://127.0.0.1:8080`. Para encerrar preservando os dados no volume:

```sh
docker compose down
```

Para descartar o volume local de desenvolvimento (somente quando quiser zerar o ambiente):

```sh
docker compose down -v
```

> O `compose.yaml` é opcional e não interfere no deploy atual no Render, que utiliza diretamente o `Dockerfile`.

## Configuração em outro provedor (PaaS ou VPS)

1. Publique o contêiner construído pelo `Dockerfile` na raiz (compatível com qualquer provedor que injete `PORT` ou roteie para a porta `80`).
2. Configure HTTPS/TLS na camada de entrada (reverse proxy, load balancer ou plataforma PaaS) enviando `X-Forwarded-Proto: https` e defina `APP_ENV=production` para ativar cookies de sessão `Secure`, `HttpOnly` e `SameSite=Lax`.
3. Provisione um banco MySQL/MariaDB/TiDB dedicado com `utf8mb4` e configure as variáveis `DB_*` usando exclusivamente o usuário de privilégios mínimos (`nexo_app`).
4. Mantenha `DB_SSL=true` e `DB_SSL_VERIFY=true` sempre que o banco estiver fora de uma rede privada local.

## Migração de TiDB Cloud para MySQL convencional

1. **Backup na origem:** com as credenciais administrativas do TiDB, exporte o banco completo conforme [docs/backup.md](backup.md) e valide o arquivo (`php banco/backup.php --verificar=...`).
2. **Preparação no destino:** crie o banco `nexo` (`CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`) e o usuário `nexo_app` com os privilégios mínimos listados em `banco/README.md` (em MySQL 8.4/MariaDB, os privilégios por coluna em `usuarios` são suportados nativamente).
3. **Importação no destino:** restaure o arquivo validado no novo banco (`banco/restaurar.php`) ou aplique `banco/schema.sql` + `banco/migrations/002_pedidos_pagamento_simulado.sql` seguido dos dados.
4. **Conferência antes da virada:** valide contagens de todas as 8 tabelas, conexão TLS do `nexo_app` e integridade das chaves estrangeiras.
5. **Troca de variáveis:** atualize `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`, `DB_SSL_CA` e `DB_SSL_VERIFY` no provedor da aplicação e reinicie o serviço.

## Verificações pós-migração

- `GET /catalogo.php` retorna HTTP `200` com os 50 produtos e 4 categorias.
- `GET /conta.php` retorna `banco_disponivel: true` com cookie de sessão `Secure` e `HttpOnly` em HTTPS.
- `GET /enderecos.php`, `GET /pedidos.php` e `GET /admin.php` retornam HTTP `401` para visitantes.
- Login de cliente e administrador, favoritos, checkout simulado e painel administrativo operam sem erros HTTP `5xx` ou erros no console.

## Procedimento de rollback

1. Mantenha o banco de origem (TiDB Cloud) intacto em modo somente leitura durante a janela de validação.
2. Caso ocorra falha após a migração, restaure as variáveis `DB_*` anteriores no provedor da aplicação e reinicie o serviço.
3. Se houver falha de deploy da aplicação, faça rollback para o último commit estável da branch `main` (ou imagem anterior) antes de reanalisar os logs.

## Limitações conhecidas

- Sessões PHP e o controle de limite de tentativas de login utilizam o sistema de arquivos local do contêiner; em cenários futuros com múltiplas réplicas simultâneas, será necessário centralizar sessões/rate-limit (ex.: banco ou Redis).
- A versão portátil (`dist/Nexo.html`) é estritamente demonstrativa e offline, não substituindo o ambiente PHP + banco para autenticação, pedidos persistentes ou painel administrativo.
