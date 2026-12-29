<?php
declare(strict_types=1);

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
