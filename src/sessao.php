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
    $remote = trim((string) ($_SERVER['REMOTE_ADDR'] ?? ''));
    if ($remote !== '' && ip_proxy_confiavel($remote)) {
        $proto = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        return $proto === 'https';
    }
    return false;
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

function ip_valido(string $ip): bool
{
    return filter_var($ip, FILTER_VALIDATE_IP) !== false;
}

function ip_em_cidr(string $ip, string $cidr): bool
{
    if (!str_contains($cidr, '/')) {
        return ip_valido($ip) && ip_valido($cidr) && inet_pton($ip) === inet_pton($cidr);
    }
    [$rede, $prefixoStr] = explode('/', $cidr, 2);
    if (!ip_valido($ip) || !ip_valido($rede) || !ctype_digit($prefixoStr)) {
        return false;
    }
    $binIp = inet_pton($ip);
    $binRede = inet_pton($rede);
    if ($binIp === false || $binRede === false || strlen($binIp) !== strlen($binRede)) {
        return false;
    }
    $maxBits = strlen($binIp) * 8;
    $bits = (int) $prefixoStr;
    if ($bits < 0 || $bits > $maxBits) {
        return false;
    }
    $bytesCompletos = intdiv($bits, 8);
    $bitsRestantes = $bits % 8;
    if ($bytesCompletos > 0 && substr($binIp, 0, $bytesCompletos) !== substr($binRede, 0, $bytesCompletos)) {
        return false;
    }
    if ($bitsRestantes > 0) {
        $mascara = (0xFF << (8 - $bitsRestantes)) & 0xFF;
        if ((ord($binIp[$bytesCompletos]) & $mascara) !== (ord($binRede[$bytesCompletos]) & $mascara)) {
            return false;
        }
    }
    return true;
}

function ip_privado_ou_local(string $ip): bool
{
    if (!ip_valido($ip)) {
        return false;
    }
    return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;
}

function ip_proxy_confiavel(string $remoteAddr): bool
{
    if (!ip_valido($remoteAddr)) {
        return false;
    }
    $config = getenv('TRUSTED_PROXIES');
    if ($config === false || trim($config) === '') {
        // No Render (atrás de Cloudflare/LB interno), REMOTE_ADDR é privado; fora dele, não confia em cabeçalhos encaminhados por padrão.
        return getenv('RENDER') !== false && ip_privado_ou_local($remoteAddr);
    }
    $limpo = strtolower(trim($config));
    if ($limpo === 'none' || $limpo === 'false' || $limpo === '0') {
        return false;
    }
    foreach (explode(',', $limpo) as $regra) {
        $regra = trim($regra);
        if ($regra === '') {
            continue;
        }
        if ($regra === 'private' && ip_privado_ou_local($remoteAddr)) {
            return true;
        }
        if (ip_em_cidr($remoteAddr, $regra)) {
            return true;
        }
    }
    return false;
}

function ip_proxy_hops_configurados(): int
{
    $bruto = getenv('TRUSTED_PROXY_HOPS');
    if ($bruto !== false && is_numeric(trim($bruto))) {
        $val = (int) trim($bruto);
        if ($val >= 1 && $val <= 10) {
            return $val;
        }
    }
    return 0;
}

/**
 * Identifica o IP do cliente sem confiar indiscriminadamente em cabeçalhos enviados pelo cliente.
 * Utiliza exclusivamente X-Forwarded-For (documentado oficialmente pelo Render em
 * render.com/articles/how-render-handles-ddos-attacks) e somente quando REMOTE_ADDR pertence
 * a um proxy confiável configurado (TRUSTED_PROXIES ou ambiente Render).
 * Não prioriza cabeçalhos não garantidos pela documentação do provedor (como True-Client-IP/CF-Connecting-IP).
 */
