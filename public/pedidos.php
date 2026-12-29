<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../src/sessao.php';
require_once __DIR__ . '/../src/servicos/PedidoServico.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

function responder_pedidos(int $status, array $corpo): never
{
    http_response_code($status);
    echo json_encode($corpo, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

sessao_iniciar();
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$usuarioId = sessao_usuario_id();

if ($usuarioId === null) {
    responder_pedidos(401, ['ok' => false, 'mensagem' => 'Entre na sua conta para registrar ou consultar pedidos.']);
}
if (!banco_configurado()) {
    responder_pedidos(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Banco de dados indisponível.']);
}

try {
    $db = conectar();
    $usuarioAtivo = sessao_validar_usuario($db);
    if ($usuarioAtivo === null) {
        responder_pedidos(401, ['ok' => false, 'sessao_expirada' => true, 'mensagem' => 'Sessão expirada ou encerrada. Entre novamente para acessar seus pedidos.']);
    }
    $usuarioId = (int) $usuarioAtivo['id'];
    $servico = new PedidoServico(new PedidoRepositorio($db), new EnderecoRepositorio($db));

    if ($metodo === 'GET') {
        $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
        if ($id > 0) {
            $res = $servico->buscarDetalheDoUsuario($usuarioId, $id);
            responder_pedidos($res['status'], $res['corpo']);
        }
        responder_pedidos(200, [
            'ok' => true,
            'pedidos' => $servico->listarDoUsuario($usuarioId),
            'csrf' => sessao_csrf(),
        ]);
    }

    if ($metodo !== 'POST') {
        header('Allow: GET, POST');
        responder_pedidos(405, ['ok' => false, 'mensagem' => 'Método não permitido.']);
    }

    $corpo = file_get_contents('php://input', false, null, 0, 16385);
    if ($corpo === false || strlen($corpo) > 16384) {
        responder_pedidos(413, ['ok' => false, 'mensagem' => 'Requisição excede o tamanho permitido.']);
    }
    $entrada = json_decode($corpo, true);
    if (!is_array($entrada)) {
        responder_pedidos(400, ['ok' => false, 'mensagem' => 'Formato de requisição inválido.']);
    }

    $tokenCsrf = isset($entrada['csrf']) && is_string($entrada['csrf']) ? $entrada['csrf'] : null;
    if (!sessao_validar_csrf($tokenCsrf)) {
        responder_pedidos(403, ['ok' => false, 'mensagem' => 'Token CSRF inválido. Atualize a página e tente novamente.']);
    }

    $acao = trim((string) ($entrada['acao'] ?? 'criar'));
    if ($acao === 'criar') {
        $res = $servico->criar($usuarioId, $entrada);
        responder_pedidos($res['status'], $res['corpo']);
    }

    responder_pedidos(400, ['ok' => false, 'mensagem' => 'Ação inválida.']);
} catch (Throwable $erro) {
    error_log('Falha em pedidos.php: ' . $erro->getCode());
    responder_pedidos(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Serviço de pedidos temporariamente indisponível.']);
}
