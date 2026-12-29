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

function sessao_reauth_ttl(): int
{
    $bruto = getenv('ADMIN_REAUTH_TTL');
    if ($bruto !== false && is_numeric(trim($bruto))) {
        $val = (int) trim($bruto);
        if ($val >= 10 && $val <= 3600) {
            return $val;
        }
    }
    return 300; // 5 min padrão para ações administrativas sensíveis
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

function sessao_registrar_reauth(): void
{
    sessao_iniciar();
    $_SESSION['reauth_em'] = time();
    $_SESSION['ultima_atividade'] = time();
}

function sessao_reauth_recente(?int $ttl = null): bool
{
    sessao_iniciar();
    $quando = $_SESSION['reauth_em'] ?? 0;
    if (!is_int($quando) || $quando <= 0) {
        return false;
    }
    $limite = $ttl ?? sessao_reauth_ttl();
    return (time() - $quando) <= $limite;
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
    require_once __DIR__ . '/repositorios/UsuarioRepositorio.php';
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
