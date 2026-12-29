<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../banco/importar.php';
require_once __DIR__ . '/../src/servicos/ProdutoServico.php';
require_once __DIR__ . '/../src/servicos/ContatoServico.php';

function exigir(bool $condicao, string $mensagem): void
{
    if (!$condicao) {
        fwrite(STDERR, "FALHA: $mensagem\n");
        exit(1);
    }
}

$appEnv = strtolower(trim((string) getenv('APP_ENV')));
$dbNameEnv = trim((string) getenv('DB_NAME'));
exigir($appEnv === 'test', 'Defina APP_ENV=test para executar testes/banco.php.');
exigir($dbNameEnv === 'nexo_test', 'testes/banco.php só pode ser executado com DB_NAME=nexo_test.');

$db = conectar();
$bancoAtual = (string) $db->query('SELECT DATABASE()')->fetchColumn();
exigir($bancoAtual === 'nexo_test', "Conexão ativa não aponta para nexo_test (atual: $bancoAtual).");

$ipTeste = '198.51.100.10';
$ipTesteHash = hash('sha256', $ipTeste);

function limpar_dados_teste(PDO $db, string $ipTesteHash): void
{
    $db->prepare('DELETE FROM contatos WHERE ip_hash = :h')->execute([':h' => $ipTesteHash]);
    $db->prepare('DELETE FROM pedidos WHERE codigo = :c')->execute([':c' => 'PED-TESTE-0001']);
    $db->prepare('DELETE FROM usuarios WHERE email = :e')->execute([':e' => 'cliente.teste@exemplo.invalid']);
}

// 1. Criação das 8 tabelas e motor InnoDB / utf8mb4
aplicar_schema($db);
$tabelasEsperadas = [
    'categorias',
    'contatos',
    'enderecos',
    'favoritos',
    'itens_pedido',
    'pedidos',
    'produtos',
    'usuarios',
];
$tabelas = $db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
sort($tabelas);
exigir($tabelas === $tabelasEsperadas, 'Tabelas criadas não conferem: ' . implode(', ', $tabelas));

$statusTabelas = $db->query('SHOW TABLE STATUS')->fetchAll();
foreach ($statusTabelas as $info) {
    if (in_array($info['Name'], $tabelasEsperadas, true)) {
        exigir(strtoupper((string) $info['Engine']) === 'INNODB', 'Tabela não é InnoDB: ' . $info['Name']);
        exigir(str_starts_with((string) $info['Collation'], 'utf8mb4'), 'Tabela não usa utf8mb4: ' . $info['Name']);
    }
}
echo "1. Tabelas (8/8 InnoDB + utf8mb4) OK\n";

limpar_dados_teste($db, $ipTesteHash);

