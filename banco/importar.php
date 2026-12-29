<?php
declare(strict_types=1);
require __DIR__ . '/conexao.php';
$db = conectar();
$db->exec('CREATE TABLE IF NOT EXISTS produtos (
    id INT UNSIGNED PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    categoria VARCHAR(50) NOT NULL,
    descricao VARCHAR(255) NOT NULL,
    imagem VARCHAR(40) NOT NULL,
    centavos INT UNSIGNED NOT NULL,
    estoque INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
$arquivo = is_file(__DIR__ . '/../public/produtos.json')
    ? __DIR__ . '/../public/produtos.json'
    : __DIR__ . '/../html/produtos.json';
$produtos = json_decode(file_get_contents($arquivo), true, 512, JSON_THROW_ON_ERROR);
$sql = $db->prepare('INSERT INTO produtos (id,nome,categoria,descricao,imagem,centavos,estoque)
    VALUES (:id,:nome,:categoria,:descricao,:imagem,:centavos,:estoque)
    ON DUPLICATE KEY UPDATE id = produtos.id');
$db->beginTransaction();
foreach ($produtos as $produto) {
    $sql->execute($produto);
}
$db->commit();
echo "Importação concluída. Produtos existentes foram preservados.\n";
