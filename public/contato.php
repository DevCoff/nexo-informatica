<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    http_response_code(405);
    echo json_encode(['ok' => false, 'mensagem' => 'Método não permitido.'], JSON_UNESCAPED_UNICODE);
    exit;
}

function comprimento(string $texto): int
{
    return function_exists('mb_strlen') ? mb_strlen($texto, 'UTF-8') : strlen($texto);
}

function utf8_valido(string $texto): bool
{
    return function_exists('mb_check_encoding') ? mb_check_encoding($texto, 'UTF-8') : preg_match('//u', $texto) === 1;
}

function contem_controle(string $texto, bool $permitirQuebra = false): bool
{
    $padrao = $permitirQuebra ? '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/' : '/[\x00-\x1F\x7F]/';
    return preg_match($padrao, $texto) === 1;
}

function validar_contato(array $entrada): array
{
    $limites = [
        'nome' => [2, 80],
        'email' => [5, 120],
        'assunto' => [3, 100],
        'mensagem' => [10, 1000],
    ];
    $dados = [];
    $erros = [];

    foreach ($limites as $campo => [$min, $max]) {
        $bruto = $entrada[$campo] ?? '';
        if (!is_string($bruto) || !utf8_valido($bruto)) {
            $erros[$campo] = 'Entrada inválida.';
            continue;
        }
        $valor = trim($bruto);
        $dados[$campo] = $valor;
        $tam = comprimento($valor);

        if ($tam === 0) {
            $erros[$campo] = 'Este campo é obrigatório.';
            continue;
        }
        if (contem_controle($valor, $campo === 'mensagem')) {
            $erros[$campo] = 'O texto contém caracteres não permitidos.';
            continue;
        }
        if ($tam < $min) {
            $erros[$campo] = "Informe pelo menos $min caracteres.";
            continue;
        }
        if ($tam > $max) {
            $erros[$campo] = "Use no máximo $max caracteres.";
            continue;
        }
    }

    if (!isset($erros['email']) && filter_var($dados['email'], FILTER_VALIDATE_EMAIL) === false) {
        $erros['email'] = 'Informe um endereço de e-mail válido.';
    }

    return [$dados, $erros];
}

$tipo = $_SERVER['CONTENT_TYPE'] ?? '';
$entrada = null;

if (stripos($tipo, 'application/json') !== false) {
    $corpo = file_get_contents('php://input', false, null, 0, 16385);
    if ($corpo === false || strlen($corpo) > 16384) {
        http_response_code(413);
        echo json_encode(['ok' => false, 'mensagem' => 'A requisição excede o tamanho permitido.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $decodificado = json_decode($corpo, true);
    if (!is_array($decodificado)) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'mensagem' => 'Formato de requisição inválido.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $entrada = $decodificado;
} else {
    $entrada = $_POST;
}

[$dados, $erros] = validar_contato($entrada);

if ($erros !== []) {
    http_response_code(422);
    echo json_encode([
        'ok' => false,
        'mensagem' => 'Revise os campos destacados antes de tentar novamente.',
        'erros' => $erros,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// Ponto de integração futura com banco de dados ou serviço de e-mail.
http_response_code(503);
echo json_encode([
    'ok' => false,
    'indisponivel' => true,
    'mensagem' => 'Os dados foram validados, mas o envio real de mensagens ainda está indisponível nesta etapa porque nenhum serviço de entrega foi configurado.',
], JSON_UNESCAPED_UNICODE);
