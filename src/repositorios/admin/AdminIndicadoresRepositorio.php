<?php
declare(strict_types=1);

final class AdminIndicadoresRepositorio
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
}
