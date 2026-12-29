<?php
declare(strict_types=1);

/**
 * Testes de concorrência real no banco nexo_test:
 * 1. Múltiplos pedidos simultâneos disputando a última unidade em estoque.
 * 2. Reenvio simultâneo do mesmo pedido com mesma chave de idempotência.
 * 3. Cancelamento simultâneo do mesmo pedido garantindo restituição única.
 */
require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../banco/importar.php';
require_once __DIR__ . '/../src/servicos/EnderecoServico.php';
require_once __DIR__ . '/../src/servicos/PedidoServico.php';
require_once __DIR__ . '/../src/servicos/AdminServico.php';

$appEnv = strtolower(trim((string) getenv('APP_ENV')));
$dbNameEnv = trim((string) getenv('DB_NAME'));
if ($appEnv !== 'test' || $dbNameEnv !== 'nexo_test') {
    fwrite(STDERR, "FALHA: Execute apenas com APP_ENV=test e DB_NAME=nexo_test.\n");
    exit(1);
}

$modoWorker = $argv[1] ?? '';
if ($modoWorker === '--worker-pedido') {
    $usuarioId = (int) ($argv[2] ?? 0);
    $enderecoId = (int) ($argv[3] ?? 0);
    $produtoId = (int) ($argv[4] ?? 0);
    $chave = (string) ($argv[5] ?? '');
    $barreira = (float) ($argv[6] ?? 0);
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
        echo json_encode([
            'status' => $res['status'],
            'ok' => $res['corpo']['ok'] ?? false,
            'duplicado' => $res['corpo']['duplicado'] ?? false,
            'pedido_id' => $res['corpo']['pedido']['id'] ?? null,
        ]);
    } catch (Throwable $erro) {
        echo json_encode(['status' => 500, 'ok' => false, 'code' => $erro->getCode()]);
    }
    exit(0);
}

if ($modoWorker === '--worker-cancelar') {
    $pedidoId = (int) ($argv[2] ?? 0);
    $barreira = (float) ($argv[3] ?? 0);
    while (microtime(true) < $barreira) {
        usleep(5000);
    }
    $db = conectar();
    $adm = new AdminServico(new AdminRepositorio($db), new UsuarioRepositorio($db));
    try {
        $res = $adm->atualizarStatusPedido(['id' => $pedidoId, 'status' => 'cancelado']);
        echo json_encode([
            'status' => $res['status'],
            'restituido' => $res['corpo']['estoque_restituido_agora'] ?? false,
        ]);
    } catch (Throwable $erro) {
        echo json_encode(['status' => 500, 'code' => $erro->getCode()]);
    }
    exit(0);
}

