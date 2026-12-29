<?php
declare(strict_types=1);

require_once __DIR__ . '/../repositorios/UsuarioRepositorio.php';

final class AutenticacaoServico
{
    private const SENHA_MIN = 12;
    private const SENHA_MAX = 128;
    private const HASH_FICTICIO = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';

    public function __construct(private UsuarioRepositorio $usuarios)
    {
    }

    public static function dadosPublicos(array $usuario): array
    {
        return [
            'id' => (int) $usuario['id'],
            'nome' => (string) $usuario['nome'],
            'email' => (string) $usuario['email'],
            'papel' => (string) $usuario['papel'],
        ];
    }

    public function cadastrar(array $entrada): array
    {
        [$nome, $email, $senha, $erros] = $this->validarDadosCadastro($entrada);
        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos destacados.', 'erros' => $erros]];
        }

        if ($this->usuarios->buscarPorEmail($email) !== null) {
            return [
                'status' => 409,
                'corpo' => [
                    'ok' => false,
                    'mensagem' => 'Não foi possível concluir o cadastro com este e-mail.',
                    'erros' => ['email' => 'Este e-mail já está cadastrado.'],
                ],
            ];
        }

        $hash = password_hash($senha, PASSWORD_DEFAULT);
        try {
            $criado = $this->usuarios->criarCliente($nome, $email, $hash);
        } catch (PDOException $e) {
            if (str_starts_with((string) $e->getCode(), '23')) {
                return [
                    'status' => 409,
                    'corpo' => [
                        'ok' => false,
                        'mensagem' => 'Não foi possível concluir o cadastro com este e-mail.',
                        'erros' => ['email' => 'Este e-mail já está cadastrado.'],
                    ],
                ];
            }
            throw $e;
        }

