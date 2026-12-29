<?php
declare(strict_types=1);

require_once __DIR__ . '/../banco/conexao.php';
require_once __DIR__ . '/../banco/importar.php';
require_once __DIR__ . '/../banco/admin.php';
require_once __DIR__ . '/../src/sessao.php';
require_once __DIR__ . '/../src/servicos/ProdutoServico.php';
require_once __DIR__ . '/../src/servicos/ContatoServico.php';
require_once __DIR__ . '/../src/servicos/AutenticacaoServico.php';
require_once __DIR__ . '/../src/servicos/AdminServico.php';
require_once __DIR__ . '/../src/servicos/EnderecoServico.php';
require_once __DIR__ . '/../src/servicos/PedidoServico.php';
require_once __DIR__ . '/../src/repositorios/FavoritoRepositorio.php';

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
    $db->prepare("DELETE FROM pedidos WHERE codigo = :c OR chave_idempotencia LIKE 'teste_idemp_%' OR usuario_id IN (SELECT id FROM usuarios WHERE email IN ('cliente.teste@exemplo.invalid', 'auth.a@exemplo.invalid', 'auth.b@exemplo.invalid', 'auth.a.novo@exemplo.invalid', 'admin.teste@exemplo.invalid'))")->execute([':c' => 'PED-TESTE-0001']);
    $db->prepare('DELETE FROM produtos WHERE id > 50')->execute();
    $db->prepare("DELETE FROM usuarios WHERE email IN ('cliente.teste@exemplo.invalid', 'auth.a@exemplo.invalid', 'auth.b@exemplo.invalid', 'auth.a.novo@exemplo.invalid', 'admin.teste@exemplo.invalid')")->execute();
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
    $jsonEsperado = json_decode((string) file_get_contents(localizar_catalogo_json()), true, 512, JSON_THROW_ON_ERROR);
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

    // 8. Autenticação, perfil, senha, favoritos persistentes e isolamento entre contas
    $auth = new AutenticacaoServico(new UsuarioRepositorio($db));
    $favRepo = new FavoritoRepositorio($db);

    $curta = $auth->cadastrar(['nome' => 'Ana', 'email' => 'auth.a@exemplo.invalid', 'senha' => 'curta123', 'confirmacao' => 'curta123']);
    exigir($curta['status'] === 422 && isset($curta['corpo']['erros']['senha']), 'Senha < 12 deveria ser rejeitada');

    $cadA = $auth->cadastrar([
        'nome' => 'Usuaria A',
        'email' => 'auth.a@exemplo.invalid',
        'senha' => 'frase segura com espacos 2026',
        'confirmacao' => 'frase segura com espacos 2026',
        'papel' => 'admin',
    ]);
    exigir($cadA['status'] === 201 && $cadA['usuario']['papel'] === 'cliente', 'Cadastro público deve criar exclusivamente cliente');
    $idA = $cadA['usuario']['id'];

    $dupEmail = $auth->cadastrar([
        'nome' => 'Outra',
        'email' => 'AUTH.A@exemplo.invalid',
        'senha' => 'outra frase segura 2026',
        'confirmacao' => 'outra frase segura 2026',
    ]);
    exigir($dupEmail['status'] === 409, 'E-mail duplicado deveria retornar 409');

    $loginErrado1 = $auth->autenticar(['email' => 'auth.a@exemplo.invalid', 'senha' => 'senha errada 123456']);
    $loginErrado2 = $auth->autenticar(['email' => 'naoexiste@exemplo.invalid', 'senha' => 'senha errada 123456']);
    exigir($loginErrado1['status'] === 401 && $loginErrado2['status'] === 401 && $loginErrado1['corpo']['mensagem'] === $loginErrado2['corpo']['mensagem'], 'Erros de login devem ser genéricos');

    $loginOk = $auth->autenticar(['email' => 'auth.a@exemplo.invalid', 'senha' => 'frase segura com espacos 2026']);
    exigir($loginOk['status'] === 200 && $loginOk['usuario']['id'] === $idA, 'Login válido falhou');

    $perf = $auth->atualizarPerfil($idA, ['nome' => 'Usuaria A Editada', 'email' => 'auth.a.novo@exemplo.invalid']);
    exigir($perf['status'] === 200 && $perf['usuario']['email'] === 'auth.a.novo@exemplo.invalid', 'Atualização de perfil falhou');

    $senhaErr = $auth->alterarSenha($idA, ['senha_atual' => 'errada', 'nova_senha' => 'nova frase segura 2026', 'confirmacao' => 'nova frase segura 2026']);
    exigir($senhaErr['status'] === 422, 'Alteração com senha atual incorreta deveria falhar');
    $senhaOk = $auth->alterarSenha($idA, ['senha_atual' => 'frase segura com espacos 2026', 'nova_senha' => 'nova frase segura 2026', 'confirmacao' => 'nova frase segura 2026']);
    exigir($senhaOk['status'] === 200, 'Alteração de senha válida falhou');
    exigir($auth->autenticar(['email' => 'auth.a.novo@exemplo.invalid', 'senha' => 'frase segura com espacos 2026'])['status'] === 401, 'Senha antiga ainda funcionava');
    exigir($auth->autenticar(['email' => 'auth.a.novo@exemplo.invalid', 'senha' => 'nova frase segura 2026'])['status'] === 200, 'Nova senha não funcionou');

    $cadB = $auth->cadastrar(['nome' => 'Usuario B', 'email' => 'auth.b@exemplo.invalid', 'senha' => 'segunda frase segura 2026', 'confirmacao' => 'segunda frase segura 2026']);
    exigir($cadB['status'] === 201, 'Cadastro B falhou');
    $idB = $cadB['usuario']['id'];

    $mescladosA = $favRepo->mesclar($idA, [1, 2, 2, 9999]);
    exigir($mescladosA === [1, 2], 'Mesclagem de favoritos A falhou');
    exigir($favRepo->listarIdsPorUsuario($idB) === [], 'Isolamento de favoritos entre A e B falhou');
    $favRepo->adicionar($idB, 3);
    exigir($favRepo->listarIdsPorUsuario($idA) === [1, 2] && $favRepo->listarIdsPorUsuario($idB) === [3], 'Isolamento após adição em B falhou');
    echo "8. Autenticação, perfil, senha e favoritos isolados OK\n";

    // 9. Painel administrativo: CLI, autorização, dashboard real e CRUD de produtos
    $adminCriado = criar_admin($db, 'Admin Ficticio', 'admin.teste@exemplo.invalid', 'senha admin segura 2026');
    exigir($adminCriado['papel'] === 'admin', 'CLI criar_admin deveria criar papel admin');

    $adminSrv = new AdminServico(new AdminRepositorio($db), new UsuarioRepositorio($db));
    exigir($adminSrv->autorizar(null)['status'] === 401, 'Visitante deveria receber 401 no admin');
    exigir($adminSrv->autorizar($idA)['status'] === 403, 'Cliente deveria receber 403 no admin');
    exigir($adminSrv->autorizar($adminCriado['id'])['status'] === 200, 'Admin ativo deveria receber 200');

    $dash = $adminSrv->dashboard();
    exigir($dash['metricas']['produtos_ativos'] === 50 && count($dash['categorias']) === 4 && count($dash['imagens']) === 16, 'Dashboard retornou métricas inconsistentes');

    $catId = $dash['categorias'][0]['id'];
    $negativo = $adminSrv->criarProduto([
        'nome' => 'Item Invalido', 'descricao' => 'Teste estoque negativo',
        'categoria_id' => $catId, 'imagem' => '../hack', 'centavos' => 0, 'estoque' => -2,
    ]);
    exigir($negativo['status'] === 422 && isset($negativo['corpo']['erros']['estoque'], $negativo['corpo']['erros']['centavos'], $negativo['corpo']['erros']['imagem']), 'Validação admin deveria bloquear estoque negativo, preço 0 e imagem inválida');

    $novoProd = $adminSrv->criarProduto([
        'nome' => 'Mouse Teste Admin', 'descricao' => 'Sem fio, 1000 DPI, USB',
        'categoria_id' => $catId, 'imagem' => 'mouse', 'centavos' => 15990, 'estoque' => 3, 'ativo' => 1,
    ]);
    exigir($novoProd['status'] === 201 && $novoProd['corpo']['produto']['id'] > 50, 'Cadastro admin de produto falhou');
    $novoId = $novoProd['corpo']['produto']['id'];

    $editProd = $adminSrv->editarProduto([
        'id' => $novoId, 'nome' => 'Mouse Teste Editado', 'descricao' => 'Sem fio, 2000 DPI, USB-C',
        'categoria_id' => $catId, 'imagem' => 'mouse', 'centavos' => 17990, 'estoque' => 0, 'ativo' => 1,
    ]);
    exigir($editProd['status'] === 200 && $editProd['corpo']['produto']['estoque'] === 0 && $editProd['corpo']['produto']['centavos'] === 17990, 'Edição admin de produto falhou');

    $desat = $adminSrv->alternarStatus(['id' => $novoId, 'ativo' => 0]);
    exigir($desat['status'] === 200 && $desat['corpo']['produto']['ativo'] === 0, 'Desativação de produto falhou');
    exigir(count($servicoProduto->listarCatalogo()) === 50, 'Produto inativo não deveria aparecer no catálogo público');

    $paginado = $adminSrv->listarProdutos(['q' => 'Mouse Teste Editado', 'status' => 'inativos', 'estoque' => 'zerado', 'pagina' => 1]);
    exigir($paginado['total'] === 1 && $paginado['itens'][0]['id'] === $novoId, 'Filtro/pesquisa/paginação admin falhou');
    echo "9. Painel admin (CLI, auth 401/403/200, dashboard, CRUD e filtros) OK\n";

    // 10. Painel admin — Clientes e Atendimento (Etapa 4B)
    $clientes = $adminSrv->listarClientes(['q' => 'auth.a.novo', 'situacao' => 'ativos', 'pagina' => 1]);
    exigir($clientes['total'] === 1 && $clientes['itens'][0]['id'] === $idA, 'Listagem/pesquisa de clientes falhou');
    exigir(!array_key_exists('senha_hash', $clientes['itens'][0]) && !array_key_exists('papel', $clientes['itens'][0]), 'Listagem de clientes expôs campos internos');
    $clientesInativos = $adminSrv->listarClientes(['situacao' => 'inativos', 'pagina' => 1]);
    foreach ($clientesInativos['itens'] as $ci) {
        exigir($ci['ativo'] === 0, 'Filtro de clientes inativos retornou ativo');
    }
    $pedidosCli = $adminSrv->listarPedidosCliente($idA);
    exigir($pedidosCli['status'] === 200 && is_array($pedidosCli['corpo']['pedidos']), 'Consulta de pedidos do cliente falhou');
    exigir($adminSrv->listarPedidosCliente($adminCriado['id'])['status'] === 404, 'Admin não deveria aparecer como cliente em listarPedidosCliente');

    $contatos = $adminSrv->listarContatos(['q' => $valido['corpo']['protocolo'], 'situacao' => 'recebido', 'pagina' => 1]);
    exigir($contatos['total'] === 1 && $contatos['itens'][0]['protocolo'] === $valido['corpo']['protocolo'], 'Pesquisa de contatos por protocolo falhou');
    exigir(!array_key_exists('ip_hash', $contatos['itens'][0]) && !array_key_exists('hash_envio', $contatos['itens'][0]), 'Listagem de contatos expôs hashes internos');
    $contatoId = $contatos['itens'][0]['id'];

    $pendentesAntes = $adminSrv->dashboard()['metricas']['mensagens_pendentes'];
    exigir($adminSrv->atualizarSituacaoContato(['id' => $contatoId, 'situacao' => 'invalida'])['status'] === 422, 'Situação inválida deveria retornar 422');
    $emAtend = $adminSrv->atualizarSituacaoContato(['id' => $contatoId, 'situacao' => 'em_atendimento']);
    exigir($emAtend['status'] === 200 && $emAtend['corpo']['contato']['situacao'] === 'em_atendimento', 'Atualização para em_atendimento falhou');
    exigir($emAtend['corpo']['metricas']['mensagens_pendentes'] === $pendentesAntes, 'em_atendimento deveria manter pendentes');

    $respCon = $adminSrv->atualizarSituacaoContato(['id' => $contatoId, 'situacao' => 'respondido']);
    exigir($respCon['status'] === 200 && $respCon['corpo']['metricas']['mensagens_pendentes'] === $pendentesAntes - 1, 'respondido deveria reduzir mensagens pendentes no dashboard');

    $arqCon = $adminSrv->atualizarSituacaoContato(['id' => $contatoId, 'situacao' => 'arquivado']);
    exigir($arqCon['status'] === 200 && $arqCon['corpo']['contato']['situacao'] === 'arquivado', 'Arquivamento de contato falhou');
    $filtradosArq = $adminSrv->listarContatos(['q' => $valido['corpo']['protocolo'], 'situacao' => 'arquivado']);
    exigir($filtradosArq['total'] === 1, 'Filtro por arquivado não encontrou mensagem arquivada');
    echo "10. Admin clientes e atendimento (pesquisa, filtros, situações e dashboard) OK\n";

    // 11. Endereços, checkout simulado, pedidos persistentes, histórico e cancelamento (Etapa 5)
    $endRepo = new EnderecoRepositorio($db);
    $endSrv = new EnderecoServico($endRepo);
    $pedSrv = new PedidoServico(new PedidoRepositorio($db), $endRepo);

    $endInvalido = $endSrv->criar($idA, ['rotulo' => 'A', 'cep' => '123', 'logradouro' => 'X', 'numero' => '', 'bairro' => '', 'cidade' => '', 'uf' => 'ZZ']);
    exigir($endInvalido['status'] === 422 && isset($endInvalido['corpo']['erros']['cep'], $endInvalido['corpo']['erros']['uf']), 'Validação de endereço inválido falhou');

    $endA = $endSrv->criar($idA, [
        'rotulo' => 'Casa', 'cep' => '90010-000', 'logradouro' => 'Rua das Flores', 'numero' => '120',
        'complemento' => 'Apto 302', 'bairro' => 'Centro', 'cidade' => 'Porto Alegre', 'uf' => 'RS', 'principal' => true,
    ]);
    exigir($endA['status'] === 201 && $endA['corpo']['endereco']['principal'] === 1, 'Cadastro de endereço falhou');
    $endAId = $endA['corpo']['endereco']['id'];

    // Isolamento de endereços entre contas
    exigir($endSrv->definirPrincipal($idB, ['id' => $endAId])['status'] === 404, 'Usuário B não deveria alterar endereço do Usuário A');
    $pedEndAlheio = $pedSrv->criar($idB, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'pix', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'chave_idempotencia' => 'teste_idemp_alheio_001',
        'itens' => [['produto_id' => $novoId, 'quantidade' => 1]],
    ]);
    exigir($pedEndAlheio['status'] === 422, 'Usuário B não deveria usar endereço do Usuário A no pedido');

    // Pedido sem chave de idempotência deve ser recusado com HTTP 422
    $pedSemChave = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'pix', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'itens' => [['produto_id' => $novoId, 'quantidade' => 1]],
    ]);
    exigir($pedSemChave['status'] === 422 && isset($pedSemChave['corpo']['erros']['chave_idempotencia']), 'Pedido sem chave_idempotencia deveria retornar 422');

    // Reativa produto de teste ($novoId) com preço 15000 centavos e estoque 4
    $adminSrv->editarProduto([
        'id' => $novoId, 'nome' => 'Mouse Teste Etapa5', 'descricao' => 'Sem fio, 2400 DPI, USB-C',
        'categoria_id' => $catId, 'imagem' => 'mouse', 'centavos' => 15000, 'estoque' => 4, 'ativo' => 1,
    ]);

    // Pedido aprovado com preço adulterado enviado pelo cliente (deve ser ignorado pelo servidor)
    $chave1 = 'teste_idemp_aprovado_001';
    $pedAprov = $pedSrv->criar($idA, [
        'endereco_id' => $endAId,
        'metodo_pagamento' => 'pix',
        'resultado_simulacao' => 'aprovado',
        'confirmado' => true,
        'chave_idempotencia' => $chave1,
        'total_centavos' => 1,
        'itens' => [['produto_id' => $novoId, 'quantidade' => 2, 'centavos' => 1, 'preco' => 1]],
    ]);
    exigir($pedAprov['status'] === 201 && $pedAprov['corpo']['aprovado'] === true, 'Pedido simulado aprovado falhou');
    $pedido1 = $pedAprov['corpo']['pedido'];
    exigir($pedido1['total_centavos'] === 30000 && $pedido1['itens'][0]['preco_unitario_centavos'] === 15000, 'Servidor deveria ignorar preço adulterado e calcular 30000 centavos');
    exigir($pedido1['status'] === 'confirmado' && $pedido1['estoque_baixado'] === 1, 'Status/estoque do pedido aprovado incorreto');
    exigir($adminRepoTeste = (new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 2, 'Estoque deveria cair de 4 para 2');

    // Reenvio duplicado com mesma chave_idempotencia e mesmo conteúdo -> HTTP 200
    $pedDup = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'pix', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'chave_idempotencia' => $chave1,
        'itens' => [['produto_id' => $novoId, 'quantidade' => 2]],
    ]);
    exigir($pedDup['status'] === 200 && $pedDup['corpo']['duplicado'] === true && $pedDup['corpo']['pedido']['id'] === $pedido1['id'], 'Proteção de idempotência falhou');
    exigir((new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 2, 'Reenvio duplicado não pode baixar estoque novamente');

    // Mesma chave_idempotencia com conteúdo diferente -> HTTP 409
    $pedConflito = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'cartao', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'chave_idempotencia' => $chave1,
        'itens' => [['produto_id' => $novoId, 'quantidade' => 1]],
    ]);
    exigir($pedConflito['status'] === 409 && ($pedConflito['corpo']['conflito_idempotencia'] ?? false) === true, 'Chave reutilizada com conteúdo diferente deveria retornar 409');
    exigir((new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 2, 'Conflito 409 não pode alterar estoque');

    // Produto desativado durante checkout -> HTTP 409 + rollback
    $adminSrv->alternarStatus(['id' => $novoId, 'ativo' => 0]);
    $pedDesativado = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'pix', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'chave_idempotencia' => 'teste_idemp_inativo_001',
        'itens' => [['produto_id' => $novoId, 'quantidade' => 1]],
    ]);
    exigir($pedDesativado['status'] === 409, 'Produto desativado durante checkout deveria retornar 409');
    $adminSrv->alternarStatus(['id' => $novoId, 'ativo' => 1]);

    // Alteração de preço durante checkout -> servidor calcula pelo preço atualizado do banco
    $adminSrv->editarProduto([
        'id' => $novoId, 'nome' => 'Mouse Teste Etapa5', 'descricao' => 'Sem fio, 2400 DPI, USB-C',
        'categoria_id' => $catId, 'imagem' => 'mouse', 'centavos' => 18500, 'estoque' => 2, 'ativo' => 1,
    ]);
    $pedPrecoNovo = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'pix', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'chave_idempotencia' => 'teste_idemp_preco_001',
        'itens' => [['produto_id' => $novoId, 'quantidade' => 1, 'centavos' => 15000]],
    ]);
    exigir($pedPrecoNovo['status'] === 201 && $pedPrecoNovo['corpo']['pedido']['total_centavos'] === 18500, 'Servidor deveria aplicar o preço atualizado (18500) durante checkout');
    $adminSrv->atualizarStatusPedido(['id' => $pedPrecoNovo['corpo']['pedido']['id'], 'status' => 'cancelado']);
    exigir((new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 2, 'Cancelamento do pedido de preço atualizado deveria recompor estoque para 2');

    // Pedido simulado recusado (não baixa estoque)
    $pedRec = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'cartao', 'resultado_simulacao' => 'recusado',
        'confirmado' => true, 'chave_idempotencia' => 'teste_idemp_recusado_001',
        'itens' => [['produto_id' => $novoId, 'quantidade' => 2]],
    ]);
    exigir($pedRec['status'] === 201 && $pedRec['corpo']['aprovado'] === false && $pedRec['corpo']['pedido']['pagamento_status'] === 'recusado', 'Simulação de recusa falhou');
    exigir((new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 2, 'Pagamento recusado não deve baixar estoque');

    // Estoque insuficiente (tenta comprar 3 quando há 2 -> 409 + rollback)
    $pedInsuf = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'pix', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'chave_idempotencia' => 'teste_idemp_insuf_001',
        'itens' => [['produto_id' => $novoId, 'quantidade' => 3]],
    ]);
    exigir($pedInsuf['status'] === 409 && ($pedInsuf['corpo']['estoque_insuficiente'] ?? false) === true, 'Estoque insuficiente deveria retornar 409');
    exigir((new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 2, 'Estoque mudou após rollback de 409');

    // Isolamento de pedidos entre contas
    exigir($pedSrv->buscarDetalheDoUsuario($idB, $pedido1['id'])['status'] === 404, 'Usuário B não pode acessar pedido do Usuário A');

    // Preservação histórica após edição de preço do produto e edição do endereço
    $adminSrv->editarProduto([
        'id' => $novoId, 'nome' => 'Mouse Teste Renomeado', 'descricao' => 'Sem fio, 2400 DPI, USB-C',
        'categoria_id' => $catId, 'imagem' => 'mouse', 'centavos' => 29990, 'estoque' => 2, 'ativo' => 1,
    ]);
    $endSrv->editar($idA, [
        'id' => $endAId, 'rotulo' => 'Trabalho', 'cep' => '91000-000', 'logradouro' => 'Av Nova', 'numero' => '999',
        'complemento' => '', 'bairro' => 'Moinhos', 'cidade' => 'Porto Alegre', 'uf' => 'RS', 'principal' => true,
    ]);
    $pedHistorico = $pedSrv->buscarDetalheDoUsuario($idA, $pedido1['id'])['corpo']['pedido'];
    exigir($pedHistorico['itens'][0]['preco_unitario_centavos'] === 15000 && $pedHistorico['itens'][0]['produto_nome'] === 'Mouse Teste Etapa5', 'Histórico de preço/nome do pedido foi alterado indevidamente');
    exigir(str_contains($pedHistorico['endereco_resumo'], 'Rua das Flores, 120'), 'Histórico de endereço do pedido foi alterado indevidamente');

    // Cancelamento administrativo com restituição única de estoque + bloqueio de transições inválidas
    $cancel1 = $adminSrv->atualizarStatusPedido(['id' => $pedido1['id'], 'status' => 'cancelado']);
    exigir($cancel1['status'] === 200 && $cancel1['corpo']['estoque_restituido_agora'] === true, 'Cancelamento admin deveria restituir estoque');
    exigir((new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 4, 'Estoque deveria voltar de 2 para 4 no cancelamento');
    exigir($adminSrv->atualizarStatusPedido(['id' => $pedido1['id'], 'status' => 'cancelado'])['status'] === 422, 'Segundo cancelamento deveria retornar 422');
    exigir($adminSrv->atualizarStatusPedido(['id' => $pedido1['id'], 'status' => 'enviado'])['status'] === 422, 'Transição de cancelado para enviado deveria retornar 422');
    exigir((new AdminRepositorio($db))->buscarProdutoPorId($novoId)['estoque'] === 4, 'Estoque não pode ser restituído duas vezes');

    // Fluxo confirmado -> enviado -> entregue + bloqueio entregue -> cancelado
    $pedFluxo = $pedSrv->criar($idA, [
        'endereco_id' => $endAId, 'metodo_pagamento' => 'pix', 'resultado_simulacao' => 'aprovado',
        'confirmado' => true, 'chave_idempotencia' => 'teste_idemp_fluxo_001',
        'itens' => [['produto_id' => $novoId, 'quantidade' => 1]],
    ]);
    $pidFluxo = $pedFluxo['corpo']['pedido']['id'];
    exigir($adminSrv->atualizarStatusPedido(['id' => $pidFluxo, 'status' => 'entregue'])['status'] === 422, 'Não deveria pular de confirmado direto para entregue');
    exigir($adminSrv->atualizarStatusPedido(['id' => $pidFluxo, 'status' => 'enviado'])['status'] === 200, 'Transição confirmado -> enviado falhou');
    exigir($adminSrv->atualizarStatusPedido(['id' => $pidFluxo, 'status' => 'entregue'])['status'] === 200, 'Transição enviado -> entregue falhou');
    exigir($adminSrv->atualizarStatusPedido(['id' => $pidFluxo, 'status' => 'cancelado'])['status'] === 422, 'Pedido entregue não pode ser cancelado');

    $listaAdminPed = $adminSrv->listarPedidos(['q' => $pedFluxo['corpo']['pedido']['codigo'], 'status' => 'entregue']);
    exigir($listaAdminPed['total'] === 1 && $adminSrv->dashboard()['metricas']['total_simulado_centavos'] >= 29990, 'Listagem/dashboard admin de pedidos falhou');
    echo "11. Endereços, checkout simulado, idempotência, histórico e gestão admin de pedidos OK\n";

    // 12. Segurança de sessão (timeout configurável, sessao_versao, rehash) e exclusão segura de conta pelo cliente
    exigir(sessao_limite_inatividade('admin') === 900, 'Timeout padrão admin deveria ser 900s');
    exigir(sessao_limite_inatividade('cliente') === 3600, 'Timeout padrão cliente deveria ser 3600s');
    putenv('SESSION_IDLE_ADMIN=600');
    exigir(sessao_limite_inatividade('admin') === 600, 'Timeout configurável admin via env falhou');
    putenv('SESSION_IDLE_ADMIN');

    $userRepoSec = new UsuarioRepositorio($db);
    $endRepoSec = new EnderecoRepositorio($db);
    $uAntesTroca = $userRepoSec->buscarPorId($idA);
    $versaoAntes = (int) ($uAntesTroca['sessao_versao'] ?? 0);
    exigir($versaoAntes >= 2, 'Troca de senha anterior deveria ter incrementado sessao_versao');

    $altSenha2 = $auth->alterarSenha($idA, [
        'senha_atual' => 'nova frase segura 2026',
        'nova_senha' => 'terceira frase segura 2026!',
        'confirmacao' => 'terceira frase segura 2026!',
    ]);
    exigir($altSenha2['status'] === 200 && (int) ($altSenha2['sessao_versao'] ?? 0) === $versaoAntes + 1, 'sessao_versao não incrementou na troca de senha');

    // Simula hash legado com custo menor para validar password_needs_rehash no login
    $hashLegado = password_hash('terceira frase segura 2026!', PASSWORD_BCRYPT, ['cost' => 4]);
    $db->prepare('UPDATE usuarios SET senha_hash = :h WHERE id = :id')->execute([':h' => $hashLegado, ':id' => $idA]);
    $loginRehash = $auth->autenticar(['email' => 'auth.a.novo@exemplo.invalid', 'senha' => 'terceira frase segura 2026!']);
    exigir($loginRehash['status'] === 200, 'Login com hash legado falhou');
    $uPosRehash = $userRepoSec->buscarPorId($idA);
    exigir($uPosRehash !== null && $uPosRehash['senha_hash'] !== $hashLegado, 'password_needs_rehash deveria atualizar o hash automaticamente no login');

    // Exclusão bloqueada para administrador (403)
    $exclAdmin = $auth->excluirConta($adminCriado['id'], [
        'confirmacao_texto' => 'EXCLUIR',
        'senha_atual' => 'senha admin segura 2026',
    ]);
    exigir($exclAdmin['status'] === 403, 'Administrador não deve poder ser excluído pela interface de conta');

    // Exclusão rejeita confirmação ou senha inválidas (422)
    $exclErrado = $auth->excluirConta($idA, [
        'confirmacao_texto' => 'apagar',
        'senha_atual' => 'senha incorreta qualquer',
    ]);
    exigir($exclErrado['status'] === 422, 'Exclusão deveria exigir EXCLUIR e senha válida');

    // Exclusão legítima do cliente A: remove conta, endereços e favoritos, anonimiza endereço do pedido e preserva cliente B
    $exclOk = $auth->excluirConta($idA, [
        'confirmacao_texto' => 'EXCLUIR',
        'senha_atual' => 'terceira frase segura 2026!',
    ]);
    exigir($exclOk['status'] === 200 && ($exclOk['corpo']['ok'] ?? false) === true, 'Exclusão da conta do cliente A falhou');
    exigir($userRepoSec->buscarPorId($idA) === null, 'Usuário A deveria ter sido removido');
    exigir(count($endRepoSec->listarPorUsuario($idA)) === 0, 'Endereços do usuário A deveriam ter sido removidos');
    exigir(count($favRepo->listarIdsPorUsuario($idA)) === 0, 'Favoritos do usuário A deveriam ter sido removidos');
    $stmtPedAnon = $db->prepare('SELECT usuario_id, endereco_resumo FROM pedidos WHERE id = :id');
    $stmtPedAnon->execute([':id' => $pedido1['id']]);
    $rowPedAnon = $stmtPedAnon->fetch();
    exigir(
        $rowPedAnon !== false
        && $rowPedAnon['usuario_id'] === null
        && str_contains((string) $rowPedAnon['endereco_resumo'], 'removido'),
        'Pedido histórico do cliente excluído deveria preservar registro com endereço anonimizado'
    );
    exigir($userRepoSec->buscarPorId($idB) !== null, 'Exclusão de A não deve afetar cliente B');
    echo "12. Segurança de sessão (timeout, sessao_versao, rehash) e exclusão segura de conta OK\n";

    // 13. Identificação segura de IP (proxies confiáveis via X-Forwarded-For) e limitação/backoff de login
    putenv('TRUSTED_PROXIES=none');
    putenv('TRUSTED_PROXY_HOPS');
    exigir(
        ip_requisicao([
            'REMOTE_ADDR' => '198.51.100.25',
            'HTTP_X_FORWARDED_FOR' => '203.0.113.99',
            'HTTP_TRUE_CLIENT_IP' => '203.0.113.88',
            'HTTP_CF_CONNECTING_IP' => '203.0.113.77',
        ]) === '198.51.100.25',
        'Cabeçalhos encaminhados devem ser ignorados quando TRUSTED_PROXIES=none'
    );

    putenv('TRUSTED_PROXIES=10.0.0.0/8,172.16.0.0/12');
    exigir(
        ip_requisicao([
            'REMOTE_ADDR' => '10.20.30.40',
            'HTTP_TRUE_CLIENT_IP' => '203.0.113.88',
            'HTTP_CF_CONNECTING_IP' => '203.0.113.77',
            'HTTP_X_FORWARDED_FOR' => '203.0.113.1, 198.51.100.55, 172.16.5.4',
        ]) === '198.51.100.55',
        'Proxy confiável deve ignorar True-Client-IP/CF-Connecting-IP não garantidos e ler X-Forwarded-For da direita para a esquerda'
    );
    putenv('TRUSTED_PROXY_HOPS=2');
    exigir(
        ip_requisicao([
            'REMOTE_ADDR' => '10.20.30.40',
            'HTTP_X_FORWARDED_FOR' => '203.0.113.99, 198.51.100.77, 172.71.195.123, 10.226.90.65',
        ]) === '198.51.100.77',
        'TRUSTED_PROXY_HOPS=2 deve descartar LB privado + borda Cloudflare e ignorar XFF falsificado no início'
    );
    putenv('TRUSTED_PROXY_HOPS');
    exigir(
        ip_requisicao([
            'REMOTE_ADDR' => '198.51.100.90',
            'HTTP_X_FORWARDED_FOR' => '203.0.113.1',
        ]) === '198.51.100.90',
        'REMOTE_ADDR fora da lista de proxies confiáveis não deve aceitar X-Forwarded-For'
    );
    putenv('TRUSTED_PROXIES');

    // Backoff progressivo independente por conta (nunca bloqueio permanente)
    $emailBackoff = 'backoff.teste.' . bin2hex(random_bytes(4)) . '@exemplo.invalid';
    login_limpar_falhas_conta($emailBackoff);
    $t0 = time();
    exigir(login_registrar_falha_conta($emailBackoff, $t0) === 0, '1ª falha não deveria atrasar');
    exigir(login_registrar_falha_conta($emailBackoff, $t0) === 0, '2ª falha não deveria atrasar');
    exigir(login_registrar_falha_conta($emailBackoff, $t0) === 0, '3ª falha não deveria atrasar');
    $atraso4 = login_registrar_falha_conta($emailBackoff, $t0);
    $atraso5 = login_registrar_falha_conta($emailBackoff, $t0);
    exigir($atraso4 === 2 && $atraso5 === 4, "Atrasos progressivos esperados 2s e 4s, obteve {$atraso4}s e {$atraso5}s");
    exigir(login_espera_restante_conta($emailBackoff, $t0 + 1) === 3, 'Espera restante durante backoff incorreta');
    exigir(login_espera_restante_conta($emailBackoff, $t0 + 10) === 0, 'Conta não deve ficar bloqueada permanentemente após fim do atraso');
    login_limpar_falhas_conta($emailBackoff);
    exigir(login_espera_restante_conta($emailBackoff, $t0) === 0, 'Limpeza após sucesso falhou');
    echo "13. Proxies confiáveis (anti-spoofing IP) e backoff progressivo por conta OK\n";
} finally {
    limpar_dados_teste($db, $ipTesteHash);
}
