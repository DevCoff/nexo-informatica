<?php
declare(strict_types=1);

function conectar(): PDO
{
    $host = getenv('DB_HOST');
    $porta = (int) (getenv('DB_PORT') ?: 3306);
    $banco = getenv('DB_NAME') ?: 'nexo';
    if (!$host || !getenv('DB_USER') || !getenv('DB_PASSWORD')) {
        throw new RuntimeException('Configure as variáveis do MySQL.');
    }
    return new PDO("mysql:host=$host;port=$porta;dbname=$banco;charset=utf8mb4",
        getenv('DB_USER'), getenv('DB_PASSWORD'), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
}
