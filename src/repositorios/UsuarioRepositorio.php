<?php
declare(strict_types=1);

final class UsuarioRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function buscarPorEmail(string $email): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT id, nome, email, senha_hash, papel, ativo
             FROM usuarios
             WHERE email = :email
             LIMIT 1'
        );
        $stmt->execute([':email' => $email]);
        $linha = $stmt->fetch();
        return $linha !== false ? $this->normalizar($linha) : null;
    }

    public function buscarPorId(int $id): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT id, nome, email, senha_hash, papel, ativo
             FROM usuarios
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $linha = $stmt->fetch();
        return $linha !== false ? $this->normalizar($linha) : null;
    }

    public function criarCliente(string $nome, string $email, string $senhaHash): array
    {
        $stmt = $this->db->prepare(
            "INSERT INTO usuarios (nome, email, senha_hash, papel, ativo)
             VALUES (:nome, :email, :senha_hash, 'cliente', 1)"
        );
        $stmt->execute([
            ':nome' => $nome,
            ':email' => $email,
            ':senha_hash' => $senhaHash,
        ]);
        return [
            'id' => (int) $this->db->lastInsertId(),
            'nome' => $nome,
            'email' => $email,
            'papel' => 'cliente',
            'ativo' => 1,
        ];
    }

    public function atualizarPerfil(int $id, string $nome, string $email): void
    {
        $stmt = $this->db->prepare(
            'UPDATE usuarios SET nome = :nome, email = :email WHERE id = :id'
        );
        $stmt->execute([
            ':nome' => $nome,
            ':email' => $email,
            ':id' => $id,
        ]);
    }

    public function atualizarSenha(int $id, string $senhaHash): void
    {
        $stmt = $this->db->prepare(
            'UPDATE usuarios SET senha_hash = :senha_hash WHERE id = :id'
        );
        $stmt->execute([
            ':senha_hash' => $senhaHash,
            ':id' => $id,
        ]);
    }

    private function normalizar(array $linha): array
    {
        return [
            'id' => (int) $linha['id'],
            'nome' => (string) $linha['nome'],
            'email' => (string) $linha['email'],
            'senha_hash' => (string) $linha['senha_hash'],
            'papel' => (string) $linha['papel'],
            'ativo' => (int) $linha['ativo'],
        ];
    }
}