try {
    // 2. Importação dos 50 produtos e 4 categorias
    importar_catalogo($db);
    $totalCategorias = (int) $db->query('SELECT COUNT(*) FROM categorias')->fetchColumn();
    $totalProdutos = (int) $db->query('SELECT COUNT(*) FROM produtos')->fetchColumn();
    exigir($totalCategorias === 4, "Esperava 4 categorias, obteve $totalCategorias");
    exigir($totalProdutos === 50, "Esperava 50 produtos, obteve $totalProdutos");
    echo "2. Importação inicial (4 categorias, 50 produtos) OK\n";

    // 3. Reexecução idempotente sem sobrescrever alteração administrativa
    $db->exec('UPDATE produtos SET centavos = 99990, estoque = 15 WHERE id = 1');
    $segunda = importar_catalogo($db);
    exigir($segunda['produtos_inseridos'] === 0, 'Reexecução não deveria inserir produtos duplicados');
    exigir($segunda['produtos_preservados'] === 50, 'Reexecução deveria preservar os 50 produtos');
    $editado = $db->query('SELECT centavos, estoque FROM produtos WHERE id = 1')->fetch();
    exigir((int) $editado['centavos'] === 99990 && (int) $editado['estoque'] === 15, 'Reimportação sobrescreveu alteração administrativa');
    $db->exec('UPDATE produtos SET centavos = 28990, estoque = 3 WHERE id = 1');
    echo "3. Reexecução idempotente e preservação administrativa OK\n";

    // 4. Correspondência exata entre produtos.json e banco
    $jsonEsperado = json_decode(file_get_contents(__DIR__ . '/../public/produtos.json'), true, 512, JSON_THROW_ON_ERROR);
    $servicoProduto = new ProdutoServico(new ProdutoRepositorio($db));
    exigir($servicoProduto->listarCatalogo() === $jsonEsperado, 'Catálogo do banco diverge de public/produtos.json');
    echo "4. Correspondência exata JSON === Banco (50 produtos) OK\n";

    // 5. Transações (rollback atômico)
    $db->beginTransaction();
    $db->prepare('INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (:n, :e, :s, :p)')
        ->execute([':n' => 'Rollback Teste', ':e' => 'rollback.teste@exemplo.invalid', ':s' => password_hash('Tmp#2026', PASSWORD_DEFAULT), ':p' => 'cliente']);
    $db->rollBack();
    $existeRollback = (int) $db->query("SELECT COUNT(*) FROM usuarios WHERE email = 'rollback.teste@exemplo.invalid'")->fetchColumn();
    exigir($existeRollback === 0, 'Transação com rollback não desfez inserção');
    echo "5. Transações (rollback atômico) OK\n";

    // 6. Integridade referencial (chaves estrangeiras) e password_hash
    $falhouFk = false;
    try {
        $db->exec("INSERT INTO produtos (id, categoria_id, nome, descricao, imagem, centavos, estoque) VALUES (999, 9999, 'Teste', 'Teste', 'fone', 1000, 1)");
    } catch (PDOException $e) {
        $falhouFk = str_starts_with((string) $e->getCode(), '23');
    }
    exigir($falhouFk, 'FK de produtos.categoria_id não bloqueou categoria inexistente');

    $senhaHash = password_hash('SenhaFicticia#2026', PASSWORD_DEFAULT);
    exigir(password_verify('SenhaFicticia#2026', $senhaHash), 'password_verify falhou');

    $db->prepare('INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (:n, :e, :s, :p)')
        ->execute([':n' => 'Cliente Teste', ':e' => 'cliente.teste@exemplo.invalid', ':s' => $senhaHash, ':p' => 'cliente']);
    $usuarioId = (int) $db->lastInsertId();

    $db->prepare('INSERT INTO enderecos (usuario_id, rotulo, cep, logradouro, numero, bairro, cidade, uf, principal)
                  VALUES (:u, :r, :cep, :l, :num, :b, :c, :uf, 1)')
        ->execute([':u' => $usuarioId, ':r' => 'Casa', ':cep' => '90010000', ':l' => 'Rua Exemplo', ':num' => '100', ':b' => 'Centro', ':c' => 'Porto Alegre', ':uf' => 'RS']);
    $enderecoId = (int) $db->lastInsertId();

    $db->prepare('INSERT INTO favoritos (usuario_id, produto_id) VALUES (:u, 2)')->execute([':u' => $usuarioId]);
    $db->prepare('INSERT INTO pedidos (codigo, usuario_id, endereco_id, status, total_centavos) VALUES (:c, :u, :e, :s, :t)')
        ->execute([':c' => 'PED-TESTE-0001', ':u' => $usuarioId, ':e' => $enderecoId, ':s' => 'simulado', ':t' => 49980]);
    $pedidoId = (int) $db->lastInsertId();

    $db->prepare('INSERT INTO itens_pedido (pedido_id, produto_id, quantidade, preco_unitario_centavos) VALUES (:p, 2, 2, 24990)')
        ->execute([':p' => $pedidoId]);

    $db->prepare('DELETE FROM usuarios WHERE id = :u')->execute([':u' => $usuarioId]);
    $restouEnd = (int) $db->query("SELECT COUNT(*) FROM enderecos WHERE usuario_id = $usuarioId")->fetchColumn();
    $restouFav = (int) $db->query("SELECT COUNT(*) FROM favoritos WHERE usuario_id = $usuarioId")->fetchColumn();
    $pedidoOrfao = $db->query("SELECT usuario_id, endereco_id, total_centavos FROM pedidos WHERE id = $pedidoId")->fetch();
    exigir($restouEnd === 0 && $restouFav === 0, 'Cascade de endereços/favoritos falhou');
    exigir($pedidoOrfao['usuario_id'] === null && $pedidoOrfao['endereco_id'] === null && (int) $pedidoOrfao['total_centavos'] === 49980, 'SET NULL do histórico de pedido falhou');
    $db->prepare('DELETE FROM pedidos WHERE id = :p')->execute([':p' => $pedidoId]);
    echo "6. Integridade referencial (FKs, CASCADE, SET NULL, password_hash) OK\n";

    // 7. Persistência de contatos, validação 422, duplicidade 409, rate-limit 429 e 503 sem banco
    $servicoContato = new ContatoServico(new ContatoRepositorio($db));

    $invalido = $servicoContato->processar([
        'nome' => 'A',
        'email' => 'invalido',
        'assunto' => "Teste\r\nInjecao",
        'mensagem' => 'curta',
    ], $ipTeste);
    exigir($invalido['status'] === 422 && count($invalido['corpo']['erros']) === 4, 'Validação deveria rejeitar 4 campos');

    $valido = $servicoContato->processar([
        'nome' => 'Pessoa Fictícia',
        'email' => 'teste1@exemplo.invalid',
        'assunto' => 'Dúvida sobre catálogo',
        'mensagem' => 'Mensagem fictícia enviada pelo teste automatizado do banco.',
    ], $ipTeste);
    exigir($valido['status'] === 201 && $valido['corpo']['ok'] === true && str_starts_with($valido['corpo']['protocolo'], 'NEXO-'), 'Registro de contato falhou');

    $duplicado = $servicoContato->processar([
        'nome' => 'Pessoa Fictícia',
        'email' => 'teste1@exemplo.invalid',
        'assunto' => 'Dúvida sobre catálogo',
        'mensagem' => 'Mensagem fictícia enviada pelo teste automatizado do banco.',
    ], $ipTeste);
    exigir($duplicado['status'] === 409 && ($duplicado['corpo']['duplicado'] ?? false) === true, 'Proteção contra duplicidade falhou');

    for ($i = 2; $i <= 5; $i++) {
        $r = $servicoContato->processar([
            'nome' => 'Pessoa Fictícia',
            'email' => "teste{$i}@exemplo.invalid",
            'assunto' => "Assunto distinto $i",
            'mensagem' => "Mensagem fictícia distinta número $i para testar limite de envios.",
        ], $ipTeste);
        exigir($r['status'] === 201, "Envio $i deveria ser aceito (status {$r['status']})");
    }
    $bloqueadoRate = $servicoContato->processar([
        'nome' => 'Pessoa Fictícia',
        'email' => 'teste6@exemplo.invalid',
        'assunto' => 'Sexto assunto',
        'mensagem' => 'Sexta mensagem consecutiva que deve receber bloqueio 429.',
    ], $ipTeste);
    exigir($bloqueadoRate['status'] === 429, "Limite de requisições deveria retornar 429, obteve {$bloqueadoRate['status']}");

    $semBanco = (new ContatoServico(null))->processar([
        'nome' => 'Pessoa Fictícia',
        'email' => 'sem.banco@exemplo.invalid',
        'assunto' => 'Teste sem banco',
        'mensagem' => 'Mensagem válida para validar indisponibilidade controlada.',
    ], '198.51.100.20');
    exigir($semBanco['status'] === 503 && ($semBanco['corpo']['indisponivel'] ?? false) === true, 'Modo sem banco deveria retornar 503');
    echo "7. Contatos (201, 422, 409, 429, 503) OK\n";
} finally {
    limpar_dados_teste($db, $ipTesteHash);
}
