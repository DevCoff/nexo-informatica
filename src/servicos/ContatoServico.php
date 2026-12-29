<?php
declare(strict_types=1);

require_once __DIR__ . '/../repositorios/ContatoRepositorio.php';

final class ContatoServico
{
    private const LIMITES = [
        'nome' => [2, 80],
        'email' => [5, 120],
        'assunto' => [3, 100],
        'mensagem' => [10, 1000],
    ];

    private const MAX_ENVIOS_JANELA = 5;
    private const JANELA_RATE_MINUTOS = 15;
    private const JANELA_DUPLICADO_MINUTOS = 10;

    public function __construct(private ?ContatoRepositorio $repositorio = null)
    {
    }

    public static function validar(array $entrada): array
    {
        $dados = [];
        $erros = [];

        foreach (self::LIMITES as $campo => [$min, $max]) {
            $bruto = $entrada[$campo] ?? '';
            if (!is_string($bruto) || !self::utf8Valido($bruto)) {
                $erros[$campo] = 'Entrada inválida.';
                continue;
            }
            $valor = trim($bruto);
            $dados[$campo] = $valor;
            $tam = self::comprimento($valor);

            if ($tam === 0) {
                $erros[$campo] = 'Este campo é obrigatório.';
                continue;
            }
            if (self::contemControle($valor, $campo === 'mensagem')) {
                $erros[$campo] = 'O texto contém caracteres não permitidos.';
                continue;
            }
            if ($tam < $min) {
                $erros[$campo] = "Informe pelo menos $min caracteres.";
                continue;
            }
            if ($tam > $max) {
                $erros[$campo] = "Use no máximo $max caracteres.";
                continue;
            }
        }

        if (!isset($erros['email']) && filter_var($dados['email'], FILTER_VALIDATE_EMAIL) === false) {
            $erros['email'] = 'Informe um endereço de e-mail válido.';
        }

        return [$dados, $erros];
    }

    public function processar(array $entrada, string $ipCliente): array
    {
        [$dados, $erros] = self::validar($entrada);
        if ($erros !== []) {
            return [
                'status' => 422,
                'corpo' => [
                    'ok' => false,
                    'mensagem' => 'Revise os campos destacados antes de tentar novamente.',
                    'erros' => $erros,
                ],
            ];
        }

        if ($this->repositorio === null) {
            return [
                'status' => 503,
                'corpo' => [
                    'ok' => false,
                    'indisponivel' => true,
                    'mensagem' => 'Os dados foram validados, mas o envio real de mensagens ainda está indisponível porque o banco de dados não está configurado.',
                ],
            ];
        }

        $ipHash = hash('sha256', trim($ipCliente) !== '' ? trim($ipCliente) : 'desconhecido');
        if ($this->repositorio->contarRecentesPorIp($ipHash, self::JANELA_RATE_MINUTOS) >= self::MAX_ENVIOS_JANELA) {
            return [
                'status' => 429,
                'corpo' => [
                    'ok' => false,
                    'mensagem' => 'Limite temporário de envios atingido. Aguarde alguns minutos antes de tentar novamente.',
                ],
            ];
        }

        $hashEnvio = hash('sha256', implode('|', [
            strtolower($dados['email']),
            strtolower($dados['assunto']),
            preg_replace('/\s+/', ' ', strtolower($dados['mensagem'])) ?? strtolower($dados['mensagem']),
        ]));

        if ($this->repositorio->existeDuplicadoRecente($hashEnvio, self::JANELA_DUPLICADO_MINUTOS)) {
            return [
                'status' => 409,
                'corpo' => [
                    'ok' => false,
                    'duplicado' => true,
                    'mensagem' => 'Esta mensagem já foi registrada recentemente. Evite reenviar o mesmo conteúdo.',
                ],
            ];
        }

        $protocolo = 'NEXO-' . gmdate('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $salvo = $this->repositorio->registrar([
            'protocolo' => $protocolo,
            'nome' => $dados['nome'],
            'email' => $dados['email'],
            'assunto' => $dados['assunto'],
            'mensagem' => $dados['mensagem'],
            'hash_envio' => $hashEnvio,
            'ip_hash' => $ipHash,
        ]);

        return [
            'status' => 201,
            'corpo' => [
                'ok' => true,
                'protocolo' => $salvo['protocolo'],
                'criado_em' => $salvo['criado_em'],
                'situacao' => $salvo['situacao'],
                'mensagem' => 'Mensagem registrada para atendimento acadêmico. Protocolo: ' . $salvo['protocolo'] . '.',
            ],
        ];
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

    private static function contemControle(string $texto, bool $permitirQuebra): bool
    {
        $padrao = $permitirQuebra ? '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/' : '/[\x00-\x1F\x7F]/';
        return preg_match($padrao, $texto) === 1;
    }
}
