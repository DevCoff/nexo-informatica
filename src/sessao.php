<?php
declare(strict_types=1);

/**
 * Ponto de entrada de sessão e segurança HTTP da Nexo Informática.
 * Preserva integralmente o contrato público das funções globais, delegando cada responsabilidade
 * aos módulos especializados em src/sessao/.
 */
require_once __DIR__ . '/sessao/rede.php';
require_once __DIR__ . '/sessao/ciclo.php';
require_once __DIR__ . '/sessao/csrf.php';
require_once __DIR__ . '/sessao/autorizacao.php';
require_once __DIR__ . '/sessao/limite_login.php';
