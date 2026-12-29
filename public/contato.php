<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../src/servicos/ContatoServico.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    http_response_code(405);
    echo json_encode(['ok' => false, 'mensagem' => 'Método não permitido.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$tipo = $_SERVER['CONTENT_TYPE'] ?? '';
$entrada = null;

if (stripos($tipo, 'application/json') !== false) {
    $corpo = file_get_contents('php://input', false, null, 0, 16385);
    if ($corpo === false || strlen($corpo) > 16384) {
        http_response_code(413);
        echo json_encode(['ok' => false, 'mensagem' => 'A requisição excede o tamanho permitido.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $decodificado = json_decode($corpo, true);
    if (!is_array($decodificado)) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'mensagem' => 'Formato de requisição inválido.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $entrada = $decodificado;
} else {
    $entrada = $_POST;
}

$ipCliente = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? ($_SERVER['REMOTE_ADDR'] ?? '');
if (str_contains($ipCliente, ',')) {
    $ipCliente = trim(explode(',', $ipCliente)[0]);
}

try {
    [, $erros] = ContatoServico::validar($entrada);
    if ($erros !== []) {
        http_response_code(422);
        echo json_encode([
            'ok' => false,
            'mensagem' => 'Revise os campos destacados antes de tentar novamente.',
            'erros' => $erros,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        exit;
    }

    $repositorio = banco_configurado() ? new ContatoRepositorio(conectar()) : null;
    $servico = new ContatoServico($repositorio);
    $resultado = $servico->processar($entrada, $ipCliente);
    http_response_code($resultado['status']);
    echo json_encode($resultado['corpo'], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
} catch (Throwable $erro) {
    error_log('Falha ao registrar mensagem de contato: ' . $erro->getCode());
    http_response_code(503);
    echo json_encode([
        'ok' => false,
        'indisponivel' => true,
        'mensagem' => 'O registro de mensagens está temporariamente indisponível. Tente novamente mais tarde.',
    ], JSON_UNESCAPED_UNICODE);
}
