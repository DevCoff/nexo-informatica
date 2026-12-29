#!/bin/sh
set -eu

# Executado automaticamente apenas na primeira inicialização de um volume MySQL vazio.
# Cria o usuário da aplicação com o princípio do menor privilégio.
APP_USER="${NEXO_APP_USER:-nexo_app}"
APP_DB="${MYSQL_DATABASE:-nexo}"

if [ -z "${NEXO_APP_PASSWORD:-}" ]; then
  echo "NEXO_APP_PASSWORD nao definida; abortando criacao do usuario da aplicacao." >&2
  exit 1
fi

MYSQL_PWD="${MYSQL_ROOT_PASSWORD}" mysql -u root "${APP_DB}" <<SQL
CREATE USER IF NOT EXISTS '${APP_USER}'@'%' IDENTIFIED BY '${NEXO_APP_PASSWORD}';
GRANT SELECT ON \`${APP_DB}\`.categorias TO '${APP_USER}'@'%';
GRANT SELECT, INSERT, UPDATE ON \`${APP_DB}\`.produtos TO '${APP_USER}'@'%';
GRANT SELECT, INSERT, UPDATE ON \`${APP_DB}\`.contatos TO '${APP_USER}'@'%';
GRANT SELECT, INSERT, DELETE ON \`${APP_DB}\`.favoritos TO '${APP_USER}'@'%';
GRANT SELECT, INSERT, UPDATE ON \`${APP_DB}\`.enderecos TO '${APP_USER}'@'%';
GRANT SELECT, INSERT, UPDATE ON \`${APP_DB}\`.pedidos TO '${APP_USER}'@'%';
GRANT SELECT, INSERT ON \`${APP_DB}\`.itens_pedido TO '${APP_USER}'@'%';
GRANT SELECT, INSERT (nome, email, senha_hash), UPDATE (nome, email, senha_hash, atualizado_em) ON \`${APP_DB}\`.usuarios TO '${APP_USER}'@'%';
FLUSH PRIVILEGES;
SQL
