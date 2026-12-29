<?php
declare(strict_types=1);

/**
 * Testes de caracterização de src/sessao.php (sem dependência de banco de dados).
 * Valida sessão, cookies, CSRF, reautenticação admin, proxies confiáveis e rate limiting.
 */

ob_start();
$dirSessao = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'nexo_test_sessao_' . bin2hex(random_bytes(6));
mkdir($dirSessao, 0700, true);
session_save_path($dirSessao);

require_once __DIR__ . '/../src/sessao.php';

function exigir_sessao(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FALHA [sessao]: $msg\n");
        exit(1);
    }
}

$chavesTmp = [];

try {
    // 1. HTTPS e ambiente seguro
    putenv('APP_ENV=test');
    putenv('TRUSTED_PROXIES=none');
    putenv('RENDER');
    $_SERVER['HTTPS'] = 'off';
    $_SERVER['REMOTE_ADDR'] = '198.51.100.10';
    $_SERVER['HTTP_X_FORWARDED_PROTO'] = 'https';
    exigir_sessao(ambiente_seguro_https() === false, 'Não deve confiar em X-Forwarded-Proto de IP não confiável');

    putenv('TRUSTED_PROXIES=10.0.0.0/8');
    $_SERVER['REMOTE_ADDR'] = '10.1.2.3';
    exigir_sessao(ambiente_seguro_https() === true, 'Deve reconhecer HTTPS via X-Forwarded-Proto de proxy confiável');

    $_SERVER['HTTP_X_FORWARDED_PROTO'] = 'http';
    exigir_sessao(ambiente_seguro_https() === false, 'X-Forwarded-Proto http não deve retornar true');

    $_SERVER['HTTPS'] = 'on';
    exigir_sessao(ambiente_seguro_https() === true, 'HTTPS=on deve retornar true');
    $_SERVER['HTTPS'] = 'off';

    putenv('APP_ENV=production');
    exigir_sessao(ambiente_seguro_https() === true, 'APP_ENV=production deve exigir HTTPS/cookie Secure');
    putenv('APP_ENV=test');

    // 2. Timeouts configuráveis e limites
    putenv('SESSION_IDLE_ADMIN');
    putenv('SESSION_IDLE_CLIENTE');
    putenv('ADMIN_REAUTH_TTL');
    exigir_sessao(sessao_limite_inatividade('admin') === 900, 'Timeout padrão admin deve ser 900s');
    exigir_sessao(sessao_limite_inatividade('cliente') === 3600, 'Timeout padrão cliente deve ser 3600s');
    exigir_sessao(sessao_reauth_ttl() === 300, 'TTL padrão reauth admin deve ser 300s');

    putenv('SESSION_IDLE_ADMIN=120');
    putenv('SESSION_IDLE_CLIENTE=1800');
    putenv('ADMIN_REAUTH_TTL=60');
    exigir_sessao(sessao_limite_inatividade('admin') === 120, 'Timeout admin configurável');
    exigir_sessao(sessao_limite_inatividade('cliente') === 1800, 'Timeout cliente configurável');
    exigir_sessao(sessao_reauth_ttl() === 60, 'TTL reauth configurável');

    putenv('SESSION_IDLE_ADMIN=2');
    putenv('ADMIN_REAUTH_TTL=99999');
    exigir_sessao(sessao_limite_inatividade('admin') === 900, 'Timeout abaixo do mínimo deve usar padrão');
    exigir_sessao(sessao_reauth_ttl() === 300, 'TTL reauth acima do máximo deve usar padrão');
    putenv('SESSION_IDLE_ADMIN');
    putenv('SESSION_IDLE_CLIENTE');
    putenv('ADMIN_REAUTH_TTL');

    // 3. Ciclo de vida da sessão, cookies, CSRF e reautenticação
    sessao_iniciar();
    $cookieParams = session_get_cookie_params();
    exigir_sessao(session_name() === 'nexo_sessao', 'Nome da sessão deve ser nexo_sessao');
    exigir_sessao($cookieParams['httponly'] === true, 'Cookie deve ser HttpOnly');
    exigir_sessao($cookieParams['samesite'] === 'Lax', 'Cookie deve ser SameSite=Lax');
    exigir_sessao($cookieParams['lifetime'] === 0, 'Cookie deve ser de sessão (lifetime=0)');
    exigir_sessao(sessao_usuario_id() === null, 'Sessão inicial deve estar anônima');

    $csrf1 = sessao_csrf();
    exigir_sessao(strlen($csrf1) === 64 && ctype_xdigit($csrf1), 'CSRF deve ser hex de 64 caracteres');
    exigir_sessao(sessao_validar_csrf($csrf1) === true, 'CSRF exato deve validar');
    exigir_sessao(sessao_validar_csrf('invalido') === false, 'CSRF inválido deve falhar');
    $_SERVER['HTTP_X_CSRF_TOKEN'] = $csrf1;
    exigir_sessao(sessao_validar_csrf() === true, 'CSRF via cabeçalho X-CSRF-Token deve validar');
    unset($_SERVER['HTTP_X_CSRF_TOKEN']);

    $sidAntes = session_id();
    sessao_autenticar(42, 'admin', 3);
    exigir_sessao(session_id() !== $sidAntes, 'sessao_autenticar deve regenerar session_id');
    exigir_sessao(sessao_usuario_id() === 42, 'sessao_usuario_id deve retornar 42');
    exigir_sessao($_SESSION['papel'] === 'admin', 'Papel na sessão deve ser admin');
    exigir_sessao($_SESSION['sessao_versao'] === 3, 'Versão da sessão deve ser 3');
    $csrf2 = sessao_csrf();
    exigir_sessao($csrf2 !== $csrf1, 'sessao_autenticar deve rotacionar CSRF');
    exigir_sessao(sessao_reauth_recente() === true, 'Reauth deve estar recente logo após login');

    // Reauth expirada vs renovada
    $_SESSION['reauth_em'] = time() - 400;
    exigir_sessao(sessao_reauth_recente() === false, 'Reauth expirada deve retornar false');
    sessao_registrar_reauth();
    exigir_sessao(sessao_reauth_recente() === true, 'sessao_registrar_reauth deve renovar janela');

    // Regeneração de sessão (ex.: após troca de senha)
    $sidMid = session_id();
    sessao_regenerar(4);
    exigir_sessao(session_id() !== $sidMid, 'sessao_regenerar deve gerar novo session_id');
    exigir_sessao($_SESSION['sessao_versao'] === 4, 'sessao_regenerar deve atualizar sessao_versao');
    exigir_sessao(sessao_csrf() !== $csrf2, 'sessao_regenerar deve rotacionar CSRF');

    // Expiração por inatividade
    exigir_sessao(sessao_verificar_inatividade('admin') === true, 'Sessão ativa dentro do limite deve passar');
    $_SESSION['ultima_atividade'] = time() - 905;
    exigir_sessao(sessao_verificar_inatividade('admin') === false, 'Sessão expirada por inatividade deve falhar');
    exigir_sessao(sessao_usuario_id() === null, 'Expiração deve encerrar sessão');

    // Encerramento explícito
    sessao_autenticar(7, 'cliente', 1);
    exigir_sessao(sessao_usuario_id() === 7, 'Sessão cliente autenticada');
    sessao_encerrar();
    sessao_iniciar();
    exigir_sessao(sessao_usuario_id() === null, 'sessao_encerrar deve limpar usuário da sessão');

    // 4. Rede, CIDR e proxies confiáveis (anti-spoofing)
    exigir_sessao(ip_valido('203.0.113.5') === true && ip_valido('2001:db8::1') === true, 'IPs válidos IPv4/IPv6');
    exigir_sessao(ip_valido('nao-ip') === false, 'IP inválido deve falhar');
    exigir_sessao(ip_em_cidr('10.20.30.40', '10.0.0.0/8') === true, 'IPv4 dentro do CIDR');
    exigir_sessao(ip_em_cidr('192.168.1.1', '10.0.0.0/8') === false, 'IPv4 fora do CIDR');
    exigir_sessao(ip_em_cidr('2001:db8:abcd::1', '2001:db8::/32') === true, 'IPv6 dentro do CIDR');
    exigir_sessao(ip_privado_ou_local('127.0.0.1') === true && ip_privado_ou_local('10.0.0.5') === true, 'IPs privados/locais');
    exigir_sessao(ip_privado_ou_local('203.0.113.10') === false, 'IP público não é privado');

    putenv('TRUSTED_PROXIES=none');
    putenv('TRUSTED_PROXY_HOPS');
    putenv('RENDER');
    exigir_sessao(
        ip_requisicao([
            'REMOTE_ADDR' => '198.51.100.20',
            'HTTP_X_FORWARDED_FOR' => '1.2.3.4',
            'HTTP_CF_CONNECTING_IP' => '5.6.7.8',
            'HTTP_TRUE_CLIENT_IP' => '9.9.9.9',
        ]) === '198.51.100.20',
        'Sem proxy confiável deve ignorar XFF/CF-Connecting-IP/True-Client-IP'
    );

    putenv('TRUSTED_PROXIES=10.0.0.0/8');
    exigir_sessao(
        ip_requisicao([
            'REMOTE_ADDR' => '10.0.0.1',
            'HTTP_X_FORWARDED_FOR' => '1.1.1.1, 203.0.113.77, 10.0.0.2',
            'HTTP_CF_CONNECTING_IP' => '5.6.7.8',
        ]) === '203.0.113.77',
        'Com proxy confiável deve descartar proxies à direita e escolher IP real em XFF'
    );

    putenv('TRUSTED_PROXY_HOPS=2');
    exigir_sessao(
        ip_requisicao([
            'REMOTE_ADDR' => '10.0.0.1',
            'HTTP_X_FORWARDED_FOR' => '9.9.9.9, 203.0.113.88, 198.51.100.99',
        ]) === '203.0.113.88',
        'TRUSTED_PROXY_HOPS=2 deve selecionar da direita para a esquerda evitando spoofing à esquerda'
    );

    putenv('TRUSTED_PROXIES');
    putenv('TRUSTED_PROXY_HOPS');
    putenv('RENDER=true');
    exigir_sessao(ip_proxy_confiavel('10.2.3.4') === true, 'No Render, REMOTE_ADDR privado é proxy confiável');
    exigir_sessao(ip_proxy_confiavel('198.51.100.5') === false, 'No Render, REMOTE_ADDR público não é proxy confiável');
    putenv('RENDER');

    // 5. Limitação de login por IP e backoff progressivo por conta
    $chaveIp = 'teste_ip_' . bin2hex(random_bytes(8));
    $chavesTmp[] = ['ip', $chaveIp];
    exigir_sessao(login_limite_excedido($chaveIp, 3, 60) === false, 'IP sem falhas não deve estar limitado');
    login_registrar_falha($chaveIp, 60);
    login_registrar_falha($chaveIp, 60);
    exigir_sessao(login_limite_excedido($chaveIp, 3, 60) === false, 'Abaixo do limite não deve bloquear');
    login_registrar_falha($chaveIp, 60);
    exigir_sessao(login_limite_excedido($chaveIp, 3, 60) === true, 'Ao atingir limite deve bloquear');
    exigir_sessao(login_espera_restante_janela($chaveIp, 3, 60) >= 1, 'Deve informar espera restante');
    login_limpar_falhas($chaveIp);
    exigir_sessao(login_limite_excedido($chaveIp, 3, 60) === false, 'Limpeza deve remover bloqueio de IP');

    $emailConta = 'caract_' . bin2hex(random_bytes(6)) . '@exemplo.invalid';
    $chavesTmp[] = ['conta', $emailConta];
    $baseT = 1_800_000_000;
    exigir_sessao(login_atraso_progressivo_segundos(0) === 0 && login_atraso_progressivo_segundos(3) === 0, 'Falhas 0..3 sem atraso');
    exigir_sessao(login_atraso_progressivo_segundos(4) === 2 && login_atraso_progressivo_segundos(9) === 60 && login_atraso_progressivo_segundos(99) === 60, 'Curva de backoff progressivo até 60s');

    exigir_sessao(login_registrar_falha_conta($emailConta, $baseT) === 0, '1ª falha: 0s');
    exigir_sessao(login_registrar_falha_conta($emailConta, $baseT + 1) === 0, '2ª falha: 0s');
    exigir_sessao(login_registrar_falha_conta($emailConta, $baseT + 2) === 0, '3ª falha: 0s');
    exigir_sessao(login_registrar_falha_conta($emailConta, $baseT + 3) === 2, '4ª falha: 2s');
    exigir_sessao(login_espera_restante_conta($emailConta, $baseT + 4) === 1, 'Espera restante precisa ser 1s');
    exigir_sessao(login_espera_restante_conta($emailConta, $baseT + 5) === 0, 'Após janela de atraso deve liberar');
    exigir_sessao(login_espera_restante_conta($emailConta, $baseT + 950) === 0, 'Decaimento após 900s sem falhas');
    login_limpar_falhas_conta($emailConta);
    exigir_sessao(login_espera_restante_conta($emailConta, $baseT + 4) === 0, 'Limpeza de conta deve zerar espera');

    // 6. Isolamento do backoff de reautenticação administrativa por chave dedicada
    $chaveReauth = 'admin_reauth:' . random_int(100000, 999999);
    $chavesTmp[] = ['conta', $chaveReauth];
    for ($i = 0; $i < 3; $i++) {
        exigir_sessao(login_registrar_falha_conta($chaveReauth, $baseT + $i) === 0, 'Reauth falhas 1..3 sem atraso');
    }
    exigir_sessao(login_registrar_falha_conta($chaveReauth, $baseT + 3) === 2, '4ª falha de reauth ativa backoff de 2s');
    exigir_sessao(login_espera_restante_conta($chaveReauth, $baseT + 4) === 1, 'Reauth bloqueada durante janela de backoff');
    exigir_sessao(login_espera_restante_conta($emailConta, $baseT + 4) === 0, 'Backoff de reauth não afeta chave de login');
    login_limpar_falhas_conta($chaveReauth);
    exigir_sessao(login_espera_restante_conta($chaveReauth, $baseT + 4) === 0, 'Sucesso na reauth limpa backoff');

    echo "testes/sessao.php OK (HTTPS, timeouts, ciclo de sessão, CSRF, reauth, proxies/CIDR e rate limiting)\n";
} finally {
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    foreach ($chavesTmp as [$tipo, $chave]) {
        if ($tipo === 'ip') {
            login_limpar_falhas($chave);
        } else {
            login_limpar_falhas_conta($chave);
        }
    }
    foreach (glob($dirSessao . DIRECTORY_SEPARATOR . '*') ?: [] as $f) {
        @unlink($f);
    }
    @rmdir($dirSessao);
    ob_end_flush();
}