function executar_workers(array $comandos): array
{
    $procs = [];
    $pipesLista = [];
    foreach ($comandos as $idx => $cmd) {
        $proc = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        if (!is_resource($proc)) {
            throw new RuntimeException('Não foi possível iniciar processo worker.');
        }
        $procs[$idx] = $proc;
        $pipesLista[$idx] = $pipes;
    }
    $resultados = [];
    foreach ($procs as $idx => $proc) {
        $out = stream_get_contents($pipesLista[$idx][1]);
        $err = stream_get_contents($pipesLista[$idx][2]);
        fclose($pipesLista[$idx][1]);
        fclose($pipesLista[$idx][2]);
        proc_close($proc);
        $dec = json_decode((string) $out, true);
        if (!is_array($dec)) {
            throw new RuntimeException("Worker $idx sem JSON válido: $out $err");
        }
        $resultados[] = $dec;
    }
    return $resultados;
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
        ':desc' => 'Produto para testes concorrentes', ':img' => 'ssd', ':centavos' => 19900,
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

    // Cenário 1: 3 pedidos simultâneos (chaves distintas) para estoque = 1
    $barreira1 = microtime(true) + 1.0;
    $cmds1 = [];
    for ($i = 1; $i <= 3; $i++) {
        $chave = 'conc_est_' . bin2hex(random_bytes(5)) . "_$i";
        $cmds1[] = [PHP_BINARY, __FILE__, '--worker-pedido', (string) $uid, (string) $endId, (string) $produtoId, $chave, sprintf('%.4f', $barreira1)];
    }
    $res1 = executar_workers($cmds1);
    $aprov1 = array_values(array_filter($res1, static fn (array $r): bool => $r['status'] === 201));
    $conf1 = count(array_filter($res1, static fn (array $r): bool => $r['status'] === 409));
    $est1 = (int) $db->query("SELECT estoque FROM produtos WHERE id = $produtoId")->fetchColumn();
    if (count($aprov1) !== 1 || $conf1 !== 2 || $est1 !== 0) {
        fwrite(STDERR, 'FALHA CENÁRIO 1: ' . json_encode($res1) . " est=$est1\n");
        exit(1);
    }
    $pedidoCriadoId = (int) $aprov1[0]['pedido_id'];
    echo "1. Estoque concorrente (3 processos para 1 un.): 1x201, 2x409, estoque=0 OK\n";

    // Cenário 2: Cancelamento simultâneo do mesmo pedido (3 admins -> restituição única para 1)
    $barreira2 = microtime(true) + 1.0;
    $cmds2 = [];
    for ($i = 1; $i <= 3; $i++) {
        $cmds2[] = [PHP_BINARY, __FILE__, '--worker-cancelar', (string) $pedidoCriadoId, sprintf('%.4f', $barreira2)];
    }
    $res2 = executar_workers($cmds2);
    $cancOk = count(array_filter($res2, static fn (array $r): bool => $r['status'] === 200 && $r['restituido'] === true));
    $cancRej = count(array_filter($res2, static fn (array $r): bool => $r['status'] === 422));
    $est2 = (int) $db->query("SELECT estoque FROM produtos WHERE id = $produtoId")->fetchColumn();
    if ($cancOk !== 1 || $cancRej !== 2 || $est2 !== 1) {
        fwrite(STDERR, 'FALHA CENÁRIO 2: ' . json_encode($res2) . " est=$est2\n");
        exit(1);
    }
    echo "2. Cancelamento simultâneo (3 processos): 1x200 com restituição única, 2x422, estoque=1 OK\n";

    // Cenário 3: Reenvio simultâneo do MESMO pedido com a MESMA chave de idempotência (estoque = 1)
    $chaveUnica = 'conc_idemp_' . bin2hex(random_bytes(6));
    $barreira3 = microtime(true) + 1.0;
    $cmds3 = [];
    for ($i = 1; $i <= 3; $i++) {
        $cmds3[] = [PHP_BINARY, __FILE__, '--worker-pedido', (string) $uid, (string) $endId, (string) $produtoId, $chaveUnica, sprintf('%.4f', $barreira3)];
    }
    $res3 = executar_workers($cmds3);
    $criados3 = count(array_filter($res3, static fn (array $r): bool => $r['status'] === 201 && $r['duplicado'] === false));
    $dups3 = count(array_filter($res3, static fn (array $r): bool => $r['status'] === 200 && $r['duplicado'] === true));
    $idsUnicos = array_values(array_unique(array_map(static fn (array $r) => $r['pedido_id'], $res3)));
    $est3 = (int) $db->query("SELECT estoque FROM produtos WHERE id = $produtoId")->fetchColumn();
    $qtdPedidosChave = (int) $db->query("SELECT COUNT(*) FROM pedidos WHERE chave_idempotencia = '$chaveUnica'")->fetchColumn();
    if ($criados3 !== 1 || $dups3 !== 2 || count($idsUnicos) !== 1 || $est3 !== 0 || $qtdPedidosChave !== 1) {
        fwrite(STDERR, 'FALHA CENÁRIO 3: ' . json_encode($res3) . " est=$est3 qtd=$qtdPedidosChave\n");
        exit(1);
    }
    echo "3. Reenvio simultâneo com mesma chave (3 processos): 1x201, 2x200 duplicado, 1 pedido, estoque=0 OK\n";
} finally {
    $limpar($db);
}
