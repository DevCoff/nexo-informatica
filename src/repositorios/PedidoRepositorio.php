<?php
declare(strict_types=1);

final class PedidoRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function pdo(): PDO
    {
        return $this->db;
    }

    public function buscarPorIdempotencia(int $usuarioId, string $chave, bool $bloquear = false): ?array
    {
        $sufixo = $bloquear ? ' FOR UPDATE' : '';
        $stmt = $this->db->prepare(
            "SELECT id, codigo, usuario_id, endereco_id, status, total_centavos,
                    metodo_pagamento, pagamento_status, payload_hash, estoque_baixado, estoque_restituido,
                    endereco_resumo, criado_em, atualizado_em
             FROM pedidos
             WHERE usuario_id = :uid AND chave_idempotencia = :chave
             LIMIT 1$sufixo"
        );
        $stmt->execute([':uid' => $usuarioId, ':chave' => $chave]);
        $p = $stmt->fetch();
        if ($p === false) {
            return null;
        }
        $pedido = $this->hidratarPedido($p);
        $pedido['_payload_hash'] = $p['payload_hash'] !== null ? (string) $p['payload_hash'] : '';
        return $pedido;
    }

    public function buscarDoUsuario(int $usuarioId, int $pedidoId): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT id, codigo, usuario_id, endereco_id, status, total_centavos,
                    metodo_pagamento, pagamento_status, estoque_baixado, estoque_restituido,
                    endereco_resumo, criado_em, atualizado_em
             FROM pedidos
             WHERE id = :id AND usuario_id = :uid
             LIMIT 1'
        );
        $stmt->execute([':id' => $pedidoId, ':uid' => $usuarioId]);
        $p = $stmt->fetch();
        return $p !== false ? $this->hidratarPedido($p) : null;
    }

    public function listarPorUsuario(int $usuarioId, int $limite = 30): array
    {
        $limite = max(1, min(100, $limite));
        $stmt = $this->db->prepare(
            "SELECT id, codigo, usuario_id, endereco_id, status, total_centavos,
                    metodo_pagamento, pagamento_status, estoque_baixado, estoque_restituido,
                    endereco_resumo, criado_em, atualizado_em
             FROM pedidos
             WHERE usuario_id = :uid
             ORDER BY criado_em DESC, id DESC
             LIMIT $limite"
        );
        $stmt->execute([':uid' => $usuarioId]);
        $pedidos = $stmt->fetchAll();
        if ($pedidos === []) {
            return [];
        }

        $ids = array_map(static fn (array $r): int => (int) $r['id'], $pedidos);
        $itensPorPedido = $this->buscarItensPorPedidos($ids);

        return array_map(function (array $p) use ($itensPorPedido): array {
            $id = (int) $p['id'];
            return $this->normalizarPedido($p, $itensPorPedido[$id] ?? []);
        }, $pedidos);
    }

    /**
     * Bloqueia produtos ordenados por ID (FOR UPDATE) dentro de uma transação ativa.
     */
    public function bloquearProdutos(array $idsOrdenados): array
    {
        if ($idsOrdenados === []) {
            return [];
        }
        $placeholders = implode(', ', array_fill(0, count($idsOrdenados), '?'));
        $stmt = $this->db->prepare(
            "SELECT id, nome, centavos, estoque, ativo
             FROM produtos
             WHERE id IN ($placeholders)
             ORDER BY id ASC
             FOR UPDATE"
        );
        $stmt->execute($idsOrdenados);
        $mapa = [];
        foreach ($stmt->fetchAll() as $p) {
            $mapa[(int) $p['id']] = [
                'id' => (int) $p['id'],
                'nome' => (string) $p['nome'],
                'centavos' => (int) $p['centavos'],
                'estoque' => (int) $p['estoque'],
                'ativo' => (int) $p['ativo'],
            ];
        }
        return $mapa;
    }

    public function baixarEstoque(int $produtoId, int $quantidade): bool
    {
        $stmt = $this->db->prepare(
            'UPDATE produtos
             SET estoque = estoque - :qtd
             WHERE id = :id AND ativo = 1 AND estoque >= :qtd_check'
        );
        $stmt->execute([
            ':qtd' => $quantidade,
            ':id' => $produtoId,
            ':qtd_check' => $quantidade,
        ]);
        return $stmt->rowCount() === 1;
    }

    public function inserirPedido(array $dados): int
    {
        $stmt = $this->db->prepare(
            'INSERT INTO pedidos (
                codigo, usuario_id, endereco_id, status, total_centavos,
                metodo_pagamento, pagamento_status, chave_idempotencia, payload_hash,
                estoque_baixado, estoque_restituido, endereco_resumo
             ) VALUES (
                :codigo, :usuario_id, :endereco_id, :status, :total_centavos,
                :metodo_pagamento, :pagamento_status, :chave_idempotencia, :payload_hash,
                :estoque_baixado, :estoque_restituido, :endereco_resumo
             )'
        );
        $stmt->execute([
            ':codigo' => $dados['codigo'],
            ':usuario_id' => $dados['usuario_id'],
            ':endereco_id' => $dados['endereco_id'],
            ':status' => $dados['status'],
            ':total_centavos' => $dados['total_centavos'],
            ':metodo_pagamento' => $dados['metodo_pagamento'],
            ':pagamento_status' => $dados['pagamento_status'],
            ':chave_idempotencia' => $dados['chave_idempotencia'],
            ':payload_hash' => $dados['payload_hash'],
            ':estoque_baixado' => $dados['estoque_baixado'],
            ':estoque_restituido' => 0,
            ':endereco_resumo' => $dados['endereco_resumo'],
        ]);
        return (int) $this->db->lastInsertId();
    }

    public function inserirItens(int $pedidoId, array $itens): void
    {
        $stmt = $this->db->prepare(
            'INSERT INTO itens_pedido (pedido_id, produto_id, produto_nome, quantidade, preco_unitario_centavos)
             VALUES (:pedido_id, :produto_id, :produto_nome, :quantidade, :preco_unitario_centavos)'
        );
        foreach ($itens as $item) {
            $stmt->execute([
                ':pedido_id' => $pedidoId,
                ':produto_id' => $item['produto_id'],
                ':produto_nome' => $item['produto_nome'],
                ':quantidade' => $item['quantidade'],
                ':preco_unitario_centavos' => $item['preco_unitario_centavos'],
            ]);
        }
    }

    private function hidratarPedido(array $p): array
    {
        $id = (int) $p['id'];
        $itens = $this->buscarItensPorPedidos([$id])[$id] ?? [];
        return $this->normalizarPedido($p, $itens);
    }

    private function buscarItensPorPedidos(array $pedidoIds): array
    {
        if ($pedidoIds === []) {
            return [];
        }
        $placeholders = implode(', ', array_fill(0, count($pedidoIds), '?'));
        $stmt = $this->db->prepare(
            "SELECT i.pedido_id, i.produto_id,
                    COALESCE(NULLIF(i.produto_nome, ''), p.nome) AS produto_nome,
                    i.quantidade, i.preco_unitario_centavos
             FROM itens_pedido i
             LEFT JOIN produtos p ON p.id = i.produto_id
             WHERE i.pedido_id IN ($placeholders)
             ORDER BY i.id ASC"
        );
        $stmt->execute($pedidoIds);
        $agrupado = [];
        foreach ($stmt->fetchAll() as $row) {
            $pid = (int) $row['pedido_id'];
            $agrupado[$pid][] = [
                'produto_id' => (int) $row['produto_id'],
                'produto_nome' => (string) $row['produto_nome'],
                'quantidade' => (int) $row['quantidade'],
                'preco_unitario_centavos' => (int) $row['preco_unitario_centavos'],
                'subtotal_centavos' => (int) $row['quantidade'] * (int) $row['preco_unitario_centavos'],
            ];
        }
        return $agrupado;
    }

    private function normalizarPedido(array $p, array $itens): array
    {
        return [
            'id' => (int) $p['id'],
            'codigo' => (string) $p['codigo'],
            'status' => (string) $p['status'],
            'total_centavos' => (int) $p['total_centavos'],
            'metodo_pagamento' => (string) ($p['metodo_pagamento'] ?? 'pix'),
            'pagamento_status' => (string) ($p['pagamento_status'] ?? 'aprovado'),
            'estoque_baixado' => (int) ($p['estoque_baixado'] ?? 0),
            'estoque_restituido' => (int) ($p['estoque_restituido'] ?? 0),
            'endereco_resumo' => (string) ($p['endereco_resumo'] ?? ''),
            'criado_em' => (string) $p['criado_em'],
            'atualizado_em' => (string) $p['atualizado_em'],
            'itens' => $itens,
        ];
    }
}
