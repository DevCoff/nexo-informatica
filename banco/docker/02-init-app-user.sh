#!/bin/sh
set -eu

# Executado automaticamente apenas na primeira inicialização de um volume MySQL vazio.
# Cria o usuário da aplicação com validação estrita de identificadores e privilégios mínimos.
APP_USER="${NEXO_APP_USER:-nexo_app}"
APP_DB="${MYSQL_DATABASE:-nexo}"

if [ -z "${NEXO_APP_PASSWORD:-}" ]; then
  echo "NEXO_APP_PASSWORD nao definida; abortando criacao do usuario da aplicacao." >&2
  exit 1
fi

validar_identificador() {
  case "$1" in
    ''|*[!A-Za-z0-9_]*)
      return 1
      ;;
  esac
  [ "${#1}" -le 64 ]
}

if ! validar_identificador "${APP_USER}"; then
  echo "Nome de usuario invalido para SQL: utilize apenas letras, numeros e sublinhado (1-64)." >&2
  exit 1
fi

if ! validar_identificador "${APP_DB}"; then
  echo "Nome de banco invalido para SQL: utilize apenas letras, numeros e sublinhado (1-64)." >&2
  exit 1
fi

# Escapa '\' e "'" em POSIX sh puro, sem depender de utilitarios externos nem expor credenciais
escapar_sql() {
  str="$1"
  out=""
  while [ -n "$str" ]; do
    rest="${str#?}"
    ch="${str%"$rest"}"
    case "$ch" in
      \\) out="${out}\\\\" ;;
      \') out="${out}''" ;;
      *)  out="${out}${ch}" ;;
    esac
    str="$rest"
  done
  printf '%s' "$out"
}

PASS_SQL=$(escapar_sql "${NEXO_APP_PASSWORD}")

{
  printf "CREATE USER IF NOT EXISTS '%s'@'%%' IDENTIFIED BY '%s';\n" "${APP_USER}" "${PASS_SQL}"
  printf "GRANT SELECT ON \`%s\`.categorias TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "GRANT SELECT, INSERT, UPDATE ON \`%s\`.produtos TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "GRANT SELECT, INSERT, UPDATE ON \`%s\`.contatos TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "GRANT SELECT, INSERT, DELETE ON \`%s\`.favoritos TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "GRANT SELECT, INSERT, UPDATE, DELETE ON \`%s\`.enderecos TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "GRANT SELECT, INSERT, UPDATE ON \`%s\`.pedidos TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "GRANT SELECT, INSERT ON \`%s\`.itens_pedido TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "GRANT SELECT, INSERT (nome, email, senha_hash), UPDATE (nome, email, senha_hash, sessao_versao, atualizado_em), DELETE ON \`%s\`.usuarios TO '%s'@'%%';\n" "${APP_DB}" "${APP_USER}"
  printf "FLUSH PRIVILEGES;\n"
} | MYSQL_PWD="${MYSQL_ROOT_PASSWORD}" mysql -u root "${APP_DB}"
