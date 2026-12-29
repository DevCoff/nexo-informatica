<?php
declare(strict_types=1);

final class ProdutoRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function listarAtivos(): array
    {
        $sql = 'SELECT p.id, p.nome, c.nome AS categoria, p.descricao, p.imagem, p.centavos, p.estoque
                FROM produtos p
                INNER JOIN categorias c ON c.id = p.categoria_id
                WHERE p.ativo = 1
                ORDER BY p.id ASC';

        $stmt = $this->db->query($sql);
        $itens = $stmt->fetchAll();

        return array_map(static function (array $item): array {
            return [
                'id' => (int) $item['id'],
                'nome' => (string) $item['nome'],
                'categoria' => (string) $item['categoria'],
                'descricao' => (string) $item['descricao'],
                'imagem' => (string) $item['imagem'],
                'centavos' => (int) $item['centavos'],
                'estoque' => (int) $item['estoque'],
            ];
        }, $itens);
    }
}
