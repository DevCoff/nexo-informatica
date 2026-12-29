<?php
declare(strict_types=1);

require_once __DIR__ . '/../repositorios/AdminRepositorio.php';
require_once __DIR__ . '/../repositorios/UsuarioRepositorio.php';

final class AdminServico
{
    public const IMAGENS_PERMITIDAS = [
        'cabo', 'case', 'chip', 'cooler', 'fone', 'hub', 'monitor', 'mouse',
        'note', 'pad', 'pc', 'printer', 'ram', 'router', 'ssd', 'teclado',
    ];

    public const SITUACOES_CONTATO = [
        'recebido', 'em_atendimento', 'respondido', 'arquivado',
    ];

    public const TRANSICOES_PEDIDO = [
        'simulado' => ['pendente', 'confirmado', 'cancelado'],
        'pendente' => ['confirmado', 'cancelado'],
        'confirmado' => ['enviado', 'cancelado'],
        'enviado' => ['entregue'],
        'entregue' => [],
        'cancelado' => [],
    ];

    public function __construct(
        private AdminRepositorio $adminRepo,
        private UsuarioRepositorio $usuarioRepo
    ) {
    }

    public function autorizar(?int $usuarioId): array
    {
        if ($usuarioId === null || $usuarioId <= 0) {
            return ['status' => 401, 'corpo' => ['ok' => false, 'mensagem' => 'Autenticação obrigatória.']];
        }
        $usuario = $this->usuarioRepo->buscarPorId($usuarioId);
        if ($usuario === null || (int) $usuario['ativo'] !== 1 || $usuario['papel'] !== 'admin') {
            return ['status' => 403, 'corpo' => ['ok' => false, 'mensagem' => 'Acesso restrito a administradores.']];
        }
        return [
            'status' => 200,
            'admin' => [
                'id' => (int) $usuario['id'],
                'nome' => (string) $usuario['nome'],
                'email' => (string) $usuario['email'],
                'papel' => 'admin',
            ],
        ];
    }

    public function dashboard(): array
    {
        return [
            'metricas' => $this->adminRepo->resumoDashboard(),
            'categorias' => $this->adminRepo->listarCategorias(),
            'imagens' => self::IMAGENS_PERMITIDAS,
        ];
    }

    public function listarProdutos(array $filtros): array
    {
        return $this->adminRepo->listarProdutos($filtros);
    }

