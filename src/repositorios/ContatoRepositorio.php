<?php
declare(strict_types=1);

final class ContatoRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function contarRecentesPorIp(string $ipHash, int $minutos): int
    {
        $stmt = $this->db->prepare(
            'SELECT COUNT(*) AS total
             FROM contatos
             WHERE ip_hash = :ip_hash
               AND TIMESTAMPDIFF(SECOND, criado_em, CURRENT_TIMESTAMP) <= :segundos'
        );
        $stmt->execute([
            ':ip_hash' => $ipHash,
            ':segundos' => max(1, $minutos) * 60,
        ]);
        return (int) ($stmt->fetch()['total'] ?? 0);
    }

    public function existeDuplicadoRecente(string $hashEnvio, int $minutos): bool
    {
        $stmt = $this->db->prepare(
            'SELECT 1
             FROM contatos
             WHERE hash_envio = :hash_envio
               AND TIMESTAMPDIFF(SECOND, criado_em, CURRENT_TIMESTAMP) <= :segundos
             LIMIT 1'
        );
        $stmt->execute([
            ':hash_envio' => $hashEnvio,
            ':segundos' => max(1, $minutos) * 60,
        ]);
        return $stmt->fetch() !== false;
    }

    public function registrar(array $dados): array
    {
        $stmt = $this->db->prepare(
            'INSERT INTO contatos (protocolo, nome, email, assunto, mensagem, situacao, hash_envio, ip_hash)
             VALUES (:protocolo, :nome, :email, :assunto, :mensagem, :situacao, :hash_envio, :ip_hash)'
        );
        $stmt->execute([
            ':protocolo' => $dados['protocolo'],
            ':nome' => $dados['nome'],
            ':email' => $dados['email'],
            ':assunto' => $dados['assunto'],
            ':mensagem' => $dados['mensagem'],
            ':situacao' => 'recebido',
            ':hash_envio' => $dados['hash_envio'],
            ':ip_hash' => $dados['ip_hash'],
        ]);

        $id = (int) $this->db->lastInsertId();
        $consulta = $this->db->prepare(
            'SELECT id, protocolo, situacao, criado_em FROM contatos WHERE id = :id'
        );
        $consulta->execute([':id' => $id]);
        $salvo = $consulta->fetch();

        return [
            'id' => (int) ($salvo['id'] ?? $id),
            'protocolo' => (string) ($salvo['protocolo'] ?? $dados['protocolo']),
            'situacao' => (string) ($salvo['situacao'] ?? 'recebido'),
            'criado_em' => (string) ($salvo['criado_em'] ?? gmdate('Y-m-d H:i:s')),
        ];
    }
}
