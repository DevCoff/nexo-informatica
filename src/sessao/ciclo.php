<?php
declare(strict_types=1);

function sessao_limite_inatividade(string $papel): int
{
    $envNome = $papel === 'admin' ? 'SESSION_IDLE_ADMIN' : 'SESSION_IDLE_CLIENTE';
    $padrao = $papel === 'admin' ? 900 : 3600; // 15 min admin / 60 min cliente
    $bruto = getenv($envNome);
    if ($bruto !== false && is_numeric(trim($bruto))) {
        $val = (int) trim($bruto);
        if ($val >= 5 && $val <= 86400) {
            return $val;
        }
    }
    return $padrao;
}

function sessao_iniciar(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('nexo_sessao');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => ambiente_seguro_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function sessao_usuario_id(): ?int
{
    sessao_iniciar();
    $id = $_SESSION['usuario_id'] ?? null;
    return is_int($id) && $id > 0 ? $id : null;
}

function sessao_autenticar(int $usuarioId, string $papel = 'cliente', int $sessaoVersao = 1): void
{
    sessao_iniciar();
    session_regenerate_id(true);
    $agora = time();
    $_SESSION['usuario_id'] = $usuarioId;
    $_SESSION['papel'] = $papel;
    $_SESSION['sessao_versao'] = max(1, $sessaoVersao);
    $_SESSION['ultima_atividade'] = $agora;
    $_SESSION['reauth_em'] = $agora;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

function sessao_regenerar(?int $novaVersao = null): void
{
    sessao_iniciar();
    session_regenerate_id(true);
    $agora = time();
    if ($novaVersao !== null && $novaVersao > 0) {
        $_SESSION['sessao_versao'] = $novaVersao;
    }
    $_SESSION['ultima_atividade'] = $agora;
    $_SESSION['reauth_em'] = $agora;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

function sessao_verificar_inatividade(?string $papelEfetivo = null): bool
{
    sessao_iniciar();
    if (sessao_usuario_id() === null) {
        return false;
    }
    $papel = $papelEfetivo ?? (is_string($_SESSION['papel'] ?? null) ? $_SESSION['papel'] : 'cliente');
    $limite = sessao_limite_inatividade($papel);
    $ultima = $_SESSION['ultima_atividade'] ?? null;
    $agora = time();
    if (is_int($ultima) && ($agora - $ultima) > $limite) {
        sessao_encerrar();
        sessao_iniciar();
        return false;
    }
    $_SESSION['ultima_atividade'] = $agora;
    $_SESSION['papel'] = $papel;
    return true;
}

/**
 * Valida sessão ativa no servidor: existência, conta ativa, expiração por inatividade e versão da sessão.
 */
function sessao_validar_usuario(PDO $db): ?array
{
    require_once __DIR__ . '/../repositorios/UsuarioRepositorio.php';
    $usuarioId = sessao_usuario_id();
    if ($usuarioId === null) {
        return null;
    }

    $repo = new UsuarioRepositorio($db);
    $usuario = $repo->buscarPorId($usuarioId);
    if ($usuario === null || (int) $usuario['ativo'] !== 1) {
        sessao_encerrar();
        sessao_iniciar();
        return null;
    }

    if (!sessao_verificar_inatividade($usuario['papel'])) {
        return null;
    }

    $versaoSessao = (int) ($_SESSION['sessao_versao'] ?? 1);
    $versaoBanco = (int) ($usuario['sessao_versao'] ?? 1);
    if ($versaoSessao !== $versaoBanco) {
        sessao_encerrar();
        sessao_iniciar();
        return null;
    }

    return $usuario;
}

function sessao_encerrar(): void
{
    sessao_iniciar();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'] ?: '/',
            'domain' => $params['domain'] ?: '',
            'secure' => (bool) $params['secure'],
            'httponly' => (bool) $params['httponly'],
            'samesite' => $params['samesite'] ?: 'Lax',
        ]);
    }
    session_destroy();
}
