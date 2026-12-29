<?php
declare(strict_types=1);

/**
 * Teste de concorrência real na compra da última unidade em estoque (nexo_test).
 * Executa múltiplos processos PHP simultâneos disputando 1 unidade disponível.
 */
require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../banco/importar.php';
require_once __DIR__ . '/../src/servicos/EnderecoServico.php';
require_once __DIR__ . '/../src/servicos/PedidoServico.php';

$appEnv = strtolower(trim((string) getenv('APP_ENV')));
$dbNameEnv = trim((string) getenv('DB_NAME'));
if ($appEnv !== 'test' || $dbNameEnv !== 'nexo_test') {
    fwrite(STDERR, "FALHA: Execute apenas com APP_ENV=test e DB_NAME=nexo_test.\n");
    exit(1);
}

// Modo worker: tenta comprar a última unidade
if (in_array('--worker', $argv, true)) {
    $usuarioId = (int) ($argv[2] ?? 0);
    $enderecoId = (int) ($argv[3] ?? 0);
    $produtoId = (int) ($argv[4] ?? 0);
    $chave = (string) ($argv[5] ?? '');
    $barreira = (float) ($argv[6] ?? 0);

    // Sincroniza disparo dos workers no mesmo instante
    while (microtime(true) < $barreira) {
        usleep(5000);
    }

    $db = conectar();
    $srv = new PedidoServico(new PedidoRepositorio($db), new EnderecoRepositorio($db));
    try {
        $res = $srv->criar($usuarioId, [
            'endereco_id' => $enderecoId,
            'metodo_pagamento' => 'pix',
            'resultado_simulacao' => 'aprovado',
            'confirmado' => true,
            'chave_idempotencia' => $chave,
            'itens' => [['produto_id' => $produtoId, 'quantidade' => 1]],
        ]);
        echo json_encode(['status' => $res['status'], 'ok' => $res['corpo']['ok'] ?? false]);
    } catch (Throwable $erro) {
        echo json_encode(['status' => 500, 'ok' => false, 'code' => $erro->getCode()]);
    }
    exit(0);
}

$db = conectar();
if ((string) $db->query('SELECT DATABASE()')->fetchColumn() !== 'nexo_test') {
    fwrite(STDERR, "FALHA: Banco ativo não é nexo_test.\n");
    exit(1);
}
aplicar_schema($db);

$email = 'concorrencia.teste@exemplo.invalid';
$produtoId = 9999;

$limpar = static function (PDO $db) use ($email, $produtoId): void {
    $db->prepare('DELETE FROM pedidos WHERE usuario_id IN (SELECT id FROM usuarios WHERE email = :e)')->execute([':e' => $email]);
    $db->prepare('DELETE FROM produtos WHERE id = :id')->execute([':id' => $produtoId]);
    $db->prepare('DELETE FROM usuarios WHERE email = :e')->execute([':e' => $email]);
};

$limpar($db);

try {
    $catId = (int) $db->query('SELECT id FROM categorias ORDER BY id ASC LIMIT 1')->fetchColumn();
    $db->prepare(
        'INSERT INTO produtos (id, categoria_id, nome, descricao, imagem, centavos, estoque, ativo)
         VALUES (:id, :cat, :nome, :desc, :img, :centavos, 1, 1)'
    )->execute([
        ':id' => $produtoId, ':cat' => $catId, ':nome' => 'Item Concorrência',
        ':desc' => 'Última unidade para teste concorrente', ':img' => 'ssd', ':centavos' => 19900,
    ]);

    $hash = password_hash('SenhaConcorrenciaNexo!2026', PASSWORD_DEFAULT);
    $db->prepare("INSERT INTO usuarios (nome, email, senha_hash, papel, ativo) VALUES ('Cliente Concorrencia', :e, :h, 'cliente', 1)")
        ->execute([':e' => $email, ':h' => $hash]);
    $uid = (int) $db->lastInsertId();

    $endSrv = new EnderecoServico(new EnderecoRepositorio($db));
    $endId = $endSrv->criar($uid, [
        'rotulo' => 'Casa', 'cep' => '90010000', 'logradouro' => 'Rua Concorrencia', 'numero' => '10',
        'bairro' => 'Centro', 'cidade' => 'Porto Alegre', 'uf' => 'RS', 'principal' => true,
    ])['corpo']['endereco']['id'];

    $barreira = microtime(true) + 1.2;
    $procs = [];
    $pipesLista = [];
    $workers = 3;
    for ($i = 1; $i <= $workers; $i++) {
        $chave = 'conc_' . bin2hex(random_bytes(6)) . "_$i";
        $cmd = [PHP_BINARY, __FILE__, '--worker', (string) $uid, (string) $endId, (string) $produtoId, $chave, sprintf('%.4f', $barreira)];
        $proc = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        if (!is_resource($proc)) {
            throw new RuntimeException('Não foi possível iniciar processo worker.');
        }
        $procs[$i] = $proc;
        $pipesLista[$i] = $pipes;
    }

    $resultados = [];
    for ($i = 1; $i <= $workers; $i++) {
        $out = stream_get_contents($pipesLista[$i][1]);
        $err = stream_get_contents($pipesLista[$i][2]);
        fclose($pipesLista[$i][1]);
        fclose($pipesLista[$i][2]);
        proc_close($procs[$i]);
        $dec = json_decode((string) $out, true);
        if (!is_array($dec)) {
            throw new RuntimeException("Worker $i sem resposta JSON válida: $out $err");
        }
        $resultados[] = $dec;
    }

    $aprovados = count(array_filter($resultados, static fn (array $r): bool => $r['status'] === 201));
    $conflitos = count(array_filter($resultados, static fn (array $r): bool => $r['status'] === 409));
    $estoqueFinal = (int) $db->query("SELECT estoque FROM produtos WHERE id = $produtoId")->fetchColumn();
    $qtdPedidos = (int) $db->query("SELECT COUNT(*) FROM pedidos WHERE usuario_id = $uid")->fetchColumn();

    if ($aprovados !== 1 || $conflitos !== ($workers - 1) || $estoqueFinal !== 0 || $qtdPedidos !== 1) {
        fwrite(STDERR, "FALHA CONCORRÊNCIA: aprovados=$aprovados conflitos=$conflitos estoque=$estoqueFinal pedidos=$qtdPedidos\n");
        exit(1);
    }

    echo "Concorrência real ($workers processos disputando 1 unidade): 1 aprovado (201), " . ($workers - 1) . " bloqueados (409), estoque final=0 OK\n";
} finally {
    $limpar($db);
}
