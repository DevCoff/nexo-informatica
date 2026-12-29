<?php
declare(strict_types=1);

final class AdminRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function resumoDashboard(): array
    {
        $produtosAtivos = (int) $this->db->query('SELECT COUNT(*) FROM produtos WHERE ativo = 1')->fetchColumn();
        $produtosInativos = (int) $this->db->query('SELECT COUNT(*) FROM produtos WHERE ativo = 0')->fetchColumn();
        $semEstoque = (int) $this->db->query('SELECT COUNT(*) FROM produtos WHERE ativo = 1 AND estoque = 0')->fetchColumn();
        $estoqueBaixo = (int) $this->db->query('SELECT COUNT(*) FROM produtos WHERE ativo = 1 AND estoque BETWEEN 1 AND 5')->fetchColumn();
        $totalClientes = (int) $this->db->query("SELECT COUNT(*) FROM usuarios WHERE papel = 'cliente'")->fetchColumn();
        $mensagensPendentes = (int) $this->db->query("SELECT COUNT(*) FROM contatos WHERE situacao IN ('recebido', 'em_atendimento')")->fetchColumn();
        $totalPedidos = (int) $this->db->query('SELECT COUNT(*) FROM pedidos')->fetchColumn();
        $pedidosEmAndamento = (int) $this->db->query("SELECT COUNT(*) FROM pedidos WHERE status IN ('pendente', 'confirmado', 'enviado')")->fetchColumn();
        $totalSimuladoCentavos = (int) $this->db->query(
            "SELECT COALESCE(SUM(total_centavos), 0) FROM pedidos WHERE pagamento_status = 'aprovado' AND status <> 'cancelado'"
        )->fetchColumn();

        return [
            'produtos_ativos' => $produtosAtivos,
            'produtos_inativos' => $produtosInativos,
            'sem_estoque' => $semEstoque,
            'estoque_baixo' => $estoqueBaixo,
            'total_clientes' => $totalClientes,
            'mensagens_pendentes' => $mensagensPendentes,
            'total_pedidos' => $totalPedidos,
            'pedidos_em_andamento' => $pedidosEmAndamento,
            'total_simulado_centavos' => $totalSimuladoCentavos,
        ];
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
        return $item !== false ? $this->normalizarProduto($item) : null;
    }

    public function listarProdutos(array $filtros): array
    {
        $condicoes = [];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $condicoes[] = '(LOWER(p.nome) LIKE :q1 OR LOWER(p.descricao) LIKE :q2)';
            $termo = '%' . (function_exists('mb_strtolower') ? mb_strtolower($busca, 'UTF-8') : strtolower($busca)) . '%';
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
        $porPagina = max(1, min(50, (int) ($filtros['por_pagina'] ?? 12)));
        $pagina = max(1, (int) ($filtros['pagina'] ?? 1));

        $stmtTotal = $this->db->prepare("SELECT COUNT(*) FROM produtos p $where");
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $totalPaginas = max(1, (int) ceil($total / $porPagina));
        $pagina = min($pagina, $totalPaginas);
        $offset = ($pagina - 1) * $porPagina;

        $sql = "SELECT p.id, p.categoria_id, c.nome AS categoria, p.nome, p.descricao, p.imagem, p.centavos, p.estoque, p.ativo
                FROM produtos p
                INNER JOIN categorias c ON c.id = p.categoria_id
                $where
                ORDER BY p.id ASC
                LIMIT $porPagina OFFSET $offset";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $itens = array_map([$this, 'normalizarProduto'], $stmt->fetchAll());

        return [
            'itens' => $itens,
            'total' => $total,
            'pagina' => $pagina,
            'total_paginas' => $totalPaginas,
            'por_pagina' => $porPagina,
        ];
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

    public function listarClientes(array $filtros): array
    {
        $condicoes = ["u.papel = 'cliente'"];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $termo = '%' . self::minusculo($busca) . '%';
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
        $porPagina = max(1, min(50, (int) ($filtros['por_pagina'] ?? 12)));
        $pagina = max(1, (int) ($filtros['pagina'] ?? 1));

        $stmtTotal = $this->db->prepare("SELECT COUNT(*) FROM usuarios u $where");
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $totalPaginas = max(1, (int) ceil($total / $porPagina));
        $pagina = min($pagina, $totalPaginas);
        $offset = ($pagina - 1) * $porPagina;

        $sql = "SELECT u.id, u.nome, u.email, u.ativo, u.criado_em,
                       (SELECT COUNT(*) FROM pedidos p WHERE p.usuario_id = u.id) AS total_pedidos
                FROM usuarios u
                $where
                ORDER BY u.criado_em DESC, u.id DESC
                LIMIT $porPagina OFFSET $offset";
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

        return [
            'itens' => $itens,
            'total' => $total,
            'pagina' => $pagina,
            'total_paginas' => $totalPaginas,
            'por_pagina' => $porPagina,
        ];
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

    public function listarContatos(array $filtros): array
    {
        $condicoes = [];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $termo = '%' . self::minusculo($busca) . '%';
            $condicoes[] = '(LOWER(protocolo) LIKE :q1 OR LOWER(nome) LIKE :q2 OR LOWER(assunto) LIKE :q3)';
            $params[':q1'] = $termo;
            $params[':q2'] = $termo;
            $params[':q3'] = $termo;
        }

        $situacao = (string) ($filtros['situacao'] ?? 'todos');
        if (in_array($situacao, ['recebido', 'em_atendimento', 'respondido', 'arquivado'], true)) {
            $condicoes[] = 'situacao = :situacao';
            $params[':situacao'] = $situacao;
        }

        $where = $condicoes !== [] ? 'WHERE ' . implode(' AND ', $condicoes) : '';
        $porPagina = max(1, min(50, (int) ($filtros['por_pagina'] ?? 10)));
        $pagina = max(1, (int) ($filtros['pagina'] ?? 1));

        $stmtTotal = $this->db->prepare("SELECT COUNT(*) FROM contatos $where");
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $totalPaginas = max(1, (int) ceil($total / $porPagina));
        $pagina = min($pagina, $totalPaginas);
        $offset = ($pagina - 1) * $porPagina;

        $sql = "SELECT id, protocolo, nome, email, assunto, mensagem, situacao, criado_em, atualizado_em
                FROM contatos
                $where
                ORDER BY criado_em DESC, id DESC
                LIMIT $porPagina OFFSET $offset";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $itens = array_map([$this, 'normalizarContato'], $stmt->fetchAll());

        return [
            'itens' => $itens,
            'total' => $total,
            'pagina' => $pagina,
            'total_paginas' => $totalPaginas,
            'por_pagina' => $porPagina,
        ];
    }

    public function buscarContatoPorId(int $id): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT id, protocolo, nome, email, assunto, mensagem, situacao, criado_em, atualizado_em
             FROM contatos
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $item = $stmt->fetch();
        return $item !== false ? $this->normalizarContato($item) : null;
    }

    public function atualizarSituacaoContato(int $id, string $situacao): ?array
    {
        $stmt = $this->db->prepare('UPDATE contatos SET situacao = :situacao WHERE id = :id');
        $stmt->execute([':situacao' => $situacao, ':id' => $id]);
        return $this->buscarContatoPorId($id);
    }

    public function listarPedidos(array $filtros): array
    {
        $condicoes = [];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $termo = '%' . self::minusculo($busca) . '%';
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
        $porPagina = max(1, min(50, (int) ($filtros['por_pagina'] ?? 10)));
        $pagina = max(1, (int) ($filtros['pagina'] ?? 1));

        $stmtTotal = $this->db->prepare(
            "SELECT COUNT(*) FROM pedidos p LEFT JOIN usuarios u ON u.id = p.usuario_id $where"
        );
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $totalPaginas = max(1, (int) ceil($total / $porPagina));
        $pagina = min($pagina, $totalPaginas);
        $offset = ($pagina - 1) * $porPagina;

        $sql = "SELECT p.id, p.codigo, p.status, p.total_centavos, p.metodo_pagamento, p.pagamento_status,
                       p.estoque_baixado, p.estoque_restituido, p.endereco_resumo, p.criado_em, p.atualizado_em,
                       COALESCE(u.nome, 'Conta removida') AS cliente_nome,
                       COALESCE(u.email, '') AS cliente_email,
                       (SELECT COALESCE(SUM(i.quantidade), 0) FROM itens_pedido i WHERE i.pedido_id = p.id) AS total_itens
                FROM pedidos p
                LEFT JOIN usuarios u ON u.id = p.usuario_id
                $where
                ORDER BY p.criado_em DESC, p.id DESC
                LIMIT $porPagina OFFSET $offset";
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

        return [
            'itens' => $itens,
            'total' => $total,
            'pagina' => $pagina,
            'total_paginas' => $totalPaginas,
            'por_pagina' => $porPagina,
        ];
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

    private function normalizarContato(array $c): array
    {
        return [
            'id' => (int) $c['id'],
            'protocolo' => (string) $c['protocolo'],
            'nome' => (string) $c['nome'],
            'email' => (string) $c['email'],
            'assunto' => (string) $c['assunto'],
            'mensagem' => (string) $c['mensagem'],
            'situacao' => (string) $c['situacao'],
            'criado_em' => (string) $c['criado_em'],
            'atualizado_em' => (string) $c['atualizado_em'],
        ];
    }

    private static function minusculo(string $texto): string
    {
        return function_exists('mb_strtolower') ? mb_strtolower($texto, 'UTF-8') : strtolower($texto);
    }

    private function normalizarProduto(array $item): array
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
