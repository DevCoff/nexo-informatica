<?php
declare(strict_types=1);

require_once __DIR__ . '/AdminConsultaHelper.php';

final class AdminProdutosRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function listarCategorias(): array
    {
        $linhas = $this->db->query('SELECT id, nome, slug FROM categorias ORDER BY nome ASC')->fetchAll();
        return array_map(static fn (array $c): array => [
            'id' => (int) $c['id'],
            'nome' => (string) $c['nome'],
            'slug' => (string) $c['slug'],
        ], $linhas);
    }

    public function categoriaExiste(int $categoriaId): bool
    {
        $stmt = $this->db->prepare('SELECT 1 FROM categorias WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $categoriaId]);
        return $stmt->fetch() !== false;
    }

    public function buscarProdutoPorId(int $id): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT p.id, p.categoria_id, c.nome AS categoria, p.nome, p.descricao, p.imagem, p.centavos, p.estoque, p.ativo
             FROM produtos p
             INNER JOIN categorias c ON c.id = p.categoria_id
             WHERE p.id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $item = $stmt->fetch();
        return $item !== false ? $this->normalizar($item) : null;
    }

    public function listarProdutos(array $filtros): array
    {
        $condicoes = [];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $termo = '%' . AdminConsultaHelper::minusculo($busca) . '%';
            $condicoes[] = '(LOWER(p.nome) LIKE :q1 OR LOWER(p.descricao) LIKE :q2)';
            $params[':q1'] = $termo;
            $params[':q2'] = $termo;
        }

        $categoriaId = (int) ($filtros['categoria_id'] ?? 0);
        if ($categoriaId > 0) {
            $condicoes[] = 'p.categoria_id = :categoria_id';
            $params[':categoria_id'] = $categoriaId;
        }

        $status = (string) ($filtros['status'] ?? 'todos');
        if ($status === 'ativos') {
            $condicoes[] = 'p.ativo = 1';
        } elseif ($status === 'inativos') {
            $condicoes[] = 'p.ativo = 0';
        }

        $estoque = (string) ($filtros['estoque'] ?? 'todos');
        if ($estoque === 'zerado') {
            $condicoes[] = 'p.estoque = 0';
        } elseif ($estoque === 'baixo') {
            $condicoes[] = 'p.estoque BETWEEN 1 AND 5';
        } elseif ($estoque === 'normal') {
            $condicoes[] = 'p.estoque > 5';
        }

        $where = $condicoes !== [] ? 'WHERE ' . implode(' AND ', $condicoes) : '';
        $stmtTotal = $this->db->prepare("SELECT COUNT(*) FROM produtos p $where");
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $pag = AdminConsultaHelper::paginar($total, $filtros, 12);
        $sql = "SELECT p.id, p.categoria_id, c.nome AS categoria, p.nome, p.descricao, p.imagem, p.centavos, p.estoque, p.ativo
                FROM produtos p
                INNER JOIN categorias c ON c.id = p.categoria_id
                $where
                ORDER BY p.id ASC
                LIMIT {$pag['por_pagina']} OFFSET {$pag['offset']}";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $itens = array_map([$this, 'normalizar'], $stmt->fetchAll());

        return AdminConsultaHelper::respostaPaginada($itens, $total, $pag);
    }

    public function criarProduto(array $dados): array
    {
        $this->db->beginTransaction();
        try {
            $proximoId = (int) $this->db->query('SELECT COALESCE(MAX(id), 0) + 1 FROM produtos FOR UPDATE')->fetchColumn();
            $stmt = $this->db->prepare(
                'INSERT INTO produtos (id, categoria_id, nome, descricao, imagem, centavos, estoque, ativo)
                 VALUES (:id, :categoria_id, :nome, :descricao, :imagem, :centavos, :estoque, :ativo)'
            );
            $stmt->execute([
                ':id' => $proximoId,
                ':categoria_id' => $dados['categoria_id'],
                ':nome' => $dados['nome'],
                ':descricao' => $dados['descricao'],
                ':imagem' => $dados['imagem'],
                ':centavos' => $dados['centavos'],
                ':estoque' => $dados['estoque'],
                ':ativo' => $dados['ativo'],
            ]);
            $this->db->commit();
        } catch (Throwable $erro) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $erro;
        }

        return $this->buscarProdutoPorId($proximoId) ?? [];
    }

    public function atualizarProduto(int $id, array $dados): ?array
    {
        $stmt = $this->db->prepare(
            'UPDATE produtos
             SET categoria_id = :categoria_id, nome = :nome, descricao = :descricao,
                 imagem = :imagem, centavos = :centavos, estoque = :estoque, ativo = :ativo
             WHERE id = :id'
        );
        $stmt->execute([
            ':categoria_id' => $dados['categoria_id'],
            ':nome' => $dados['nome'],
            ':descricao' => $dados['descricao'],
            ':imagem' => $dados['imagem'],
            ':centavos' => $dados['centavos'],
            ':estoque' => $dados['estoque'],
            ':ativo' => $dados['ativo'],
            ':id' => $id,
        ]);
        return $this->buscarProdutoPorId($id);
    }

    public function alterarStatus(int $id, int $ativo): ?array
    {
        $stmt = $this->db->prepare('UPDATE produtos SET ativo = :ativo WHERE id = :id');
        $stmt->execute([':ativo' => $ativo ? 1 : 0, ':id' => $id]);
        return $this->buscarProdutoPorId($id);
    }

    private function normalizar(array $item): array
    {
        return [
            'id' => (int) $item['id'],
            'categoria_id' => (int) $item['categoria_id'],
            'categoria' => (string) $item['categoria'],
            'nome' => (string) $item['nome'],
            'descricao' => (string) $item['descricao'],
            'imagem' => (string) $item['imagem'],
            'centavos' => (int) $item['centavos'],
            'estoque' => (int) $item['estoque'],
            'ativo' => (int) $item['ativo'],
        ];
    }
}
