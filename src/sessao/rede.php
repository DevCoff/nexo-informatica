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
