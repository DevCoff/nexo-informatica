<?php
declare(strict_types=1);

require_once __DIR__ . '/conexao.php';

function gerar_slug(string $texto): string
{
    $mapa = [
        'á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a',
        'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
        'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i',
        'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o',
        'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u',
        'ç' => 'c', 'ñ' => 'n',
    ];
    $minusculo = function_exists('mb_strtolower') ? mb_strtolower($texto, 'UTF-8') : strtolower($texto);
    $semAcento = strtr($minusculo, $mapa);
    $slug = preg_replace('/[^a-z0-9]+/', '-', $semAcento) ?? '';
    return trim($slug, '-');
}

function aplicar_schema(PDO $db, ?string $caminhoSchema = null): void
{
    $arquivo = $caminhoSchema ?? (__DIR__ . '/schema.sql');
    $sql = file_get_contents($arquivo);
    if ($sql === false) {
        throw new RuntimeException('Não foi possível ler o arquivo schema.sql.');
    }

    $linhas = array_filter(
        preg_split('/\R/', $sql) ?: [],
        static fn (string $linha): bool => !str_starts_with(ltrim($linha), '--')
    );
    $comandos = array_filter(
        array_map('trim', explode(';', implode("\n", $linhas))),
        static fn (string $cmd): bool => $cmd !== ''
    );

    foreach ($comandos as $comando) {
        $db->exec($comando);
    }

    aplicar_migracoes($db);
}

function coluna_existe(PDO $db, string $tabela, string $coluna): bool
{
    $stmt = $db->prepare(
        'SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c
         LIMIT 1'
    );
    $stmt->execute([':t' => $tabela, ':c' => $coluna]);
    return $stmt->fetch() !== false;
}

function indice_existe(PDO $db, string $tabela, string $indice): bool
{
    $stmt = $db->prepare(
        'SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND INDEX_NAME = :i
         LIMIT 1'
    );
    $stmt->execute([':t' => $tabela, ':i' => $indice]);
    return $stmt->fetch() !== false;
}

function aplicar_migracoes(PDO $db): void
{
    $colunasPedidos = [
        'metodo_pagamento' => "ALTER TABLE pedidos ADD COLUMN metodo_pagamento ENUM('pix', 'cartao') NOT NULL DEFAULT 'pix' AFTER total_centavos",
        'pagamento_status' => "ALTER TABLE pedidos ADD COLUMN pagamento_status ENUM('aprovado', 'recusado') NOT NULL DEFAULT 'aprovado' AFTER metodo_pagamento",
        'chave_idempotencia' => 'ALTER TABLE pedidos ADD COLUMN chave_idempotencia VARCHAR(64) DEFAULT NULL AFTER pagamento_status',
        'payload_hash' => 'ALTER TABLE pedidos ADD COLUMN payload_hash CHAR(64) DEFAULT NULL AFTER chave_idempotencia',
        'estoque_baixado' => 'ALTER TABLE pedidos ADD COLUMN estoque_baixado TINYINT(1) NOT NULL DEFAULT 0 AFTER payload_hash',
        'estoque_restituido' => 'ALTER TABLE pedidos ADD COLUMN estoque_restituido TINYINT(1) NOT NULL DEFAULT 0 AFTER estoque_baixado',
        'endereco_resumo' => 'ALTER TABLE pedidos ADD COLUMN endereco_resumo VARCHAR(255) DEFAULT NULL AFTER estoque_restituido',
    ];
    foreach ($colunasPedidos as $col => $sql) {
        if (!coluna_existe($db, 'pedidos', $col)) {
            $db->exec($sql);
        }
    }
    if (!indice_existe($db, 'pedidos', 'uq_pedidos_idempotencia')) {
        $db->exec('ALTER TABLE pedidos ADD UNIQUE KEY uq_pedidos_idempotencia (usuario_id, chave_idempotencia)');
    }
    if (!coluna_existe($db, 'itens_pedido', 'produto_nome')) {
        $db->exec("ALTER TABLE itens_pedido ADD COLUMN produto_nome VARCHAR(120) NOT NULL DEFAULT '' AFTER produto_id");
    }
    if (!coluna_existe($db, 'usuarios', 'sessao_versao')) {
        $db->exec('ALTER TABLE usuarios ADD COLUMN sessao_versao INT UNSIGNED NOT NULL DEFAULT 1 AFTER ativo');
    }
}

