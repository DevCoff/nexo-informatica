<?php
declare(strict_types=1);

final class FavoritoRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function listarIdsPorUsuario(int $usuarioId): array
    {
        $stmt = $this->db->prepare(
            'SELECT f.produto_id
             FROM favoritos f
             INNER JOIN produtos p ON p.id = f.produto_id AND p.ativo = 1
             WHERE f.usuario_id = :usuario_id
             ORDER BY f.produto_id ASC'
        );
        $stmt->execute([':usuario_id' => $usuarioId]);
        return array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
    }

    public function existe(int $usuarioId, int $produtoId): bool
    {
        $stmt = $this->db->prepare(
            'SELECT 1 FROM favoritos WHERE usuario_id = :u AND produto_id = :p LIMIT 1'
        );
        $stmt->execute([':u' => $usuarioId, ':p' => $produtoId]);
        return $stmt->fetch() !== false;
    }

    public function produtoExisteAtivo(int $produtoId): bool
    {
        $stmt = $this->db->prepare('SELECT 1 FROM produtos WHERE id = :id AND ativo = 1 LIMIT 1');
        $stmt->execute([':id' => $produtoId]);
        return $stmt->fetch() !== false;
    }

    public function adicionar(int $usuarioId, int $produtoId): void
    {
        $stmt = $this->db->prepare(
            'INSERT IGNORE INTO favoritos (usuario_id, produto_id) VALUES (:u, :p)'
        );
        $stmt->execute([':u' => $usuarioId, ':p' => $produtoId]);
    }

    public function remover(int $usuarioId, int $produtoId): void
    {
        $stmt = $this->db->prepare(
            'DELETE FROM favoritos WHERE usuario_id = :u AND produto_id = :p'
        );
        $stmt->execute([':u' => $usuarioId, ':p' => $produtoId]);
    }

    public function mesclar(int $usuarioId, array $produtoIds): array
    {
        $ids = array_values(array_unique(array_filter(
            array_map('intval', $produtoIds),
            static fn (int $id): bool => $id > 0
        )));

        if ($ids !== []) {
            $placeholders = implode(',', array_fill(0, count($ids), '?'));
            $stmtValidos = $this->db->prepare(
                "SELECT id FROM produtos WHERE ativo = 1 AND id IN ($placeholders)"
            );
            $stmtValidos->execute($ids);
            $validos = array_map('intval', $stmtValidos->fetchAll(PDO::FETCH_COLUMN));

            if ($validos !== []) {
                $stmtIns = $this->db->prepare(
                    'INSERT IGNORE INTO favoritos (usuario_id, produto_id) VALUES (:u, :p)'
                );
                foreach ($validos as $pid) {
                    $stmtIns->execute([':u' => $usuarioId, ':p' => $pid]);
                }
            }
        }

        return $this->listarIdsPorUsuario($usuarioId);
    }
}
