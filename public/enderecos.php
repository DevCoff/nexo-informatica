<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../src/sessao.php';
require_once __DIR__ . '/../src/servicos/EnderecoServico.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

function responder_enderecos(int $status, array $corpo): never
{
    http_response_code($status);
    echo json_encode($corpo, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

sessao_iniciar();
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$usuarioId = sessao_usuario_id();

if ($usuarioId === null) {
    responder_enderecos(401, ['ok' => false, 'mensagem' => 'Autenticação obrigatória para gerenciar endereços.']);
}
if (!banco_configurado()) {
    responder_enderecos(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Banco de dados indisponível.']);
}

try {
    $db = conectar();
    $usuarioAtivo = sessao_validar_usuario($db);
    if ($usuarioAtivo === null) {
        responder_enderecos(401, ['ok' => false, 'sessao_expirada' => true, 'mensagem' => 'Sessão expirada ou encerrada. Entre novamente para gerenciar endereços.']);
    }
    $usuarioId = (int) $usuarioAtivo['id'];
    $servico = new EnderecoServico(new EnderecoRepositorio($db));

    if ($metodo === 'GET') {
        responder_enderecos(200, [
            'ok' => true,
            'enderecos' => $servico->listar($usuarioId),
            'csrf' => sessao_csrf(),
        ]);
    }

    if ($metodo !== 'POST') {
        header('Allow: GET, POST');
        responder_enderecos(405, ['ok' => false, 'mensagem' => 'Método não permitido.']);
    }

    $corpo = file_get_contents('php://input', false, null, 0, 8193);
    if ($corpo === false || strlen($corpo) > 8192) {
        responder_enderecos(413, ['ok' => false, 'mensagem' => 'Requisição excede o tamanho permitido.']);
    }
    $entrada = json_decode($corpo, true);
    if (!is_array($entrada)) {
        responder_enderecos(400, ['ok' => false, 'mensagem' => 'Formato de requisição inválido.']);
    }

    $tokenCsrf = isset($entrada['csrf']) && is_string($entrada['csrf']) ? $entrada['csrf'] : null;
    if (!sessao_validar_csrf($tokenCsrf)) {
        responder_enderecos(403, ['ok' => false, 'mensagem' => 'Token CSRF inválido. Atualize a página e tente novamente.']);
    }

    $acao = trim((string) ($entrada['acao'] ?? ''));
    if ($acao === 'criar') {
        $res = $servico->criar($usuarioId, $entrada);
        responder_enderecos($res['status'], $res['corpo']);
    }
    if ($acao === 'editar') {
        $res = $servico->editar($usuarioId, $entrada);
        responder_enderecos($res['status'], $res['corpo']);
    }
    if ($acao === 'definir_principal') {
        $res = $servico->definirPrincipal($usuarioId, $entrada);
        responder_enderecos($res['status'], $res['corpo']);
    }

    responder_enderecos(400, ['ok' => false, 'mensagem' => 'Ação inválida.']);
} catch (Throwable $erro) {
    error_log('Falha em enderecos.php: ' . $erro->getCode());
    responder_enderecos(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Serviço de endereços temporariamente indisponível.']);
}
