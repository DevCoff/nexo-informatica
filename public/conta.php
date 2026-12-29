<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../src/sessao.php';
require_once __DIR__ . '/../src/servicos/AutenticacaoServico.php';
require_once __DIR__ . '/../src/repositorios/FavoritoRepositorio.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

function responder(int $status, array $corpo): never
{
    http_response_code($status);
    echo json_encode($corpo, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

sessao_iniciar();
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($metodo === 'GET') {
    $csrf = sessao_csrf();
    $disponivel = banco_configurado();
    $usuarioId = sessao_usuario_id();
    $usuario = null;
    $favoritos = [];

    if ($disponivel && $usuarioId !== null) {
        try {
            $db = conectar();
            $encontrado = sessao_validar_usuario($db);
            if ($encontrado !== null) {
                $usuario = AutenticacaoServico::dadosPublicos($encontrado);
                $favoritos = (new FavoritoRepositorio($db))->listarIdsPorUsuario((int) $encontrado['id']);
            } else {
                $csrf = sessao_csrf();
            }
        } catch (Throwable $erro) {
            error_log('Falha ao consultar sessão de conta: ' . $erro->getCode());
            $disponivel = false;
        }
    }

    responder(200, [
        'ok' => true,
        'banco_disponivel' => $disponivel,
        'autenticado' => $usuario !== null,
        'usuario' => $usuario,
        'favoritos' => $favoritos,
        'csrf' => $csrf,
    ]);
}

if ($metodo !== 'POST') {
    header('Allow: GET, POST');
    responder(405, ['ok' => false, 'mensagem' => 'Método não permitido.']);
}

$corpoBruto = file_get_contents('php://input', false, null, 0, 16385);
if ($corpoBruto === false || strlen($corpoBruto) > 16384) {
    responder(413, ['ok' => false, 'mensagem' => 'A requisição excede o tamanho permitido.']);
}
$entrada = json_decode($corpoBruto, true);
if (!is_array($entrada)) {
    responder(400, ['ok' => false, 'mensagem' => 'Formato de requisição inválido.']);
}

$tokenCsrf = isset($entrada['csrf']) && is_string($entrada['csrf']) ? $entrada['csrf'] : null;
if (!sessao_validar_csrf($tokenCsrf)) {
    responder(403, ['ok' => false, 'mensagem' => 'Sessão expirada ou token inválido. Atualize a página e tente novamente.']);
}

$acao = is_string($entrada['acao'] ?? null) ? trim($entrada['acao']) : '';

if ($acao === 'logout') {
    sessao_encerrar();
    sessao_iniciar();
    responder(200, [
        'ok' => true,
        'autenticado' => false,
        'usuario' => null,
        'csrf' => sessao_csrf(),
        'mensagem' => 'Você saiu da sua conta.',
    ]);
}

if (!banco_configurado()) {
    responder(503, [
        'ok' => false,
        'indisponivel' => true,
        'mensagem' => 'Os recursos de conta exigem conexão com o banco de dados, indisponível neste ambiente.',
    ]);
}

try {
    $db = conectar();
    $servico = new AutenticacaoServico(new UsuarioRepositorio($db));
    $favRepo = new FavoritoRepositorio($db);
    $locais = is_array($entrada['favoritos_locais'] ?? null) ? $entrada['favoritos_locais'] : [];

    if ($acao === 'cadastro') {
        $res = $servico->cadastrar($entrada);
        if ($res['status'] !== 201) {
            responder($res['status'], $res['corpo']);
        }
        $usuario = $res['usuario'];
        sessao_autenticar($usuario['id'], $usuario['papel'], (int) ($res['sessao_versao'] ?? 1));
        $favoritos = $favRepo->mesclar($usuario['id'], $locais);
        responder(201, [
            'ok' => true,
            'autenticado' => true,
            'usuario' => $usuario,
            'favoritos' => $favoritos,
            'csrf' => sessao_csrf(),
            'mensagem' => 'Conta criada com sucesso.',
        ]);
    }

    if ($acao === 'login') {
        $chaveIp = 'ip:' . ip_requisicao();
        $emailNorm = is_string($entrada['email'] ?? null) ? strtolower(trim($entrada['email'])) : '';
        $chaveConta = 'conta:' . $emailNorm . ':' . ip_requisicao();
        if (login_limite_excedido($chaveIp, 15, 900) || ($emailNorm !== '' && login_limite_excedido($chaveConta, 6, 900))) {
            responder(429, ['ok' => false, 'mensagem' => 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.']);
        }

        $res = $servico->autenticar($entrada);
        if ($res['status'] !== 200) {
            login_registrar_falha($chaveIp);
            if ($emailNorm !== '') {
                login_registrar_falha($chaveConta);
            }
            responder($res['status'], $res['corpo']);
        }

        login_limpar_falhas($chaveConta);
        $usuario = $res['usuario'];
        sessao_autenticar($usuario['id'], $usuario['papel'], (int) ($res['sessao_versao'] ?? 1));
        $favoritos = $favRepo->mesclar($usuario['id'], $locais);
        responder(200, [
            'ok' => true,
            'autenticado' => true,
            'usuario' => $usuario,
            'favoritos' => $favoritos,
            'csrf' => sessao_csrf(),
            'mensagem' => 'Login realizado com sucesso.',
        ]);
    }

    $usuarioAtivo = sessao_validar_usuario($db);
    if ($usuarioAtivo === null) {
        responder(401, ['ok' => false, 'sessao_expirada' => true, 'csrf' => sessao_csrf(), 'mensagem' => 'Sessão expirada ou encerrada. Entre novamente para continuar.']);
    }
    $usuarioId = (int) $usuarioAtivo['id'];

    if ($acao === 'perfil') {
        $res = $servico->atualizarPerfil($usuarioId, $entrada);
        if ($res['status'] !== 200) {
            responder($res['status'], $res['corpo']);
        }
        responder(200, [
            'ok' => true,
            'usuario' => $res['usuario'],
            'mensagem' => 'Dados do perfil atualizados.',
        ]);
    }

    if ($acao === 'senha') {
        $res = $servico->alterarSenha($usuarioId, $entrada);
        if ($res['status'] !== 200) {
            responder($res['status'], $res['corpo']);
        }
        sessao_regenerar((int) ($res['sessao_versao'] ?? 1));
        responder(200, [
            'ok' => true,
            'csrf' => sessao_csrf(),
            'mensagem' => $res['corpo']['mensagem'],
        ]);
    }

    if ($acao === 'excluir_conta') {
        $res = $servico->excluirConta($usuarioId, $entrada);
        if ($res['status'] !== 200) {
            responder($res['status'], $res['corpo']);
        }
        sessao_encerrar();
        sessao_iniciar();
        responder(200, [
            'ok' => true,
            'conta_excluida' => true,
            'autenticado' => false,
            'usuario' => null,
            'csrf' => sessao_csrf(),
            'mensagem' => $res['corpo']['mensagem'],
        ]);
    }

    responder(400, ['ok' => false, 'mensagem' => 'Ação inválida.']);
} catch (Throwable $erro) {
    error_log('Falha no endpoint de conta: ' . $erro->getCode());
    responder(503, [
        'ok' => false,
        'indisponivel' => true,
        'mensagem' => 'O serviço de conta está temporariamente indisponível. Tente novamente mais tarde.',
    ]);
}
