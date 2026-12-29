<?php
declare(strict_types=1);

/**
 * Exportação lógica portável (estrutura ou completo) compatível entre TiDB e MySQL/MariaDB.
 * Utiliza exclusivamente variáveis de ambiente (sem senhas em argumentos ou logs).
 *
 * Uso:
 *   php banco/backup.php --saida=../backups/nexo-completo.sql --modo=completo
 *   php banco/backup.php --saida=../backups/nexo-estrutura.sql --modo=estrutura
 *   php banco/backup.php --verificar=../backups/nexo-completo.sql
 */
require_once __DIR__ . '/conexao.php';

const BACKUP_TABELAS_ORDEM = [
    'categorias',
    'produtos',
    'usuarios',
    'enderecos',
    'pedidos',
    'itens_pedido',
    'favoritos',
    'contatos',
];

function backup_ler_opcoes(array $argv): array
{
    $opcoes = ['modo' => 'completo', 'saida' => '', 'verificar' => ''];
    foreach (array_slice($argv, 1) as $arg) {
        if (str_starts_with($arg, '--modo=')) {
            $opcoes['modo'] = strtolower(trim(substr($arg, 7)));
        } elseif (str_starts_with($arg, '--saida=')) {
            $opcoes['saida'] = trim(substr($arg, 8));
        } elseif (str_starts_with($arg, '--verificar=')) {
            $opcoes['verificar'] = trim(substr($arg, 12));
        }
    }
    return $opcoes;
}

function backup_caminho_seguro(string $caminho): string
{
    if ($caminho === '') {
        throw new InvalidArgumentException('Informe --saida=<caminho.sql>.');
    }
    $dir = dirname($caminho);
    if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
        throw new RuntimeException("Não foi possível criar o diretório de destino: $dir");
    }
    $dirReal = realpath($dir);
    if ($dirReal === false) {
        throw new RuntimeException("Diretório inválido: $dir");
    }
    $dirNorm = str_replace('\\', '/', strtolower($dirReal));
    foreach ([__DIR__ . '/../public', __DIR__ . '/../html'] as $candWeb) {
        $webReal = realpath($candWeb);
        if ($webReal !== false) {
            $webNorm = str_replace('\\', '/', strtolower($webReal));
            if ($dirNorm === $webNorm || str_starts_with($dirNorm, $webNorm . '/')) {
                throw new RuntimeException('Recusado: arquivos de backup não podem ser gravados dentro do diretório público.');
            }
        }
    }
    return $dirReal . DIRECTORY_SEPARATOR . basename($caminho);
}

function backup_normalizar_ddl(string $ddl): string
{
    $ddl = preg_replace('/^CREATE TABLE /i', 'CREATE TABLE IF NOT EXISTS ', $ddl) ?? $ddl;
    // Remove anotações exclusivas do TiDB mantendo compatibilidade com MySQL 8 / MariaDB
    $ddl = preg_replace('/\s*\/\*T!\[[^\]]*\][^*]*\*\//', '', $ddl) ?? $ddl;
    $ddl = preg_replace('/\s+AUTO_INCREMENT=\d+/i', '', $ddl) ?? $ddl;
    return trim($ddl);
}