function localizar_catalogo_json(): string
{
    $candidatos = [
        __DIR__ . '/../public/produtos.json',
        __DIR__ . '/../html/produtos.json',
    ];
    foreach ($candidatos as $caminho) {
        if (is_file($caminho)) {
            return $caminho;
        }
    }
    throw new RuntimeException('Arquivo produtos.json não encontrado.');
}

function importar_catalogo(PDO $db, ?string $arquivoJson = null): array
{
    aplicar_schema($db);

    $caminho = $arquivoJson ?? localizar_catalogo_json();
    $conteudo = file_get_contents($caminho);
    if ($conteudo === false) {
        throw new RuntimeException('Não foi possível ler produtos.json.');
    }
    $produtos = json_decode($conteudo, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($produtos)) {
        throw new RuntimeException('Formato inválido em produtos.json.');
    }

    $categoriasInseridas = 0;
    $produtosInseridos = 0;
    $produtosPreservados = 0;

    $db->beginTransaction();
    try {
        $stmtCat = $db->prepare('INSERT IGNORE INTO categorias (nome, slug) VALUES (:nome, :slug)');
        $categoriasUnicas = [];
        foreach ($produtos as $produto) {
            $nomeCat = trim((string) ($produto['categoria'] ?? ''));
            if ($nomeCat !== '' && !isset($categoriasUnicas[$nomeCat])) {
                $categoriasUnicas[$nomeCat] = gerar_slug($nomeCat);
            }
        }
        foreach ($categoriasUnicas as $nomeCat => $slugCat) {
            $stmtCat->execute([':nome' => $nomeCat, ':slug' => $slugCat]);
            $categoriasInseridas += $stmtCat->rowCount();
        }

        $mapaCategorias = [];
        foreach ($db->query('SELECT id, nome FROM categorias')->fetchAll() as $linha) {
            $mapaCategorias[$linha['nome']] = (int) $linha['id'];
        }

        $stmtProd = $db->prepare(
            'INSERT IGNORE INTO produtos (id, categoria_id, nome, descricao, imagem, centavos, estoque)
             VALUES (:id, :categoria_id, :nome, :descricao, :imagem, :centavos, :estoque)'
        );

        foreach ($produtos as $produto) {
            $categoriaId = $mapaCategorias[$produto['categoria']] ?? null;
            if ($categoriaId === null) {
                throw new RuntimeException('Categoria não encontrada: ' . $produto['categoria']);
            }
            $stmtProd->execute([
                ':id' => (int) $produto['id'],
                ':categoria_id' => $categoriaId,
                ':nome' => (string) $produto['nome'],
                ':descricao' => (string) $produto['descricao'],
                ':imagem' => (string) $produto['imagem'],
                ':centavos' => (int) $produto['centavos'],
                ':estoque' => (int) $produto['estoque'],
            ]);
            if ($stmtProd->rowCount() > 0) {
                $produtosInseridos++;
            } else {
                $produtosPreservados++;
            }
        }

        $db->commit();
    } catch (Throwable $erro) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $erro;
    }

    return [
        'categorias_inseridas' => $categoriasInseridas,
        'produtos_inseridos' => $produtosInseridos,
        'produtos_preservados' => $produtosPreservados,
    ];
}

if (PHP_SAPI === 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $resumo = importar_catalogo(conectar());
    echo sprintf(
        "Importação concluída: %d categoria(s) nova(s), %d produto(s) inserido(s), %d produto(s) existente(s) preservado(s).\n",
        $resumo['categorias_inseridas'],
        $resumo['produtos_inseridos'],
        $resumo['produtos_preservados']
    );
}
