<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../src/sessao.php';
require_once __DIR__ . '/../src/repositorios/FavoritoRepositorio.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

function responder_fav(int $status, array $corpo): never
{
    http_response_code($status);
    echo json_encode($corpo, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

sessao_iniciar();
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if (!banco_configurado()) {
    responder_fav(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Banco de dados indisponível.']);
}

try {
    $db = conectar();
    $tinhaSessao = sessao_usuario_id() !== null;
    $usuarioAtivo = sessao_validar_usuario($db);
    if ($usuarioAtivo === null) {
        responder_fav(401, [
            'ok' => false,
            'sessao_expirada' => $tinhaSessao,
            'csrf' => sessao_csrf(),
            'mensagem' => $tinhaSessao
                ? 'Sessão expirada ou encerrada. Entre novamente para sincronizar favoritos.'
                : 'Entre na sua conta para sincronizar favoritos.',
        ]);
    }
    $usuarioId = (int) $usuarioAtivo['id'];
    $repo = new FavoritoRepositorio($db);

    if ($metodo === 'GET') {
        responder_fav(200, [
            'ok' => true,
            'favoritos' => $repo->listarIdsPorUsuario($usuarioId),
        ]);
    }

    if ($metodo !== 'POST') {
        header('Allow: GET, POST');
        responder_fav(405, ['ok' => false, 'mensagem' => 'Método não permitido.']);
    }

    $corpo = file_get_contents('php://input', false, null, 0, 8193);
    if ($corpo === false || strlen($corpo) > 8192) {
        responder_fav(413, ['ok' => false, 'mensagem' => 'Requisição excede o tamanho permitido.']);
    }
    $entrada = json_decode($corpo, true);
    if (!is_array($entrada)) {
        responder_fav(400, ['ok' => false, 'mensagem' => 'Formato de requisição inválido.']);
    }

    $tokenCsrf = isset($entrada['csrf']) && is_string($entrada['csrf']) ? $entrada['csrf'] : null;
    if (!sessao_validar_csrf($tokenCsrf)) {
        responder_fav(403, ['ok' => false, 'mensagem' => 'Token CSRF inválido.']);
    }

    $acao = is_string($entrada['acao'] ?? null) ? trim($entrada['acao']) : '';

    if ($acao === 'alternar') {
        $produtoId = (int) ($entrada['produto_id'] ?? 0);
        if ($produtoId <= 0 || !$repo->produtoExisteAtivo($produtoId)) {
            responder_fav(404, ['ok' => false, 'mensagem' => 'Produto não encontrado.']);
        }
        if ($repo->existe($usuarioId, $produtoId)) {
            $repo->remover($usuarioId, $produtoId);
            $ativo = false;
        } else {
            $repo->adicionar($usuarioId, $produtoId);
            $ativo = true;
        }
        responder_fav(200, [
            'ok' => true,
            'ativo' => $ativo,
            'favoritos' => $repo->listarIdsPorUsuario($usuarioId),
        ]);
    }

    if ($acao === 'mesclar') {
        $ids = is_array($entrada['ids'] ?? null) ? $entrada['ids'] : [];
        responder_fav(200, [
            'ok' => true,
            'favoritos' => $repo->mesclar($usuarioId, $ids),
        ]);
    }

    responder_fav(400, ['ok' => false, 'mensagem' => 'Ação inválida.']);
} catch (Throwable $erro) {
    error_log('Falha ao gerenciar favoritos: ' . $erro->getCode());
    responder_fav(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Não foi possível atualizar os favoritos agora.']);
}