function ip_requisicao(?array $server = null): string
{
    $srv = $server ?? $_SERVER;
    $remote = trim((string) ($srv['REMOTE_ADDR'] ?? ''));

    if ($remote !== '' && ip_proxy_confiavel($remote)) {
        $xff = trim((string) ($srv['HTTP_X_FORWARDED_FOR'] ?? ''));
        if ($xff !== '') {
            $partes = array_values(array_filter(array_map('trim', explode(',', $xff)), static fn (string $v): bool => ip_valido($v)));
            if ($partes !== []) {
                // Remove saltos finais pertencentes aos próprios proxies confiáveis (ex.: load balancer privado)
                while (count($partes) > 1 && ip_proxy_confiavel($partes[count($partes) - 1])) {
                    array_pop($partes);
                }
                // Quando a quantidade de camadas de proxy de borda é conhecida (ex.: TRUSTED_PROXY_HOPS=2 para Cloudflare + LB),
                // seleciona da direita para a esquerda evitando spoofing de cabeçalhos inseridos pelo cliente.
                $hops = ip_proxy_hops_configurados();
                if ($hops > 0) {
                    $idx = max(0, count($partes) - $hops);
                    return $partes[$idx];
                }
                // Sem contagem explícita de saltos: retorna o IP mais à direita fora da lista de proxies confiáveis.
                return $partes[count($partes) - 1];
            }
        }
    }

    return ip_valido($remote) ? $remote : 'desconhecido';
}

function login_limite_excedido(string $chave, int $maxTentativas = 8, int $janelaSegundos = 900): bool
{
    return login_espera_restante_janela($chave, $maxTentativas, $janelaSegundos) > 0;
}

function login_espera_restante_janela(string $chave, int $maxTentativas = 15, int $janelaSegundos = 900): int
{
    $arquivo = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_login_' . hash('sha256', $chave) . '.json';
    if (!is_file($arquivo)) {
        return 0;
    }
    $dados = json_decode((string) file_get_contents($arquivo), true);
    if (!is_array($dados)) {
        return 0;
    }
    $agora = time();
    $recentes = array_values(array_filter($dados, static fn ($ts): bool => is_int($ts) && ($agora - $ts) <= $janelaSegundos));
    if (count($recentes) < $maxTentativas) {
        return 0;
    }
    sort($recentes);
    $expiraEm = $recentes[0] + $janelaSegundos;
    return max(1, $expiraEm - $agora);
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

/**
 * Proteção independente por conta com atraso progressivo (nunca bloqueia permanentemente).
 * Falhas 1..3: 0s; 4: 2s; 5: 4s; 6: 8s; 7: 15s; 8: 30s; 9+: 60s. Decai após 15 min sem novas falhas.
 */
function login_atraso_progressivo_segundos(int $falhas): int
{
    $tabela = [0, 0, 0, 0, 2, 4, 8, 15, 30, 60];
    if ($falhas <= 0) {
        return 0;
    }
    return $falhas >= count($tabela) ? 60 : $tabela[$falhas];
}

function login_espera_restante_conta(string $emailNorm, ?int $agora = null): int
{
    if ($emailNorm === '') {
        return 0;
    }
    $arquivo = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_conta_backoff_' . hash('sha256', $emailNorm) . '.json';
    if (!is_file($arquivo)) {
        return 0;
    }
    $dados = json_decode((string) file_get_contents($arquivo), true);
    if (!is_array($dados)) {
        return 0;
    }
    $t = $agora ?? time();
    $ultima = (int) ($dados['ultima_falha'] ?? 0);
    if ($ultima <= 0 || ($t - $ultima) > 900) {
        return 0;
    }
    $bloquearAte = (int) ($dados['bloquear_ate'] ?? 0);
    return max(0, $bloquearAte - $t);
}

function login_registrar_falha_conta(string $emailNorm, ?int $agora = null): int
{
    if ($emailNorm === '') {
        return 0;
    }
    $arquivo = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_conta_backoff_' . hash('sha256', $emailNorm) . '.json';
    $t = $agora ?? time();
    $dados = is_file($arquivo) ? json_decode((string) file_get_contents($arquivo), true) : null;
    $falhas = 0;
    if (is_array($dados) && ($t - (int) ($dados['ultima_falha'] ?? 0)) <= 900) {
        $falhas = (int) ($dados['falhas'] ?? 0);
    }
    $falhas++;
    $atraso = login_atraso_progressivo_segundos($falhas);
    $novo = [
        'falhas' => $falhas,
        'ultima_falha' => $t,
        'bloquear_ate' => $t + $atraso,
    ];
    @file_put_contents($arquivo, json_encode($novo), LOCK_EX);
    return $atraso;
}

function login_limpar_falhas_conta(string $emailNorm): void
{
    if ($emailNorm === '') {
        return;
    }
    $arquivo = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_conta_backoff_' . hash('sha256', $emailNorm) . '.json';
    if (is_file($arquivo)) {
        @unlink($arquivo);
    }
}
