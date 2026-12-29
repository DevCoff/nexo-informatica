<?php
declare(strict_types=1);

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
