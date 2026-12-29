<?php
declare(strict_types=1);

require_once __DIR__ . '/conexao.php';

function admin_comprimento(string $texto): int
{
    return function_exists('mb_strlen') ? mb_strlen($texto, 'UTF-8') : strlen($texto);
}

function criar_admin(PDO $db, string $nome, string $email, string $senha): array
{
    $nome = trim($nome);
    $email = strtolower(trim($email));

    if (admin_comprimento($nome) < 2 || admin_comprimento($nome) > 120) {
        throw new InvalidArgumentException('Nome deve ter entre 2 e 120 caracteres.');
    }
    if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false || admin_comprimento($email) > 160) {
        throw new InvalidArgumentException('E-mail inválido.');
    }
    if (admin_comprimento($senha) < 12 || admin_comprimento($senha) > 128 || trim($senha) === '') {
        throw new InvalidArgumentException('Senha deve ter entre 12 e 128 caracteres.');
    }

    $existente = $db->prepare('SELECT id FROM usuarios WHERE email = :email LIMIT 1');
    $existente->execute([':email' => $email]);
    if ($existente->fetch() !== false) {
        throw new RuntimeException('Já existe um usuário com este e-mail. Use o comando "promover".');
    }

    $hash = password_hash($senha, PASSWORD_DEFAULT);
    $stmt = $db->prepare(
        "INSERT INTO usuarios (nome, email, senha_hash, papel, ativo)
         VALUES (:nome, :email, :senha_hash, 'admin', 1)"
    );
    $stmt->execute([':nome' => $nome, ':email' => $email, ':senha_hash' => $hash]);

    return [
        'id' => (int) $db->lastInsertId(),
        'nome' => $nome,
        'email' => $email,
        'papel' => 'admin',
    ];
}

function promover_admin(PDO $db, string $email): array
{
    $email = strtolower(trim($email));
    if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        throw new InvalidArgumentException('E-mail inválido.');
    }

    $stmt = $db->prepare('SELECT id, nome, email, papel, ativo FROM usuarios WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $usuario = $stmt->fetch();
    if ($usuario === false) {
        throw new RuntimeException('Usuário não encontrado para promoção.');
    }

    $upd = $db->prepare("UPDATE usuarios SET papel = 'admin', ativo = 1 WHERE id = :id");
    $upd->execute([':id' => (int) $usuario['id']]);

    return [
        'id' => (int) $usuario['id'],
        'nome' => (string) $usuario['nome'],
        'email' => (string) $usuario['email'],
        'papel' => 'admin',
    ];
}

function ler_opcoes_cli(array $args): array
{
    $opcoes = [];
    $total = count($args);
    for ($i = 2; $i < $total; $i++) {
        $arg = $args[$i];
        if (!str_starts_with($arg, '--')) {
            continue;
        }
        $semPrefixo = substr($arg, 2);
        if (str_contains($semPrefixo, '=')) {
            [$chave, $valor] = explode('=', $semPrefixo, 2);
            $opcoes[trim($chave)] = $valor;
        } elseif ($i + 1 < $total && !str_starts_with($args[$i + 1], '--')) {
            $opcoes[trim($semPrefixo)] = $args[++$i];
        }
    }
    return $opcoes;
}

if (PHP_SAPI === 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $comando = $argv[1] ?? '';
    $opcoes = ler_opcoes_cli($argv);
    $email = is_string($opcoes['email'] ?? null) ? $opcoes['email'] : '';

    try {
        if ($comando === 'promover') {
            $res = promover_admin(conectar(), $email);
            echo "Administrador promovido: #{$res['id']} ({$res['email']})\n";
            exit(0);
        }

        if ($comando === 'criar') {
            $nome = is_string($opcoes['nome'] ?? null) ? $opcoes['nome'] : '';
            $senha = getenv('ADMIN_PASSWORD');
            if ($senha === false || $senha === '') {
                fwrite(STDOUT, 'Senha do administrador (minimo 12 caracteres): ');
                $lida = fgets(STDIN);
                $senha = $lida !== false ? rtrim($lida, "\r\n") : '';
            }
            $res = criar_admin(conectar(), $nome, $email, (string) $senha);
            echo "Administrador criado: #{$res['id']} ({$res['email']})\n";
            exit(0);
        }

        fwrite(STDERR, "Uso:\n  php banco/admin.php criar --nome=\"Nome\" --email=\"admin@exemplo.invalid\"\n  php banco/admin.php promover --email=\"admin@exemplo.invalid\"\n");
        exit(1);
    } catch (Throwable $erro) {
        fwrite(STDERR, 'Erro: ' . $erro->getMessage() . "\n");
        exit(1);
    }
}
