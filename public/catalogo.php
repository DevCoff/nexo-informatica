<?php
declare(strict_types=1);
require __DIR__ . '/../banco/conexao.php';
header('Content-Type: application/json; charset=utf-8');
try {
    $consulta = conectar()->query('SELECT id,nome,categoria,descricao,imagem,centavos,estoque
        FROM produtos ORDER BY id');
    echo json_encode($consulta->fetchAll(), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
} catch (Throwable $erro) {
    error_log('Falha ao consultar o catálogo: ' . $erro->getCode());
    http_response_code(503);
    echo '{"erro":"Catálogo indisponível"}';
}
