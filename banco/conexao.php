<?php
declare(strict_types=1);

function flag_env(string $nome, bool $padrao = false): bool
{
    $valor = getenv($nome);
    if ($valor === false || $valor === '') {
        return $padrao;
    }
    return in_array(strtolower(trim($valor)), ['1', 'true', 'yes', 'on'], true);
}

function banco_configurado(): bool
{
    $host = getenv('DB_HOST');
    $usuario = getenv('DB_USER');
    $senha = getenv('DB_PASSWORD');
    return $host !== false && trim($host) !== ''
        && $usuario !== false && trim($usuario) !== ''
        && $senha !== false;
}

function conectar(): PDO
{
    if (!banco_configurado()) {
        throw new RuntimeException('Configure as variáveis do MySQL.');
    }

    $host = trim((string) getenv('DB_HOST'));
    $usuario = trim((string) getenv('DB_USER'));
    $senha = (string) getenv('DB_PASSWORD');
    $porta = (int) (getenv('DB_PORT') ?: 3306);
    $banco = trim((string) (getenv('DB_NAME') ?: 'nexo'));

    $opcoes = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT => 5,
    ];

    if (flag_env('DB_SSL', false)) {
        $ca = trim((string) (getenv('DB_SSL_CA') ?: ''));
        if ($ca === '') {
            $candidatos = [
                '/etc/ssl/certs/ca-certificates.crt',
                '/etc/pki/tls/certs/ca-bundle.crt',
                '/etc/ssl/cert.pem',
            ];
            if (function_exists('openssl_get_cert_locations')) {
                $locais = openssl_get_cert_locations();
                if (!empty($locais['default_cert_file'])) {
                    $candidatos[] = (string) $locais['default_cert_file'];
                }
            }
            foreach ($candidatos as $candidato) {
                if (is_file($candidato)) {
                    $ca = $candidato;
                    break;
                }
            }
        }
        if ($ca !== '' && defined('PDO::MYSQL_ATTR_SSL_CA')) {
            $opcoes[PDO::MYSQL_ATTR_SSL_CA] = $ca;
        }
        if (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
            $opcoes[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = flag_env('DB_SSL_VERIFY', true);
        }
    }

    return new PDO(
        "mysql:host=$host;port=$porta;dbname=$banco;charset=utf8mb4",
        $usuario,
        $senha,
        $opcoes
    );
}
