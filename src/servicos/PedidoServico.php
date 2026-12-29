<?php
declare(strict_types=1);

require_once __DIR__ . '/../repositorios/PedidoRepositorio.php';
require_once __DIR__ . '/../repositorios/EnderecoRepositorio.php';
require_once __DIR__ . '/EnderecoServico.php';

final class PedidoServico
{
    public const METODOS_PAGAMENTO = ['pix', 'cartao'];
    public const RESULTADOS_SIMULACAO = ['aprovado', 'recusado'];

    public function __construct(
        private PedidoRepositorio $pedidoRepo,
        private EnderecoRepositorio $enderecoRepo
    ) {
    }

    public function listarDoUsuario(int $usuarioId): array
    {
        return $this->pedidoRepo->listarPorUsuario($usuarioId);
    }

    public function buscarDetalheDoUsuario(int $usuarioId, int $pedidoId): array
    {
        if ($pedidoId <= 0) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Pedido não encontrado.']];
        }
        $pedido = $this->pedidoRepo->buscarDoUsuario($usuarioId, $pedidoId);
        if ($pedido === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Pedido não encontrado.']];
        }
        return ['status' => 200, 'corpo' => ['ok' => true, 'pedido' => $pedido]];
    }

    public function criar(int $usuarioId, array $entrada): array
    {
        $erros = [];

        if (($entrada['confirmado'] ?? false) !== true) {
            $erros['confirmado'] = 'Confirme a revisão do pedido antes de concluir.';
        }

        $enderecoId = filter_var($entrada['endereco_id'] ?? null, FILTER_VALIDATE_INT);
        $endereco = ($enderecoId !== false && (int) $enderecoId > 0)
            ? $this->enderecoRepo->buscarDoUsuario($usuarioId, (int) $enderecoId)
            : null;
        if ($endereco === null) {
            $erros['endereco_id'] = 'Selecione um endereço de entrega válido.';
        }

        $metodo = is_string($entrada['metodo_pagamento'] ?? null) ? trim($entrada['metodo_pagamento']) : '';
        if (!in_array($metodo, self::METODOS_PAGAMENTO, true)) {
            $erros['metodo_pagamento'] = 'Escolha uma opção de pagamento simulado válida (Pix ou Cartão).';
        }

        $resultadoSimulacao = is_string($entrada['resultado_simulacao'] ?? null)
            ? trim($entrada['resultado_simulacao'])
            : 'aprovado';
        if (!in_array($resultadoSimulacao, self::RESULTADOS_SIMULACAO, true)) {
            $erros['resultado_simulacao'] = 'Resultado da simulação inválido.';
        }

        $chaveLimpa = is_string($entrada['chave_idempotencia'] ?? null)
            ? trim($entrada['chave_idempotencia'])
            : '';
        if ($chaveLimpa === '' || preg_match('/^[A-Za-z0-9_-]{8,64}$/', $chaveLimpa) !== 1) {
            $erros['chave_idempotencia'] = 'Identificador de idempotência obrigatório (8 a 64 caracteres alfanuméricos, hífen ou sublinhado).';
        }
        $chaveIdempotencia = $chaveLimpa;

        $itensNormalizados = $this->normalizarItens($entrada['itens'] ?? null);
        if ($itensNormalizados === null || $itensNormalizados === []) {
            $erros['itens'] = 'Informe ao menos um produto válido no pedido.';
        }

        if ($erros !== []) {
            return [
                'status' => 422,
                'corpo' => ['ok' => false, 'mensagem' => 'Revise os dados do pedido.', 'erros' => $erros],
            ];
        }

        ksort($itensNormalizados);
        $payloadHash = self::calcularHashPayload((int) $endereco['id'], $metodo, $resultadoSimulacao, $itensNormalizados);

        // Pré-checagem idempotente rápida
        $existente = $this->pedidoRepo->buscarPorIdempotencia($usuarioId, $chaveIdempotencia);
        if ($existente !== null) {
            return self::responderIdempotente($existente, $payloadHash);
        }

        $idsOrdenados = array_keys($itensNormalizados);
        $aprovado = $resultadoSimulacao === 'aprovado';
        $enderecoResumo = EnderecoServico::formatarResumo($endereco);
        $db = $this->pedidoRepo->pdo();

        $db->beginTransaction();
        try {
            $produtosDb = $this->pedidoRepo->bloquearProdutos($idsOrdenados);

            $existente = $this->pedidoRepo->buscarPorIdempotencia($usuarioId, $chaveIdempotencia, true);
            if ($existente !== null) {
                $db->commit();
                return self::responderIdempotente($existente, $payloadHash);
            }

            $totalCentavos = 0;
            $itensParaGravar = [];
            foreach ($itensNormalizados as $produtoId => $quantidade) {
                $prod = $produtosDb[$produtoId] ?? null;
                if ($prod === null || $prod['ativo'] !== 1) {
                    $db->rollBack();
                    return [
                        'status' => 409,
                        'corpo' => ['ok' => false, 'mensagem' => 'Um ou mais produtos do carrinho não estão mais disponíveis.'],
                    ];
                }
                if ($prod['estoque'] < $quantidade) {
                    $db->rollBack();
                    return [
                        'status' => 409,
                        'corpo' => [
                            'ok' => false,
                            'estoque_insuficiente' => true,
                            'mensagem' => sprintf(
                                'Estoque insuficiente para %s (disponível: %d).',
                                $prod['nome'],
                                $prod['estoque']
                            ),
                        ],
                    ];
                }
                $totalCentavos += $prod['centavos'] * $quantidade;
                $itensParaGravar[] = [
                    'produto_id' => $produtoId,
                    'produto_nome' => $prod['nome'],
                    'quantidade' => $quantidade,
                    'preco_unitario_centavos' => $prod['centavos'],
                ];
            }

            if ($aprovado) {
                foreach ($itensParaGravar as $item) {
                    if (!$this->pedidoRepo->baixarEstoque($item['produto_id'], $item['quantidade'])) {
                        $db->rollBack();
                        return [
                            'status' => 409,
                            'corpo' => [
                                'ok' => false,
                                'estoque_insuficiente' => true,
                                'mensagem' => sprintf('Estoque insuficiente para %s.', $item['produto_nome']),
                            ],
                        ];
                    }
                }
            }

            $codigo = 'NEXO-P-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
            $pedidoId = $this->pedidoRepo->inserirPedido([
                'codigo' => $codigo,
                'usuario_id' => $usuarioId,
                'endereco_id' => (int) $endereco['id'],
                'status' => $aprovado ? 'confirmado' : 'cancelado',
                'total_centavos' => $totalCentavos,
                'metodo_pagamento' => $metodo,
                'pagamento_status' => $resultadoSimulacao,
                'chave_idempotencia' => $chaveIdempotencia,
                'payload_hash' => $payloadHash,
                'estoque_baixado' => $aprovado ? 1 : 0,
                'endereco_resumo' => $enderecoResumo,
            ]);
            $this->pedidoRepo->inserirItens($pedidoId, $itensParaGravar);
            $db->commit();

            $criado = $this->pedidoRepo->buscarDoUsuario($usuarioId, $pedidoId);
            return [
                'status' => 201,
                'corpo' => [
                    'ok' => true,
                    'duplicado' => false,
                    'aprovado' => $aprovado,
                    'pedido' => $criado,
                    'mensagem' => $aprovado
                        ? "Pedido simulado $codigo confirmado com sucesso."
                        : "Pagamento simulado recusado ($codigo). Nenhum item foi baixado do estoque e seu carrinho foi preservado.",
                ],
            ];
        } catch (PDOException $erro) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            if ((string) $erro->getCode() === '23000') {
                $existente = $this->pedidoRepo->buscarPorIdempotencia($usuarioId, $chaveIdempotencia);
                if ($existente !== null) {
                    return self::responderIdempotente($existente, $payloadHash);
                }
            }
            throw $erro;
        } catch (Throwable $erro) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $erro;
        }
    }

    private static function calcularHashPayload(int $enderecoId, string $metodo, string $resultado, array $itensOrdenados): string
    {
        return hash('sha256', json_encode([
            'endereco_id' => $enderecoId,
            'metodo_pagamento' => $metodo,
            'resultado_simulacao' => $resultado,
            'itens' => $itensOrdenados,
        ], JSON_THROW_ON_ERROR));
    }

    private static function responderIdempotente(array $existente, string $payloadHash): array
    {
        $hashSalvo = (string) ($existente['_payload_hash'] ?? '');
        unset($existente['_payload_hash']);
        if ($hashSalvo !== '' && !hash_equals($hashSalvo, $payloadHash)) {
            return [
                'status' => 409,
                'corpo' => [
                    'ok' => false,
                    'conflito_idempotencia' => true,
                    'mensagem' => 'Chave de idempotência já utilizada para um pedido com conteúdo diferente.',
                ],
            ];
        }
        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'duplicado' => true,
                'aprovado' => $existente['pagamento_status'] === 'aprovado',
                'pedido' => $existente,
                'mensagem' => 'Pedido já registrado anteriormente.',
            ],
        ];
    }

    /**
     * Extrai somente produto_id e quantidade (ignora quaisquer preços enviados pelo cliente).
     */
    private function normalizarItens(mixed $bruto): ?array
    {
        if (!is_array($bruto) || count($bruto) === 0 || count($bruto) > 50) {
            return null;
        }
        $mapa = [];
        foreach ($bruto as $item) {
            if (!is_array($item)) {
                return null;
            }
            $pid = filter_var($item['produto_id'] ?? null, FILTER_VALIDATE_INT);
            $qtd = filter_var($item['quantidade'] ?? null, FILTER_VALIDATE_INT);
            if ($pid === false || $qtd === false || (int) $pid <= 0 || (int) $qtd <= 0 || (int) $qtd > 999) {
                return null;
            }
            $mapa[(int) $pid] = ($mapa[(int) $pid] ?? 0) + (int) $qtd;
            if ($mapa[(int) $pid] > 999) {
                return null;
            }
        }
        return $mapa;
    }
}
