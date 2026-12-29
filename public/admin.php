<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../src/sessao.php';
require_once __DIR__ . '/../src/servicos/AdminServico.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

function responder_admin(int $status, array $corpo): never
{
    http_response_code($status);
    echo json_encode($corpo, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

sessao_iniciar();
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if (!banco_configurado()) {
    responder_admin(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Banco de dados indisponível.']);
}

try {
    $db = conectar();
    $usuarioRepo = new UsuarioRepositorio($db);
    $servico = new AdminServico(new AdminRepositorio($db), $usuarioRepo);
    $usuarioAtivo = sessao_validar_usuario($db);
    if ($usuarioAtivo === null) {
        responder_admin(401, ['ok' => false, 'sessao_expirada' => true, 'mensagem' => 'Autenticação administrativa obrigatória ou sessão expirada.']);
    }
    $auth = $servico->autorizar((int) $usuarioAtivo['id']);
    if ($auth['status'] !== 200) {
        responder_admin($auth['status'], $auth['corpo']);
    }

    if ($metodo === 'GET') {
        $acao = trim((string) ($_GET['acao'] ?? 'dashboard'));
        if ($acao === 'dashboard') {
            $dados = $servico->dashboard();
            responder_admin(200, [
                'ok' => true,
                'admin' => $auth['admin'],
                'metricas' => $dados['metricas'],
                'categorias' => $dados['categorias'],
                'imagens' => $dados['imagens'],
                'csrf' => sessao_csrf(),
            ]);
        }
        if ($acao === 'produtos') {
            $lista = $servico->listarProdutos($_GET);
            responder_admin(200, ['ok' => true] + $lista);
        }
        if ($acao === 'clientes') {
            $lista = $servico->listarClientes($_GET);
            responder_admin(200, ['ok' => true] + $lista);
        }
        if ($acao === 'cliente_pedidos') {
            $clienteId = (int) ($_GET['cliente_id'] ?? 0);
            $res = $servico->listarPedidosCliente($clienteId);
            responder_admin($res['status'], $res['corpo']);
        }
        if ($acao === 'contatos') {
            $lista = $servico->listarContatos($_GET);
            responder_admin(200, ['ok' => true] + $lista);
        }
        if ($acao === 'pedidos') {
            $lista = $servico->listarPedidos($_GET);
            responder_admin(200, ['ok' => true] + $lista);
        }
        if ($acao === 'pedido_detalhe') {
            $pedidoId = (int) ($_GET['id'] ?? 0);
            $res = $servico->buscarPedidoDetalhe($pedidoId);
            responder_admin($res['status'], $res['corpo']);
        }
        responder_admin(400, ['ok' => false, 'mensagem' => 'Ação inválida.']);
    }

    if ($metodo !== 'POST') {
        header('Allow: GET, POST');
        responder_admin(405, ['ok' => false, 'mensagem' => 'Método não permitido.']);
    }

    $corpo = file_get_contents('php://input', false, null, 0, 16385);
    if ($corpo === false || strlen($corpo) > 16384) {
        responder_admin(413, ['ok' => false, 'mensagem' => 'Requisição excede o tamanho permitido.']);
    }
    $entrada = json_decode($corpo, true);
    if (!is_array($entrada)) {
        responder_admin(400, ['ok' => false, 'mensagem' => 'Formato de requisição inválido.']);
    }

    $tokenCsrf = isset($entrada['csrf']) && is_string($entrada['csrf']) ? $entrada['csrf'] : null;
    if (!sessao_validar_csrf($tokenCsrf)) {
        responder_admin(403, ['ok' => false, 'mensagem' => 'Token CSRF inválido. Atualize a página e tente novamente.']);
    }

    $acao = trim((string) ($entrada['acao'] ?? ''));
    $chaveReauth = 'admin_reauth:' . (int) $usuarioAtivo['id'];

    if ($acao === 'reautenticar') {
        $espera = login_espera_restante_conta($chaveReauth);
        if ($espera > 0) {
            header('Retry-After: ' . $espera);
            responder_admin(429, ['ok' => false, 'mensagem' => 'Muitas tentativas de reautenticação. Aguarde alguns instantes e tente novamente.']);
        }
        $senhaAtual = is_string($entrada['senha_atual'] ?? null) ? $entrada['senha_atual'] : '';
        if ($senhaAtual === '' || !password_verify($senhaAtual, $usuarioAtivo['senha_hash'])) {
            login_registrar_falha_conta($chaveReauth);
            responder_admin(403, ['ok' => false, 'mensagem' => 'Senha administrativa incorreta.']);
        }
        login_limpar_falhas_conta($chaveReauth);
        sessao_registrar_reauth();
        responder_admin(200, ['ok' => true, 'mensagem' => 'Reautenticação administrativa confirmada.']);
    }

    // Operações administrativas sensíveis exigem reautenticação recente (TTL configurável)
    $ehAcaoSensivel =
        ($acao === 'alternar_status' && array_key_exists('ativo', $entrada) && (int) (bool) $entrada['ativo'] === 0)
        || ($acao === 'atualizar_pedido' && trim((string) ($entrada['status'] ?? '')) === 'cancelado');

    if ($ehAcaoSensivel && !sessao_reauth_recente()) {
        $espera = login_espera_restante_conta($chaveReauth);
        if ($espera > 0) {
            header('Retry-After: ' . $espera);
            responder_admin(429, ['ok' => false, 'mensagem' => 'Muitas tentativas de confirmação administrativa. Aguarde alguns instantes e tente novamente.']);
        }
        $senhaConf = is_string($entrada['senha_confirmacao'] ?? null) ? $entrada['senha_confirmacao'] : '';
        if ($senhaConf === '' || !password_verify($senhaConf, $usuarioAtivo['senha_hash'])) {
            if ($senhaConf !== '') {
                login_registrar_falha_conta($chaveReauth);
            }
            responder_admin(403, [
                'ok' => false,
                'reautenticacao_necessaria' => true,
                'mensagem' => 'Confirme sua senha de administrador para executar esta operação sensível.',
            ]);
        }
        login_limpar_falhas_conta($chaveReauth);
        sessao_registrar_reauth();
    }

    if ($acao === 'criar_produto') {
        $res = $servico->criarProduto($entrada);
        responder_admin($res['status'], $res['corpo']);
    }
    if ($acao === 'editar_produto') {
        $res = $servico->editarProduto($entrada);
        responder_admin($res['status'], $res['corpo']);
    }
    if ($acao === 'alternar_status') {
        $res = $servico->alternarStatus($entrada);
        responder_admin($res['status'], $res['corpo']);
    }
    if ($acao === 'atualizar_contato') {
        $res = $servico->atualizarSituacaoContato($entrada);
        responder_admin($res['status'], $res['corpo']);
    }
    if ($acao === 'atualizar_pedido') {
        $res = $servico->atualizarStatusPedido($entrada);
        responder_admin($res['status'], $res['corpo']);
    }

    responder_admin(400, ['ok' => false, 'mensagem' => 'Ação inválida.']);
} catch (Throwable $erro) {
    error_log('Falha no painel administrativo: ' . $erro->getCode());
    responder_admin(503, ['ok' => false, 'indisponivel' => true, 'mensagem' => 'Serviço administrativo temporariamente indisponível.']);
}
