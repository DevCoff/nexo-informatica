<?php
declare(strict_types=1);

require_once __DIR__ . '/AdminConsultaHelper.php';

final class AdminPedidosRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function listarPedidos(array $filtros): array
    {
        $condicoes = [];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $termo = '%' . AdminConsultaHelper::minusculo($busca) . '%';
            $condicoes[] = '(LOWER(p.codigo) LIKE :q1 OR LOWER(COALESCE(u.nome, \'\')) LIKE :q2 OR LOWER(COALESCE(u.email, \'\')) LIKE :q3)';
            $params[':q1'] = $termo;
            $params[':q2'] = $termo;
            $params[':q3'] = $termo;
        }

        $status = (string) ($filtros['status'] ?? 'todos');
        if (in_array($status, ['pendente', 'confirmado', 'enviado', 'entregue', 'cancelado'], true)) {
            $condicoes[] = 'p.status = :status';
            $params[':status'] = $status;
        }

        $where = $condicoes !== [] ? 'WHERE ' . implode(' AND ', $condicoes) : '';
        $stmtTotal = $this->db->prepare(
            "SELECT COUNT(*) FROM pedidos p LEFT JOIN usuarios u ON u.id = p.usuario_id $where"
        );
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $pag = AdminConsultaHelper::paginar($total, $filtros, 10);
        $sql = "SELECT p.id, p.codigo, p.status, p.total_centavos, p.metodo_pagamento, p.pagamento_status,
                       p.estoque_baixado, p.estoque_restituido, p.endereco_resumo, p.criado_em, p.atualizado_em,
                       COALESCE(u.nome, 'Conta removida') AS cliente_nome,
                       COALESCE(u.email, '') AS cliente_email,
                       (SELECT COALESCE(SUM(i.quantidade), 0) FROM itens_pedido i WHERE i.pedido_id = p.id) AS total_itens
                FROM pedidos p
                LEFT JOIN usuarios u ON u.id = p.usuario_id
                $where
                ORDER BY p.criado_em DESC, p.id DESC
                LIMIT {$pag['por_pagina']} OFFSET {$pag['offset']}";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $itens = array_map(static fn (array $p): array => [
            'id' => (int) $p['id'],
            'codigo' => (string) $p['codigo'],
            'status' => (string) $p['status'],
            'total_centavos' => (int) $p['total_centavos'],
            'metodo_pagamento' => (string) $p['metodo_pagamento'],
            'pagamento_status' => (string) $p['pagamento_status'],
            'estoque_baixado' => (int) $p['estoque_baixado'],
            'estoque_restituido' => (int) $p['estoque_restituido'],
            'endereco_resumo' => (string) ($p['endereco_resumo'] ?? ''),
            'cliente_nome' => (string) $p['cliente_nome'],
            'cliente_email' => (string) $p['cliente_email'],
            'total_itens' => (int) $p['total_itens'],
            'criado_em' => (string) $p['criado_em'],
            'atualizado_em' => (string) $p['atualizado_em'],
        ], $stmt->fetchAll());

        return AdminConsultaHelper::respostaPaginada($itens, $total, $pag);
    }

    public function buscarPedidoDetalhe(int $id): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT p.id, p.codigo, p.status, p.total_centavos, p.metodo_pagamento, p.pagamento_status,
                    p.estoque_baixado, p.estoque_restituido, p.endereco_resumo, p.criado_em, p.atualizado_em,
                    COALESCE(u.nome, 'Conta removida') AS cliente_nome,
                    COALESCE(u.email, '') AS cliente_email
             FROM pedidos p
             LEFT JOIN usuarios u ON u.id = p.usuario_id
             WHERE p.id = :id
             LIMIT 1"
        );
        $stmt->execute([':id' => $id]);
        $p = $stmt->fetch();
        if ($p === false) {
            return null;
        }

        $stmtItens = $this->db->prepare(
            "SELECT i.produto_id, COALESCE(NULLIF(i.produto_nome, ''), pr.nome) AS produto_nome,
                    i.quantidade, i.preco_unitario_centavos
             FROM itens_pedido i
             LEFT JOIN produtos pr ON pr.id = i.produto_id
             WHERE i.pedido_id = :id
             ORDER BY i.id ASC"
        );
        $stmtItens->execute([':id' => $id]);
        $itens = array_map(static fn (array $r): array => [
            'produto_id' => (int) $r['produto_id'],
            'produto_nome' => (string) $r['produto_nome'],
            'quantidade' => (int) $r['quantidade'],
            'preco_unitario_centavos' => (int) $r['preco_unitario_centavos'],
            'subtotal_centavos' => (int) $r['quantidade'] * (int) $r['preco_unitario_centavos'],
        ], $stmtItens->fetchAll());

        return [
            'id' => (int) $p['id'],
            'codigo' => (string) $p['codigo'],
            'status' => (string) $p['status'],
            'total_centavos' => (int) $p['total_centavos'],
            'metodo_pagamento' => (string) $p['metodo_pagamento'],
            'pagamento_status' => (string) $p['pagamento_status'],
            'estoque_baixado' => (int) $p['estoque_baixado'],
            'estoque_restituido' => (int) $p['estoque_restituido'],
            'endereco_resumo' => (string) ($p['endereco_resumo'] ?? ''),
            'cliente_nome' => (string) $p['cliente_nome'],
            'cliente_email' => (string) $p['cliente_email'],
            'criado_em' => (string) $p['criado_em'],
            'atualizado_em' => (string) $p['atualizado_em'],
            'itens' => $itens,
        ];
    }

    /**
     * Atualiza o status de um pedido sob bloqueio de linha, restituindo estoque uma única vez no cancelamento.
     */
    public function atualizarStatusPedido(int $id, string $novoStatus, array $transicoesPermitidas): array
    {
        $this->db->beginTransaction();
        try {
            $stmt = $this->db->prepare(
                'SELECT id, status, estoque_baixado, estoque_restituido
                 FROM pedidos
                 WHERE id = :id
                 FOR UPDATE'
            );
            $stmt->execute([':id' => $id]);
            $atual = $stmt->fetch();
            if ($atual === false) {
                $this->db->rollBack();
                return ['estado' => 'nao_encontrado'];
            }

            $statusAtual = (string) $atual['status'];
            $permitidos = $transicoesPermitidas[$statusAtual] ?? [];
            if (!in_array($novoStatus, $permitidos, true)) {
                $this->db->rollBack();
                return ['estado' => 'transicao_invalida', 'status_atual' => $statusAtual];
            }

            $restituidoAgora = false;
            if (
                $novoStatus === 'cancelado'
                && (int) $atual['estoque_baixado'] === 1
                && (int) $atual['estoque_restituido'] === 0
            ) {
                $stmtItens = $this->db->prepare(
                    'SELECT produto_id, quantidade FROM itens_pedido WHERE pedido_id = :id ORDER BY produto_id ASC'
                );
                $stmtItens->execute([':id' => $id]);
                $stmtRepor = $this->db->prepare('UPDATE produtos SET estoque = estoque + :qtd WHERE id = :pid');
                foreach ($stmtItens->fetchAll() as $item) {
                    $stmtRepor->execute([
                        ':qtd' => (int) $item['quantidade'],
                        ':pid' => (int) $item['produto_id'],
                    ]);
                }
                $this->db->prepare("UPDATE pedidos SET status = 'cancelado', estoque_restituido = 1 WHERE id = :id")
                    ->execute([':id' => $id]);
                $restituidoAgora = true;
            } else {
                $this->db->prepare('UPDATE pedidos SET status = :status WHERE id = :id')
                    ->execute([':status' => $novoStatus, ':id' => $id]);
            }

            $this->db->commit();
            return [
                'estado' => 'ok',
                'estoque_restituido_agora' => $restituidoAgora,
                'pedido' => $this->buscarPedidoDetalhe($id),
            ];
        } catch (Throwable $erro) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $erro;
        }
    }
}