    public function criarProduto(array $entrada): array
    {
        [$dados, $erros] = $this->validarProduto($entrada);
        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos do produto.', 'erros' => $erros]];
        }
        $criado = $this->adminRepo->criarProduto($dados);
        return ['status' => 201, 'corpo' => ['ok' => true, 'produto' => $criado, 'mensagem' => 'Produto cadastrado com sucesso.']];
    }

    public function editarProduto(array $entrada): array
    {
        $id = (int) ($entrada['id'] ?? 0);
        if ($id <= 0 || $this->adminRepo->buscarProdutoPorId($id) === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Produto não encontrado.']];
        }
        [$dados, $erros] = $this->validarProduto($entrada);
        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos do produto.', 'erros' => $erros]];
        }
        $atualizado = $this->adminRepo->atualizarProduto($id, $dados);
        return ['status' => 200, 'corpo' => ['ok' => true, 'produto' => $atualizado, 'mensagem' => 'Produto atualizado com sucesso.']];
    }

    public function alternarStatus(array $entrada): array
    {
        $id = (int) ($entrada['id'] ?? 0);
        $existente = $id > 0 ? $this->adminRepo->buscarProdutoPorId($id) : null;
        if ($existente === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Produto não encontrado.']];
        }
        $novoAtivo = array_key_exists('ativo', $entrada)
            ? ((int) (bool) $entrada['ativo'])
            : ($existente['ativo'] === 1 ? 0 : 1);
        $atualizado = $this->adminRepo->alterarStatus($id, $novoAtivo);
        $rotulo = $novoAtivo === 1 ? 'ativado' : 'desativado';
        return ['status' => 200, 'corpo' => ['ok' => true, 'produto' => $atualizado, 'mensagem' => "Produto $rotulo com sucesso."]];
    }

    public function listarClientes(array $filtros): array
    {
        return $this->adminRepo->listarClientes($filtros);
    }

    public function listarPedidosCliente(int $clienteId): array
    {
        if ($clienteId <= 0) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Cliente não encontrado.']];
        }
        $cliente = $this->adminRepo->buscarClienteSeguro($clienteId);
        if ($cliente === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Cliente não encontrado.']];
        }
        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'cliente' => $cliente,
                'pedidos' => $this->adminRepo->listarPedidosCliente($clienteId),
            ],
        ];
    }

    public function listarContatos(array $filtros): array
    {
        return $this->adminRepo->listarContatos($filtros);
    }

    public function atualizarSituacaoContato(array $entrada): array
    {
        $id = filter_var($entrada['id'] ?? null, FILTER_VALIDATE_INT);
        $situacao = is_string($entrada['situacao'] ?? null) ? trim($entrada['situacao']) : '';

        if ($id === false || (int) $id <= 0 || $this->adminRepo->buscarContatoPorId((int) $id) === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Mensagem não encontrada.']];
        }
        if (!in_array($situacao, self::SITUACOES_CONTATO, true)) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Situação de atendimento inválida.']];
        }

        $atualizado = $this->adminRepo->atualizarSituacaoContato((int) $id, $situacao);
        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'contato' => $atualizado,
                'metricas' => $this->adminRepo->resumoDashboard(),
                'mensagem' => 'Situação da mensagem atualizada com sucesso.',
            ],
        ];
    }

    public function listarPedidos(array $filtros): array
    {
        $dados = $this->adminRepo->listarPedidos($filtros);
        $dados['transicoes'] = self::TRANSICOES_PEDIDO;
        return $dados;
    }

    public function buscarPedidoDetalhe(int $id): array
    {
        if ($id <= 0) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Pedido não encontrado.']];
        }
        $pedido = $this->adminRepo->buscarPedidoDetalhe($id);
        if ($pedido === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Pedido não encontrado.']];
        }
        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'pedido' => $pedido,
                'proximos_status' => self::TRANSICOES_PEDIDO[$pedido['status']] ?? [],
            ],
        ];
    }

    public function atualizarStatusPedido(array $entrada): array
    {
        $id = filter_var($entrada['id'] ?? null, FILTER_VALIDATE_INT);
        $novoStatus = is_string($entrada['status'] ?? null) ? trim($entrada['status']) : '';

        if ($id === false || (int) $id <= 0) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Pedido não encontrado.']];
        }
        if (!in_array($novoStatus, ['pendente', 'confirmado', 'enviado', 'entregue', 'cancelado'], true)) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Situação de pedido inválida.']];
        }

        $res = $this->adminRepo->atualizarStatusPedido((int) $id, $novoStatus, self::TRANSICOES_PEDIDO);
        if ($res['estado'] === 'nao_encontrado') {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Pedido não encontrado.']];
        }
        if ($res['estado'] === 'transicao_invalida') {
            return [
                'status' => 422,
                'corpo' => [
                    'ok' => false,
                    'mensagem' => sprintf(
                        'Transição inválida de "%s" para "%s".',
                        $res['status_atual'],
                        $novoStatus
                    ),
                ],
            ];
        }

        $msg = $res['estoque_restituido_agora']
            ? 'Pedido cancelado e estoque restituído.'
            : 'Situação do pedido atualizada com sucesso.';

        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'pedido' => $res['pedido'],
                'estoque_restituido_agora' => $res['estoque_restituido_agora'],
                'metricas' => $this->adminRepo->resumoDashboard(),
                'mensagem' => $msg,
            ],
        ];
    }

    private function validarProduto(array $entrada): array
    {
        $erros = [];
        $nome = is_string($entrada['nome'] ?? null) ? trim($entrada['nome']) : '';
        $descricao = is_string($entrada['descricao'] ?? null) ? trim($entrada['descricao']) : '';
        $imagem = is_string($entrada['imagem'] ?? null) ? trim($entrada['imagem']) : '';
        $categoriaId = filter_var($entrada['categoria_id'] ?? null, FILTER_VALIDATE_INT);
        $centavos = filter_var($entrada['centavos'] ?? null, FILTER_VALIDATE_INT);
        $estoque = filter_var($entrada['estoque'] ?? null, FILTER_VALIDATE_INT);
        $ativo = array_key_exists('ativo', $entrada) ? ((int) (bool) $entrada['ativo']) : 1;

        if ($nome === '' || !self::utf8Valido($nome) || preg_match('/[\x00-\x1F\x7F]/', $nome) === 1) {
            $erros['nome'] = 'Informe um nome válido.';
        } elseif (self::comprimento($nome) < 2 || self::comprimento($nome) > 120) {
            $erros['nome'] = 'O nome deve ter entre 2 e 120 caracteres.';
        }

        if ($descricao === '' || !self::utf8Valido($descricao) || preg_match('/[\x00-\x1F\x7F]/', $descricao) === 1) {
            $erros['descricao'] = 'Informe uma descrição válida.';
        } elseif (self::comprimento($descricao) < 4 || self::comprimento($descricao) > 255) {
            $erros['descricao'] = 'A descrição deve ter entre 4 e 255 caracteres.';
        }

        if ($categoriaId === false || $categoriaId <= 0 || !$this->adminRepo->categoriaExiste((int) $categoriaId)) {
            $erros['categoria_id'] = 'Selecione uma categoria válida.';
        }

        if (!in_array($imagem, self::IMAGENS_PERMITIDAS, true)) {
            $erros['imagem'] = 'Selecione uma ilustração válida da loja.';
        }

        if ($centavos === false || (int) $centavos <= 0 || (int) $centavos > 99999999) {
            $erros['centavos'] = 'Informe um preço válido maior que zero.';
        }

        if ($estoque === false || (int) $estoque < 0 || (int) $estoque > 999999) {
            $erros['estoque'] = 'O estoque deve ser um número inteiro igual ou maior que zero.';
        }

        return [[
            'categoria_id' => (int) $categoriaId,
            'nome' => $nome,
            'descricao' => $descricao,
            'imagem' => $imagem,
            'centavos' => (int) $centavos,
            'estoque' => (int) $estoque,
            'ativo' => $ativo,
        ], $erros];
    }

    private static function comprimento(string $texto): int
    {
        return function_exists('mb_strlen') ? mb_strlen($texto, 'UTF-8') : strlen($texto);
    }

    private static function utf8Valido(string $texto): bool
    {
        return function_exists('mb_check_encoding')
            ? mb_check_encoding($texto, 'UTF-8')
            : preg_match('//u', $texto) === 1;
    }
}
