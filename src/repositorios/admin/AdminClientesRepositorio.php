<?php
declare(strict_types=1);

require_once __DIR__ . '/AdminConsultaHelper.php';

final class AdminClientesRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function listarClientes(array $filtros): array
    {
        $condicoes = ["u.papel = 'cliente'"];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $termo = '%' . AdminConsultaHelper::minusculo($busca) . '%';
            $condicoes[] = '(LOWER(u.nome) LIKE :q1 OR LOWER(u.email) LIKE :q2)';
            $params[':q1'] = $termo;
            $params[':q2'] = $termo;
        }

        $situacao = (string) ($filtros['situacao'] ?? 'todos');
        if ($situacao === 'ativos') {
            $condicoes[] = 'u.ativo = 1';
        } elseif ($situacao === 'inativos') {
            $condicoes[] = 'u.ativo = 0';
        }

        $where = 'WHERE ' . implode(' AND ', $condicoes);
        $stmtTotal = $this->db->prepare("SELECT COUNT(*) FROM usuarios u $where");
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $pag = AdminConsultaHelper::paginar($total, $filtros, 12);
        $sql = "SELECT u.id, u.nome, u.email, u.ativo, u.criado_em,
                       (SELECT COUNT(*) FROM pedidos p WHERE p.usuario_id = u.id) AS total_pedidos
                FROM usuarios u
                $where
                ORDER BY u.criado_em DESC, u.id DESC
                LIMIT {$pag['por_pagina']} OFFSET {$pag['offset']}";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $itens = array_map(static fn (array $c): array => [
            'id' => (int) $c['id'],
            'nome' => (string) $c['nome'],
            'email' => (string) $c['email'],
            'ativo' => (int) $c['ativo'],
            'criado_em' => (string) $c['criado_em'],
            'total_pedidos' => (int) $c['total_pedidos'],
        ], $stmt->fetchAll());

        return AdminConsultaHelper::respostaPaginada($itens, $total, $pag);
    }

    public function buscarClienteSeguro(int $clienteId): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT id, nome, email, ativo, criado_em
             FROM usuarios
             WHERE id = :id AND papel = 'cliente'
             LIMIT 1"
        );
        $stmt->execute([':id' => $clienteId]);
        $c = $stmt->fetch();
        if ($c === false) {
            return null;
        }
        return [
            'id' => (int) $c['id'],
            'nome' => (string) $c['nome'],
            'email' => (string) $c['email'],
            'ativo' => (int) $c['ativo'],
            'criado_em' => (string) $c['criado_em'],
        ];
    }

    public function listarPedidosCliente(int $clienteId): array
    {
        $stmt = $this->db->prepare(
            'SELECT id, codigo, status, total_centavos, criado_em
             FROM pedidos
             WHERE usuario_id = :usuario_id
             ORDER BY criado_em DESC, id DESC
             LIMIT 20'
        );
        $stmt->execute([':usuario_id' => $clienteId]);
        return array_map(static fn (array $p): array => [
            'id' => (int) $p['id'],
            'codigo' => (string) $p['codigo'],
            'status' => (string) $p['status'],
            'total_centavos' => (int) $p['total_centavos'],
            'criado_em' => (string) $p['criado_em'],
        ], $stmt->fetchAll());
    }
}
