# Backup e restauração — Nexo Informática

Este documento descreve como exportar, verificar e restaurar o banco de dados da loja de forma portável entre TiDB Cloud e MySQL/MariaDB convencionais, sem expor senhas em linhas de comando, logs ou no repositório Git.

## Princípios de segurança

- Guarde os arquivos `.sql` e `.sha256` **fora do repositório** e **fora da pasta `public/`** (o script bloqueia gravação dentro de `public/`).
- `.gitignore` e `.dockerignore` ignoram `backups/`, `*.sql.bak`, `*.dump.sql` e `*.sha256`.
- Nunca passe senhas em argumentos CLI (`-pSENHA`); utilize exclusivamente variáveis de ambiente (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`, `DB_SSL_CA`, `DB_SSL_VERIFY`).
- Não copie dados reais de produção para ambientes de desenvolvimento ou testes; valide restaurações apenas com dados fictícios em banco isolado.
- **Permissões locais:** restrinja a leitura dos arquivos de backup somente ao proprietário (`chmod 600 arquivo.sql arquivo.sql.sha256` no Linux/macOS ou ACL NTFS restrita ao usuário no Windows).
- **Integridade vs. confidencialidade:** o checksum `.sha256` verifica apenas **integridade** (se o arquivo não foi corrompido ou alterado), mas não oculta o conteúdo do `.sql`. Para confidencialidade em repouso ou cópia externa, criptografe o dump com ferramenta consolidada (nunca criptografia própria):

```sh
# Exemplo com age (chave pública/passphrase)
age -p -o ../backups/nexo-completo.sql.age ../backups/nexo-completo.sql

# Exemplo alternativo com GnuPG (AES-256)
gpg --symmetric --cipher-algo AES256 --output ../backups/nexo-completo.sql.gpg ../backups/nexo-completo.sql
```

### Proteção local por sistema operacional e recuperação

- **Linux / macOS:** restrinja diretório e arquivos com `chmod 700 ../backups && chmod 600 ../backups/*.sql ../backups/*.sha256`.
- **Windows (NTFS):** restrinja a pasta externa de backups exclusivamente ao seu usuário local, desativando herança de permissões genéricas:

```powershell
icacls "E:\Nexos\backups-nexo" /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F"
```

- **Recuperação de backup criptografado:** descriptografe em diretório temporário restrito (`age -d -o ...` ou `gpg -d -o ...`), valide o checksum com `php banco/backup.php --verificar=...`, restaure com `banco/restaurar.php` e remova o arquivo `.sql` descriptografado temporário ao concluir.
- **Retenção e rotação:** mantenha apenas as cópias necessárias para recuperação (ex.: último backup pré-migração e cópias periódicas recentes) e descarte backups antigos obsoletos para reduzir exposição de dados históricos.

## Exportação lógica (`banco/backup.php`)

### Backup completo (estrutura + dados)

```sh
php banco/backup.php --modo=completo --saida=../backups/nexo-completo.sql
```

Gera o arquivo `.sql` em uma transação de leitura consistente (`REPEATABLE READ` + `WITH CONSISTENT SNAPSHOT`), em ordem compatível com chaves estrangeiras, junto ao arquivo obrigatório `.sql.sha256` para verificação de integridade. Comentários exclusivos do TiDB (como `CLUSTERED`) são removidos para permitir restauração direta em MySQL 8.4 ou MariaDB.

### Exportação somente da estrutura

```sh
php banco/backup.php --modo=estrutura --saida=../backups/nexo-estrutura.sql
```

### Validação de integridade

```sh
php banco/backup.php --verificar=../backups/nexo-completo.sql
```

Confere legibilidade, marcadores de início/fim (`SET FOREIGN_KEY_CHECKS`), presença de `CREATE TABLE` e correspondência do checksum SHA-256.

## Alternativa via `mysqldump`

Quando o binário `mysqldump` estiver disponível na versão compatível com o servidor:

```sh
# MySQL local ou em rede privada
MYSQL_PWD="$DB_PASSWORD" mysqldump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
  --single-transaction --routines=false --set-gtid-purged=OFF "$DB_NAME" > ../backups/nexo.sql

# Provedor em nuvem com TLS (ex.: TiDB Cloud)
MYSQL_PWD="$DB_PASSWORD" mysqldump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
  --ssl-mode=VERIFY_CA --ssl-ca="$DB_SSL_CA" --single-transaction --routines=false \
  --set-gtid-purged=OFF "$DB_NAME" > ../backups/nexo.sql
```

## Restauração (`banco/restaurar.php`)

### Em banco isolado de teste ou homologação

```sh
APP_ENV=test DB_NAME=nexo_restore php banco/restaurar.php --arquivo=../backups/nexo-ficticio.sql --limpar-antes
```

### Proteção contra sobrescrita acidental em produção

O script bloqueia automaticamente qualquer restauração quando `APP_ENV=production` ou quando o banco ativo se chama `nexo`. Para recuperação emergencial intencional após confirmar o arquivo de origem:

```sh
php banco/backup.php --verificar=../backups/nexo-pre-falha.sql
php banco/restaurar.php --arquivo=../backups/nexo-pre-falha.sql --limpar-antes --forcar-producao --confirmar-banco=nexo
```

## Recuperação em caso de falha

1. Interrompa alterações administrativas ou manutenção em andamento.
2. Valide o último backup íntegro com `php banco/backup.php --verificar=...`.
3. Se possível, restaure primeiro em um banco paralelo (`nexo_recovery`) e confira contagens e amostras antes de apontar `DB_NAME` ou sobrescrever `nexo`.
4. Após restaurar, confira `catalogo.php`, login, permissões do usuário `nexo_app` e logs do servidor.
