<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../src/servicos/ProdutoServico.php';

header('Content-Type: application/json; charset=utf-8');

try {
    $servico = new ProdutoServico(new ProdutoRepositorio(conectar()));
    echo json_encode($servico->listarCatalogo(), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
} catch (Throwable $erro) {
    error_log('Falha ao consultar o catálogo: ' . $erro->getCode());
    http_response_code(503);
    echo '{"erro":"Catálogo indisponível"}';
}
