<?php
declare(strict_types=1);

require_once __DIR__ . '/admin/AdminIndicadoresRepositorio.php';
require_once __DIR__ . '/admin/AdminProdutosRepositorio.php';
require_once __DIR__ . '/admin/AdminClientesRepositorio.php';
require_once __DIR__ . '/admin/AdminAtendimentoRepositorio.php';
require_once __DIR__ . '/admin/AdminPedidosRepositorio.php';

/**
 * Fachada administrativa que preserva a interface pública atual e compartilha a mesma conexão PDO
 * entre os repositórios especializados por domínio em src/repositorios/admin/.
 */
final class AdminRepositorio
{
    private AdminIndicadoresRepositorio $indicadores;
    private AdminProdutosRepositorio $produtos;
    private AdminClientesRepositorio $clientes;
    private AdminAtendimentoRepositorio $atendimento;
    private AdminPedidosRepositorio $pedidos;

    public function __construct(PDO $db)
    {
        $this->indicadores = new AdminIndicadoresRepositorio($db);
        $this->produtos = new AdminProdutosRepositorio($db);
        $this->clientes = new AdminClientesRepositorio($db);
        $this->atendimento = new AdminAtendimentoRepositorio($db);
        $this->pedidos = new AdminPedidosRepositorio($db);
    }

    public function resumoDashboard(): array
    {
        return $this->indicadores->resumoDashboard();
    }

    public function listarCategorias(): array
    {
        return $this->produtos->listarCategorias();
    }

    public function categoriaExiste(int $categoriaId): bool
    {
        return $this->produtos->categoriaExiste($categoriaId);
    }

    public function buscarProdutoPorId(int $id): ?array
    {
        return $this->produtos->buscarProdutoPorId($id);
    }

    public function listarProdutos(array $filtros): array
    {
        return $this->produtos->listarProdutos($filtros);
    }

    public function criarProduto(array $dados): array
    {
        return $this->produtos->criarProduto($dados);
    }

    public function atualizarProduto(int $id, array $dados): ?array
    {
        return $this->produtos->atualizarProduto($id, $dados);
    }

    public function alterarStatus(int $id, int $ativo): ?array
    {
        return $this->produtos->alterarStatus($id, $ativo);
    }

    public function listarClientes(array $filtros): array
    {
        return $this->clientes->listarClientes($filtros);
    }

    public function buscarClienteSeguro(int $clienteId): ?array
    {
        return $this->clientes->buscarClienteSeguro($clienteId);
    }

    public function listarPedidosCliente(int $clienteId): array
    {
        return $this->clientes->listarPedidosCliente($clienteId);
    }

    public function listarContatos(array $filtros): array
    {
        return $this->atendimento->listarContatos($filtros);
    }

    public function buscarContatoPorId(int $id): ?array
    {
        return $this->atendimento->buscarContatoPorId($id);
    }

    public function atualizarSituacaoContato(int $id, string $situacao): ?array
    {
        return $this->atendimento->atualizarSituacaoContato($id, $situacao);
    }

    public function listarPedidos(array $filtros): array
    {
        return $this->pedidos->listarPedidos($filtros);
    }

    public function buscarPedidoDetalhe(int $id): ?array
    {
        return $this->pedidos->buscarPedidoDetalhe($id);
    }

    public function atualizarStatusPedido(int $id, string $novoStatus, array $transicoesPermitidas): array
    {
        return $this->pedidos->atualizarStatusPedido($id, $novoStatus, $transicoesPermitidas);
    }
}
