<?php
declare(strict_types=1);

/**
 * Restauração lógica de arquivos gerados por banco/backup.php.
 * Protegido contra sobrescrita acidental em produção (APP_ENV=production ou DB_NAME=nexo).
 *
 * Uso seguro em banco isolado/teste:
 *   APP_ENV=test DB_NAME=nexo_restore php banco/restaurar.php --arquivo=../backups/nexo-ficticio.sql
 *
 * Uso explícito em recuperação de produção:
 *   php banco/restaurar.php --arquivo=../backups/nexo.sql --forcar-producao --confirmar-banco=nexo
 */
require_once __DIR__ . '/conexao.php';
require_once __DIR__ . '/backup.php';

function restaurar_ler_opcoes(array $argv): array
{
    $opcoes = [
        'arquivo' => '',
        'forcar_producao' => false,
        'confirmar_banco' => '',
        'limpar_antes' => false,
    ];
    foreach (array_slice($argv, 1) as $arg) {
        if (str_starts_with($arg, '--arquivo=')) {
            $opcoes['arquivo'] = trim(substr($arg, 10));
        } elseif ($arg === '--forcar-producao') {
            $opcoes['forcar_producao'] = true;
        } elseif (str_starts_with($arg, '--confirmar-banco=')) {
            $opcoes['confirmar_banco'] = trim(substr($arg, 18));
        } elseif ($arg === '--limpar-antes') {
            $opcoes['limpar_antes'] = true;
        }
    }
    return $opcoes;
}

/**
 * Divide um script SQL em instruções respeitando strings entre aspas simples e escapes.
 */
function restaurar_dividir_sql(string $sql): array
{
    $instrucoes = [];
    $atual = '';
    $len = strlen($sql);
    $emString = false;
    $emComentarioLinha = false;

    for ($i = 0; $i < $len; $i++) {
        $ch = $sql[$i];
        $prox = $i + 1 < $len ? $sql[$i + 1] : '';

        if ($emComentarioLinha) {
            if ($ch === "\n") {
                $emComentarioLinha = false;
            }
            continue;
        }

        if (!$emString && $ch === '-' && $prox === '-') {
            $emComentarioLinha = true;
            $i++;
            continue;
        }

        if ($ch === "'") {
            if ($emString) {
                if ($prox === "'") {
                    $atual .= "''";
                    $i++;
                    continue;
                }
                // Verifica se a aspa está escapada por barra invertida (contagem ímpar de \)
                $barras = 0;
                for ($j = $i - 1; $j >= 0 && $sql[$j] === '\\'; $j--) {
                    $barras++;
                }
                if ($barras % 2 === 0) {
                    $emString = false;
                }
            } else {
                $emString = true;
            }
            $atual .= $ch;
            continue;
        }

        if (!$emString && $ch === ';') {
            $cmd = trim($atual);
            if ($cmd !== '') {
                $instrucoes[] = $cmd;
            }
            $atual = '';
            continue;
        }

        $atual .= $ch;
    }

    $resto = trim($atual);
    if ($resto !== '') {
        $instrucoes[] = $resto;
    }

    return $instrucoes;
}

function restaurar_executar(PDO $db, string $arquivo, array $opcoes = []): array
{
    $appEnv = strtolower(trim((string) getenv('APP_ENV')));
    $bancoAtivo = (string) $db->query('SELECT DATABASE()')->fetchColumn();
    $forcar = (bool) ($opcoes['forcar_producao'] ?? false);
    $confirmarBanco = (string) ($opcoes['confirmar_banco'] ?? '');

    $ehProducao = $appEnv === 'production' || strtolower($bancoAtivo) === 'nexo';
    if ($ehProducao && (!$forcar || $confirmarBanco !== $bancoAtivo)) {
        throw new RuntimeException(
            "Restauração bloqueada por segurança no banco '$bancoAtivo' (APP_ENV='$appEnv'). "
            . "Para recuperação intencional, passe --forcar-producao e --confirmar-banco=$bancoAtivo."
        );
    }

    // Validação completa (incluindo SHA-256 obrigatório e parsing SQL) ANTES de qualquer limpeza de tabelas
    $validacao = backup_verificar_arquivo($arquivo, true);
    $conteudo = (string) file_get_contents($arquivo);
    $instrucoes = restaurar_dividir_sql($conteudo);
    $temCreate = false;
    foreach ($instrucoes as $cmd) {
        if (stripos($cmd, 'CREATE TABLE') === 0) {
            $temCreate = true;
            break;
        }
    }
    if (count($instrucoes) < 3 || !$temCreate) {
        throw new RuntimeException('Backup inválido: instruções SQL insuficientes para restauração segura.');
    }

    if (!empty($opcoes['limpar_antes'])) {
        $db->exec('SET FOREIGN_KEY_CHECKS = 0');
        foreach (array_reverse(BACKUP_TABELAS_ORDEM) as $t) {
            $db->exec("DROP TABLE IF EXISTS `$t`");
        }
        $db->exec('SET FOREIGN_KEY_CHECKS = 1');
    }

    $executadas = 0;
    foreach ($instrucoes as $cmd) {
        $db->exec($cmd);
        $executadas++;
    }

    $contagens = [];
    $existentes = $db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    foreach (BACKUP_TABELAS_ORDEM as $t) {
        if (in_array($t, $existentes, true)) {
            $contagens[$t] = (int) $db->query("SELECT COUNT(*) FROM `$t`")->fetchColumn();
        }
    }

    return [
        'banco' => $bancoAtivo,
        'instrucoes' => $executadas,
        'sha256_verificado' => $validacao['sha256_verificado'],
        'contagens' => $contagens,
    ];
}

if (PHP_SAPI === 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    try {
        $opcoes = restaurar_ler_opcoes($argv);
        if ($opcoes['arquivo'] === '') {
            throw new InvalidArgumentException('Informe --arquivo=<caminho.sql>.');
        }
        $res = restaurar_executar(conectar(), $opcoes['arquivo'], $opcoes);
        echo sprintf(
            "Restauração concluída em '%s': %d instrução(ões), sha256=%s, tabelas=%s\n",
            $res['banco'],
            $res['instrucoes'],
            $res['sha256_verificado'] ? 'confirmado' : 'sem sidecar',
            json_encode($res['contagens'])
        );
    } catch (Throwable $erro) {
        fwrite(STDERR, 'ERRO: ' . $erro->getMessage() . "\n");
        exit(1);
    }
}
