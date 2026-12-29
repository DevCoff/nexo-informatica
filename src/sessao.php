<?php
declare(strict_types=1);

function ambiente_seguro_https(): bool
{
    if (strtolower(trim((string) getenv('APP_ENV'))) === 'production') {
        return true;
    }
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    $proto = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
    return $proto === 'https';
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

function sessao_csrf(): string
{
    sessao_iniciar();
    if (empty($_SESSION['csrf']) || !is_string($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function sessao_validar_csrf(?string $token = null): bool
{
    sessao_iniciar();
    $esperado = $_SESSION['csrf'] ?? '';
    $recebido = $token ?? (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    return is_string($esperado) && $esperado !== '' && is_string($recebido) && hash_equals($esperado, $recebido);
}

function sessao_usuario_id(): ?int
{
    sessao_iniciar();
    $id = $_SESSION['usuario_id'] ?? null;
    return is_int($id) && $id > 0 ? $id : null;
}

function sessao_autenticar(int $usuarioId): void
{
    sessao_iniciar();
    session_regenerate_id(true);
    $_SESSION['usuario_id'] = $usuarioId;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

function sessao_regenerar(): void
{
    sessao_iniciar();
    session_regenerate_id(true);
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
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

function ip_requisicao(): string
{
    $ip = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? ($_SERVER['REMOTE_ADDR'] ?? '');
    if (str_contains($ip, ',')) {
        $ip = trim(explode(',', $ip)[0]);
    }
    return trim($ip) !== '' ? trim($ip) : 'desconhecido';
}

function login_limite_excedido(string $chave, int $maxTentativas = 8, int $janelaSegundos = 900): bool
{
    $arquivo = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_login_' . hash('sha256', $chave) . '.json';
    if (!is_file($arquivo)) {
        return false;
    }
    $dados = json_decode((string) file_get_contents($arquivo), true);
    if (!is_array($dados)) {
        return false;
    }
    $agora = time();
    $recentes = array_filter($dados, static fn ($ts): bool => is_int($ts) && ($agora - $ts) <= $janelaSegundos);
    return count($recentes) >= $maxTentativas;
}

function login_registrar_falha(string $chave, int $janelaSegundos = 900): void
{
    $arquivo = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_login_' . hash('sha256', $chave) . '.json';
    $agora = time();
    $atual = is_file($arquivo) ? json_decode((string) file_get_contents($arquivo), true) : [];
    $recentes = is_array($atual)
        ? array_values(array_filter($atual, static fn ($ts): bool => is_int($ts) && ($agora - $ts) <= $janelaSegundos))
        : [];
    $recentes[] = $agora;
    @file_put_contents($arquivo, json_encode($recentes), LOCK_EX);
}

function login_limpar_falhas(string $chave): void
{
    $arquivo = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_login_' . hash('sha256', $chave) . '.json';
    if (is_file($arquivo)) {
        @unlink($arquivo);
    }
}