        return [
            'status' => 201,
            'usuario' => self::dadosPublicos($criado),
            'sessao_versao' => (int) ($criado['sessao_versao'] ?? 1),
        ];
    }

    public function autenticar(array $entrada): array
    {
        $email = is_string($entrada['email'] ?? null) ? strtolower(trim($entrada['email'])) : '';
        $senha = is_string($entrada['senha'] ?? null) ? $entrada['senha'] : '';

        if ($email === '' || $senha === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            return ['status' => 401, 'corpo' => ['ok' => false, 'mensagem' => 'E-mail ou senha inválidos.']];
        }

        $usuario = $this->usuarios->buscarPorEmail($email);
        if ($usuario === null || (int) $usuario['ativo'] !== 1) {
            password_verify($senha, self::HASH_FICTICIO);
            return ['status' => 401, 'corpo' => ['ok' => false, 'mensagem' => 'E-mail ou senha inválidos.']];
        }

        if (!password_verify($senha, $usuario['senha_hash'])) {
            return ['status' => 401, 'corpo' => ['ok' => false, 'mensagem' => 'E-mail ou senha inválidos.']];
        }

        if (password_needs_rehash($usuario['senha_hash'], PASSWORD_DEFAULT)) {
            $this->usuarios->rehashSenha($usuario['id'], password_hash($senha, PASSWORD_DEFAULT));
        }

        return [
            'status' => 200,
            'usuario' => self::dadosPublicos($usuario),
            'sessao_versao' => (int) ($usuario['sessao_versao'] ?? 1),
        ];
    }

    public function atualizarPerfil(int $usuarioId, array $entrada): array
    {
        $erros = [];
        $nome = $this->validarNome($entrada['nome'] ?? null, $erros);
        $email = $this->validarEmail($entrada['email'] ?? null, $erros);

        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos destacados.', 'erros' => $erros]];
        }

        $atual = $this->usuarios->buscarPorId($usuarioId);
        if ($atual === null || (int) $atual['ativo'] !== 1) {
            return ['status' => 401, 'corpo' => ['ok' => false, 'mensagem' => 'Sessão inválida.']];
        }

        $existente = $this->usuarios->buscarPorEmail($email);
        if ($existente !== null && (int) $existente['id'] !== $usuarioId) {
            return [
                'status' => 409,
                'corpo' => [
                    'ok' => false,
                    'mensagem' => 'Não foi possível atualizar o e-mail.',
                    'erros' => ['email' => 'Este e-mail já está em uso por outra conta.'],
                ],
            ];
        }

        $this->usuarios->atualizarPerfil($usuarioId, $nome, $email);
        return [
            'status' => 200,
            'usuario' => [
                'id' => $usuarioId,
                'nome' => $nome,
                'email' => $email,
                'papel' => $atual['papel'],
            ],
        ];
    }

    public function alterarSenha(int $usuarioId, array $entrada): array
    {
        $atualTexto = is_string($entrada['senha_atual'] ?? null) ? $entrada['senha_atual'] : '';
        $nova = is_string($entrada['nova_senha'] ?? null) ? $entrada['nova_senha'] : '';
        $confirmacao = is_string($entrada['confirmacao'] ?? null) ? $entrada['confirmacao'] : '';
        $erros = [];

        if ($atualTexto === '') {
            $erros['senha_atual'] = 'Informe sua senha atual.';
        }
        $this->validarSenhaNova($nova, $confirmacao, 'nova_senha', 'confirmacao', $erros);

        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos destacados.', 'erros' => $erros]];
        }

        $usuario = $this->usuarios->buscarPorId($usuarioId);
        if ($usuario === null || (int) $usuario['ativo'] !== 1) {
            return ['status' => 401, 'corpo' => ['ok' => false, 'mensagem' => 'Sessão inválida.']];
        }

        if (!password_verify($atualTexto, $usuario['senha_hash'])) {
            return [
                'status' => 422,
                'corpo' => [
                    'ok' => false,
                    'mensagem' => 'A senha atual não confere.',
                    'erros' => ['senha_atual' => 'Senha atual incorreta.'],
                ],
            ];
        }

        $novaVersao = $this->usuarios->atualizarSenha($usuarioId, password_hash($nova, PASSWORD_DEFAULT));
        return [
            'status' => 200,
            'sessao_versao' => $novaVersao,
            'corpo' => ['ok' => true, 'mensagem' => 'Senha atualizada com sucesso. Outras sessões anteriores foram encerradas.'],
        ];
    }

    public function excluirConta(int $usuarioId, array $entrada): array
    {
        $senhaAtual = is_string($entrada['senha_atual'] ?? null) ? $entrada['senha_atual'] : '';
        $confirmacao = is_string($entrada['confirmacao_texto'] ?? null) ? strtoupper(trim($entrada['confirmacao_texto'])) : '';
        $erros = [];

        if ($confirmacao !== 'EXCLUIR') {
            $erros['confirmacao_texto'] = 'Digite EXCLUIR para confirmar a remoção definitiva da conta.';
        }
        if ($senhaAtual === '') {
            $erros['senha_atual'] = 'Informe sua senha atual para confirmar a exclusão.';
        }
        if ($erros !== []) {
            return ['status' => 422, 'corpo' => ['ok' => false, 'mensagem' => 'Revise os campos de confirmação.', 'erros' => $erros]];
        }

        $usuario = $this->usuarios->buscarPorId($usuarioId);
        if ($usuario === null || (int) $usuario['ativo'] !== 1) {
            return ['status' => 401, 'corpo' => ['ok' => false, 'mensagem' => 'Sessão inválida.']];
        }
        if ($usuario['papel'] !== 'cliente') {
            return ['status' => 403, 'corpo' => ['ok' => false, 'mensagem' => 'Contas administrativas não podem ser excluídas pela interface comum.']];
        }
        if (!password_verify($senhaAtual, $usuario['senha_hash'])) {
            return [
                'status' => 422,
                'corpo' => [
                    'ok' => false,
                    'mensagem' => 'A senha informada não confere.',
                    'erros' => ['senha_atual' => 'Senha atual incorreta.'],
                ],
            ];
        }

        if (!$this->usuarios->excluirClienteAtomico($usuarioId)) {
            return ['status' => 409, 'corpo' => ['ok' => false, 'mensagem' => 'Não foi possível excluir esta conta.']];
        }

        return [
            'status' => 200,
            'corpo' => [
                'ok' => true,
                'conta_excluida' => true,
                'mensagem' => 'Sua conta e seus dados pessoais vinculados foram excluídos com sucesso.',
            ],
        ];
    }

    private function validarDadosCadastro(array $entrada): array
    {
        $erros = [];
        $nome = $this->validarNome($entrada['nome'] ?? null, $erros);
        $email = $this->validarEmail($entrada['email'] ?? null, $erros);
        $senha = is_string($entrada['senha'] ?? null) ? $entrada['senha'] : '';
        $confirmacao = is_string($entrada['confirmacao'] ?? null) ? $entrada['confirmacao'] : '';
        $this->validarSenhaNova($senha, $confirmacao, 'senha', 'confirmacao', $erros);

        return [$nome, $email, $senha, $erros];
    }

    private function validarNome(mixed $bruto, array &$erros): string
    {
        if (!is_string($bruto) || !self::utf8Valido($bruto)) {
            $erros['nome'] = 'Entrada inválida.';
            return '';
        }
        $valor = trim($bruto);
        $tam = self::comprimento($valor);
        if ($tam === 0) {
            $erros['nome'] = 'Informe seu nome.';
        } elseif (preg_match('/[\x00-\x1F\x7F]/', $valor) === 1) {
            $erros['nome'] = 'O nome contém caracteres não permitidos.';
        } elseif ($tam < 2) {
            $erros['nome'] = 'Informe pelo menos 2 caracteres.';
        } elseif ($tam > 120) {
            $erros['nome'] = 'Use no máximo 120 caracteres.';
        }
        return $valor;
    }

    private function validarEmail(mixed $bruto, array &$erros): string
    {
        if (!is_string($bruto) || !self::utf8Valido($bruto)) {
            $erros['email'] = 'Entrada inválida.';
            return '';
        }
        $valor = strtolower(trim($bruto));
        $tam = self::comprimento($valor);
        if ($tam === 0) {
            $erros['email'] = 'Informe seu e-mail.';
        } elseif (preg_match('/[\x00-\x1F\x7F]/', $valor) === 1 || $tam > 160 || filter_var($valor, FILTER_VALIDATE_EMAIL) === false) {
            $erros['email'] = 'Informe um endereço de e-mail válido.';
        }
        return $valor;
    }

    private function validarSenhaNova(string $senha, string $confirmacao, string $campoSenha, string $campoConf, array &$erros): void
    {
        if (!self::utf8Valido($senha) || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', $senha) === 1) {
            $erros[$campoSenha] = 'A senha contém caracteres não permitidos.';
            return;
        }
        $tam = self::comprimento($senha);
        if ($tam === 0) {
            $erros[$campoSenha] = 'Informe uma senha.';
        } elseif ($tam < self::SENHA_MIN) {
            $erros[$campoSenha] = 'Use pelo menos ' . self::SENHA_MIN . ' caracteres (frases são permitidas).';
        } elseif ($tam > self::SENHA_MAX) {
            $erros[$campoSenha] = 'Use no máximo ' . self::SENHA_MAX . ' caracteres.';
        } elseif (trim($senha) === '') {
            $erros[$campoSenha] = 'A senha não pode conter apenas espaços.';
        }

        if ($confirmacao === '') {
            $erros[$campoConf] = 'Confirme a senha.';
        } elseif (!hash_equals($senha, $confirmacao)) {
            $erros[$campoConf] = 'As senhas não coincidem.';
        }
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