function backup_exportar(PDO $db, string $caminhoSaida, string $modo = 'completo'): array
{
    if (!in_array($modo, ['completo', 'estrutura'], true)) {
        throw new InvalidArgumentException('Modo inválido. Use --modo=completo ou --modo=estrutura.');
    }

    $destino = backup_caminho_seguro($caminhoSaida);
    $tabelasExistentes = $db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    $tabelas = array_values(array_intersect(BACKUP_TABELAS_ORDEM, $tabelasExistentes));
    if ($tabelas === []) {
        throw new RuntimeException('Nenhuma tabela da aplicação encontrada no banco ativo.');
    }

    $fp = fopen($destino, 'wb');
    if ($fp === false) {
        throw new RuntimeException("Não foi possível abrir $destino para escrita.");
    }

    $contagens = [];
    $emTransacao = false;
    try {
        // Garante leitura consistente entre tabelas durante operações simultâneas (MySQL/MariaDB/TiDB)
        $db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $db->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
        $emTransacao = true;

        fwrite($fp, "-- Nexo Informatica - Exportacao logica ($modo)\n");
        fwrite($fp, '-- Gerado em UTC: ' . gmdate('Y-m-d\TH:i:s\Z') . "\n");
        fwrite($fp, "SET NAMES utf8mb4;\n");
        fwrite($fp, "SET FOREIGN_KEY_CHECKS = 0;\n\n");

        foreach ($tabelas as $tabela) {
            $rowCreate = $db->query("SHOW CREATE TABLE `$tabela`")->fetch(PDO::FETCH_NUM);
            $ddl = backup_normalizar_ddl((string) ($rowCreate[1] ?? ''));
            fwrite($fp, "-- Estrutura: $tabela\n$ddl;\n\n");

            if ($modo === 'estrutura') {
                $contagens[$tabela] = 0;
                continue;
            }

            $linhas = $db->query("SELECT * FROM `$tabela`")->fetchAll(PDO::FETCH_ASSOC);
            $contagens[$tabela] = count($linhas);
            if ($linhas === []) {
                continue;
            }

            $colunas = array_keys($linhas[0]);
            $colsSql = implode(', ', array_map(static fn (string $c): string => "`$c`", $colunas));
            fwrite($fp, "-- Dados: $tabela (" . count($linhas) . " registro(s))\n");
            foreach ($linhas as $linha) {
                $valores = [];
                foreach ($colunas as $col) {
                    $v = $linha[$col];
                    if ($v === null) {
                        $valores[] = 'NULL';
                    } elseif (is_int($v) || is_float($v)) {
                        $valores[] = (string) $v;
                    } else {
                        $valores[] = $db->quote((string) $v);
                    }
                }
                fwrite($fp, "INSERT INTO `$tabela` ($colsSql) VALUES (" . implode(', ', $valores) . ");\n");
            }
            fwrite($fp, "\n");
        }

        fwrite($fp, "SET FOREIGN_KEY_CHECKS = 1;\n");
    } finally {
        if ($emTransacao) {
            try {
                $db->exec('ROLLBACK');
            } catch (Throwable) {
            }
        }
        fclose($fp);
    }

    $sha256 = hash_file('sha256', $destino);
    if ($sha256 === false) {
        throw new RuntimeException('Falha ao calcular SHA-256 do backup.');
    }
    file_put_contents($destino . '.sha256', "$sha256  " . basename($destino) . "\n");

    return [
        'arquivo' => $destino,
        'modo' => $modo,
        'bytes' => (int) filesize($destino),
        'sha256' => $sha256,
        'contagens' => $contagens,
    ];
}

function backup_verificar_arquivo(string $caminho, bool $exigirSha256 = true): array
{
    if (!is_file($caminho) || !is_readable($caminho)) {
        throw new RuntimeException("Arquivo de backup não encontrado ou ilegível: $caminho");
    }
    $conteudo = file_get_contents($caminho);
    if ($conteudo === false || strlen($conteudo) < 80) {
        throw new RuntimeException('Arquivo de backup vazio ou corrompido.');
    }
    if (!str_contains($conteudo, 'SET FOREIGN_KEY_CHECKS = 0;') || !str_contains($conteudo, 'SET FOREIGN_KEY_CHECKS = 1;')) {
        throw new RuntimeException('Marcadores de início/fim ausentes: exportação incompleta.');
    }
    if (!str_contains($conteudo, 'CREATE TABLE')) {
        throw new RuntimeException('Nenhuma instrução CREATE TABLE encontrada no arquivo.');
    }

    $shaAtual = hash_file('sha256', $caminho);
    if ($shaAtual === false) {
        throw new RuntimeException('Falha ao calcular SHA-256 do arquivo de backup.');
    }
    $arquivoSha = $caminho . '.sha256';
    if (!is_file($arquivoSha) || !is_readable($arquivoSha)) {
        if ($exigirSha256) {
            throw new RuntimeException('Arquivo de integridade .sha256 obrigatório ausente: ' . basename($arquivoSha));
        }
        $shaVerificado = false;
    } else {
        $esperado = trim(explode(' ', trim((string) file_get_contents($arquivoSha)))[0]);
        if ($esperado === '' || preg_match('/^[a-f0-9]{64}$/i', $esperado) !== 1 || !hash_equals(strtolower($esperado), strtolower($shaAtual))) {
            throw new RuntimeException('Checksum SHA-256 não confere com o arquivo .sha256.');
        }
        $shaVerificado = true;
    }

    return [
        'valido' => true,
        'bytes' => strlen($conteudo),
        'sha256' => $shaAtual,
        'sha256_verificado' => $shaVerificado,
    ];
}

if (PHP_SAPI === 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    try {
        $opcoes = backup_ler_opcoes($argv);
        if ($opcoes['verificar'] !== '') {
            $res = backup_verificar_arquivo($opcoes['verificar']);
            echo sprintf(
                "Integridade OK: %d bytes | SHA-256=%s | sidecar=%s\n",
                $res['bytes'],
                $res['sha256'],
                $res['sha256_verificado'] ? 'confirmado' : 'ausente'
            );
            exit(0);
        }

        $res = backup_exportar(conectar(), $opcoes['saida'], $opcoes['modo']);
        echo sprintf(
            "Backup (%s) concluído: %s (%d bytes, SHA-256=%s)\n",
            $res['modo'],
            $res['arquivo'],
            $res['bytes'],
            substr($res['sha256'], 0, 16) . '...'
        );
    } catch (Throwable $erro) {
        fwrite(STDERR, 'ERRO: ' . $erro->getMessage() . "\n");
        exit(1);
    }
}
