<?php
declare(strict_types=1);

require_once __DIR__ . '/../repositorios/EnderecoRepositorio.php';

final class EnderecoServico
{
    public const UFS_VALIDAS = [
        'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
        'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
        'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
    ];

    public function __construct(private EnderecoRepositorio $repo)
    {
    }

    public function listar(int $usuarioId): array
    {
        return $this->repo->listarPorUsuario($usuarioId);
    }

    public function criar(int $usuarioId, array $entrada): array
    {
        [$dados, $erros] = $this->validar($entrada);
        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos do endereço.', 'erros' => $erros]];
        }
        $criado = $this->repo->criar($usuarioId, $dados);
        return [
            'status' => 201,
            'corpo' => [
                'ok' => true,
                'endereco' => $criado,
                'enderecos' => $this->repo->listarPorUsuario($usuarioId),
                'mensagem' => 'Endereço cadastrado com sucesso.',
            ],
        ];
    }

    public function editar(int $usuarioId, array $entrada): array
    {
        $id = filter_var($entrada['id'] ?? null, FILTER_VALIDATE_INT);
        if ($id === false || (int) $id <= 0 || $this->repo->buscarDoUsuario($usuarioId, (int) $id) === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Endereço não encontrado.']];
        }
        [$dados, $erros] = $this->validar($entrada);
        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos do endereço.', 'erros' => $erros]];
        }
        $atualizado = $this->repo->atualizar($usuarioId, (int) $id, $dados);
        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'endereco' => $atualizado,
                'enderecos' => $this->repo->listarPorUsuario($usuarioId),
                'mensagem' => 'Endereço atualizado com sucesso.',
            ],
        ];
    }

    public function definirPrincipal(int $usuarioId, array $entrada): array
    {
        $id = filter_var($entrada['id'] ?? null, FILTER_VALIDATE_INT);
        if ($id === false || (int) $id <= 0) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Endereço não encontrado.']];
        }
        $atualizado = $this->repo->definirPrincipal($usuarioId, (int) $id);
        if ($atualizado === null) {
            return ['status' => 404, 'corpo' => ['ok' => false, 'mensagem' => 'Endereço não encontrado.']];
        }
        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'endereco' => $atualizado,
                'enderecos' => $this->repo->listarPorUsuario($usuarioId),
                'mensagem' => 'Endereço principal atualizado.',
            ],
        ];
    }

    public static function formatarResumo(array $e): string
    {
        $cep = (string) ($e['cep'] ?? '');
        $cepFmt = strlen($cep) === 8 ? substr($cep, 0, 5) . '-' . substr($cep, 5) : $cep;
        $comp = trim((string) ($e['complemento'] ?? ''));
        $partes = [
            trim((string) ($e['rotulo'] ?? 'Entrega')) . ' — ' . trim((string) ($e['logradouro'] ?? '')) . ', ' . trim((string) ($e['numero'] ?? '')),
        ];
        if ($comp !== '') {
            $partes[0] .= ' (' . $comp . ')';
        }
        $partes[] = trim((string) ($e['bairro'] ?? ''));
        $partes[] = trim((string) ($e['cidade'] ?? '')) . '/' . trim((string) ($e['uf'] ?? ''));
        $partes[] = 'CEP ' . $cepFmt;

        $resumo = implode(', ', array_filter($partes));
        if (function_exists('mb_substr')) {
            return mb_substr($resumo, 0, 255, 'UTF-8');
        }
        return substr($resumo, 0, 255);
    }

    private function validar(array $entrada): array
    {
        $erros = [];
        $rotulo = is_string($entrada['rotulo'] ?? null) ? trim($entrada['rotulo']) : '';
        if ($rotulo === '') {
            $rotulo = 'Principal';
        }
        $cepBruto = is_string($entrada['cep'] ?? null) ? $entrada['cep'] : '';
        $cep = preg_replace('/\D+/', '', $cepBruto) ?? '';
        $logradouro = is_string($entrada['logradouro'] ?? null) ? trim($entrada['logradouro']) : '';
        $numero = is_string($entrada['numero'] ?? null) ? trim($entrada['numero']) : '';
        $complemento = is_string($entrada['complemento'] ?? null) ? trim($entrada['complemento']) : '';
        $bairro = is_string($entrada['bairro'] ?? null) ? trim($entrada['bairro']) : '';
        $cidade = is_string($entrada['cidade'] ?? null) ? trim($entrada['cidade']) : '';
        $uf = strtoupper(is_string($entrada['uf'] ?? null) ? trim($entrada['uf']) : '');
        $principal = !empty($entrada['principal']);

        if (!self::textoValido($rotulo, 2, 40)) {
            $erros['rotulo'] = 'O rótulo deve ter entre 2 e 40 caracteres.';
        }
        if (strlen($cep) !== 8) {
            $erros['cep'] = 'Informe um CEP válido com 8 dígitos.';
        }
        if (!self::textoValido($logradouro, 3, 140)) {
            $erros['logradouro'] = 'Informe o logradouro (entre 3 e 140 caracteres).';
        }
        if (!self::textoValido($numero, 1, 20)) {
            $erros['numero'] = 'Informe o número (até 20 caracteres).';
        }
        if ($complemento !== '' && !self::textoValido($complemento, 1, 80)) {
            $erros['complemento'] = 'O complemento deve ter no máximo 80 caracteres.';
        }
        if (!self::textoValido($bairro, 2, 80)) {
            $erros['bairro'] = 'Informe o bairro (entre 2 e 80 caracteres).';
        }
        if (!self::textoValido($cidade, 2, 80)) {
            $erros['cidade'] = 'Informe a cidade (entre 2 e 80 caracteres).';
        }
        if (!in_array($uf, self::UFS_VALIDAS, true)) {
            $erros['uf'] = 'Selecione uma UF válida.';
        }

        return [[
            'rotulo' => $rotulo,
            'cep' => $cep,
            'logradouro' => $logradouro,
            'numero' => $numero,
            'complemento' => $complemento !== '' ? $complemento : null,
            'bairro' => $bairro,
            'cidade' => $cidade,
            'uf' => $uf,
            'principal' => $principal,
        ], $erros];
    }

    private static function textoValido(string $texto, int $min, int $max): bool
    {
        $utf8 = function_exists('mb_check_encoding')
            ? mb_check_encoding($texto, 'UTF-8')
            : preg_match('//u', $texto) === 1;
        if (!$utf8 || preg_match('/[\x00-\x1F\x7F]/', $texto) === 1) {
            return false;
        }
        $len = function_exists('mb_strlen') ? mb_strlen($texto, 'UTF-8') : strlen($texto);
        return $len >= $min && $len <= $max;
    }
}
