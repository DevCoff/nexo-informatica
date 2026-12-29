<?php
declare(strict_types=1);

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
