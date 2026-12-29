<?php
declare(strict_types=1);
require __DIR__ . '/../banco/conexao.php';
header('Content-Type: application/json; charset=utf-8');
try {
    $consulta = conectar()->query('SELECT id,nome,categoria,descricao,imagem,centavos,estoque
        FROM produtos ORDER BY id');
    $itens = array_map(static function (array $item): array {
        $item['id'] = (int) $item['id'];
        $item['centavos'] = (int) $item['centavos'];
        $item['estoque'] = (int) $item['estoque'];
        return $item;
    }, $consulta->fetchAll());
    echo json_encode($itens, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
} catch (Throwable $erro) {
    error_log('Falha ao consultar o catálogo: ' . $erro->getCode());
    http_response_code(503);
    echo '{"erro":"Catálogo indisponível"}';
}
