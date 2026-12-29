# Banco de dados — Nexo Informática

Estrutura relacional em MySQL/MariaDB (`InnoDB`, `utf8mb4`) para catálogo, atendimento e base preparada para autenticação e pedidos nas próximas etapas.

## Arquivos

- `schema.sql`: definição completa das 8 tabelas (`categorias`, `produtos`, `usuarios`, `enderecos`, `pedidos`, `itens_pedido`, `favoritos`, `contatos`).
- `migrations/001_estrutura_inicial.sql`: migração inicial versionada.
- `migrations/002_pedidos_pagamento_simulado.sql`: adiciona campos de pagamento simulado, chave de idempotência, controle de baixa/restituição de estoque e preservação histórica de endereço e nome do produto em `pedidos` e `itens_pedido`.
- `migrations/003_seguranca_sessao_privacidade.sql`: adiciona `usuarios.sessao_versao` para invalidação de sessões anteriores após alteração de senha.
- `conexao.php`: conexão PDO com `prepared statements` nativos e suporte opcional a TLS.
- `importar.php`: aplica o schema e migrações idempotentes e importa as 4 categorias e os 50 produtos de `public/produtos.json`, preservando alterações já existentes.
- `backup.php` e `restaurar.php`: exportação lógica portável (`completo` e `estrutura`) com verificação SHA-256 e restauração protegida contra sobrescrita acidental em produção (veja `docs/backup.md`).
- `docker/02-init-app-user.sh`: inicialização do usuário `nexo_app` com privilégios mínimos no MySQL 8.4 do `compose.yaml`.

## Variáveis de ambiente

Use `.env.example` na raiz como referência (nunca versione credenciais reais):

```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=nexo
DB_USER=nexo_app
DB_PASSWORD=
DB_SSL=false
DB_SSL_CA=/etc/ssl/certs/ca-certificates.crt
DB_SSL_VERIFY=true
```

Para provedores em nuvem que exigem TLS (como TiDB Cloud Starter), defina `DB_SSL=true`, `DB_SSL_VERIFY=true` e `DB_SSL_CA=/etc/ssl/certs/ca-certificates.crt` (bundle CA já presente na imagem Docker `php:8.3-apache`).

## Princípio do menor privilégio

Recomenda-se separar as credenciais usadas para migração das credenciais usadas em execução pela aplicação:

- **Conta de migração (`banco/importar.php`):** `CREATE`, `ALTER`, `INDEX`, `SELECT`, `INSERT` no banco `nexo`.
- **Conta da aplicação em execução (`nexo_app`):**
  - `SELECT` em `nexo.categorias`
  - `SELECT, INSERT, UPDATE` em `nexo.produtos` (gestão administrativa e baixa/restituição de estoque, sem `DELETE`)
  - `SELECT, INSERT, UPDATE` em `nexo.contatos` (recebimento público e atualização de situação no atendimento, sem `DELETE`)
  - `SELECT, INSERT, DELETE` em `nexo.favoritos`
  - `SELECT, INSERT, UPDATE, DELETE` em `nexo.enderecos` (cadastro, edição e remoção vinculada à exclusão da conta pelo proprietário)
  - `SELECT, INSERT, UPDATE` em `nexo.pedidos` (registro de pedidos simulados, anonimização de endereço na exclusão de conta e atualização controlada de status/restituição, sem `DELETE`)
  - `SELECT, INSERT` em `nexo.itens_pedido` (preservação imutável dos itens e preços históricos, sem `UPDATE`/`DELETE`)
  - Em **MySQL 8 / MariaDB**: `SELECT, INSERT (nome, email, senha_hash), UPDATE (nome, email, senha_hash, sessao_versao, atualizado_em), DELETE` em `nexo.usuarios` (bloqueando alteração de `papel` e `ativo` no próprio SGBD).
  - Em **TiDB Cloud Starter (`v8.5.3`)**: o TiDB não aplica privilégios por coluna (`mysql.columns_priv`), exigindo `SELECT, INSERT, UPDATE, DELETE` no nível da tabela `nexo.usuarios` (sem `DROP`/`ALTER`); a proteção de `papel`, `ativo` e o bloqueio de exclusão de administradores são mantidos na camada de repositório/serviço (`UsuarioRepositorio.php` e `AutenticacaoServico.php`).

## Provisionamento de administrador (CLI)

Não há conta administrativa nem senha padrão no código. Para criar ou promover um administrador usando as credenciais administrativas locais:

```sh
php banco/admin.php criar --nome="Nome" --email="admin@exemplo.invalid"
php banco/admin.php promover --email="admin@exemplo.invalid"
```

## Importação e teste local

```sh
php banco/importar.php
APP_ENV=test DB_NAME=nexo_test php testes/banco.php
APP_ENV=test DB_NAME=nexo_test php testes/concorrencia.php
```

`testes/banco.php` bloqueia a execução fora de `APP_ENV=test` e `DB_NAME=nexo_test`, limpa os dados sintéticos automaticamente e pode ser reexecutado sem conflitos.

A reexecução de `php banco/importar.php` usa `INSERT IGNORE`: não cria duplicidades nem sobrescreve preços ou estoques editados manualmente.

## Backup e restauração

### Exportar backup (local)

```sh
mysqldump -h 127.0.0.1 -P 3306 -u USUARIO -p --single-transaction --routines=false nexo > backup-nexo.sql
```

### Exportar backup com TLS (nuvem, ex.: TiDB Cloud)

```sh
mysqldump -h HOST -P 4000 -u USUARIO -p --ssl --no-autocommit --single-transaction nexo > backup-nexo.sql
```

### Restaurar backup

```sh
mysql -h HOST -P PORTA -u USUARIO -p nexo < backup-nexo.sql
```

Guarde arquivos `.sql` de backup fora do repositório Git e fora da pasta `public/`.
