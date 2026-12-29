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
            'SELECT id, nome, email, senha_hash, papel, ativo, sessao_versao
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
            'SELECT id, nome, email, senha_hash, papel, ativo, sessao_versao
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
            'INSERT INTO usuarios (nome, email, senha_hash)
             VALUES (:nome, :email, :senha_hash)'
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
            'sessao_versao' => 1,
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

    /**
     * Atualiza a senha e incrementa sessao_versao, invalidando sessões anteriores em outros dispositivos.
     */
    public function atualizarSenha(int $id, string $senhaHash): int
    {
        $stmt = $this->db->prepare(
            'UPDATE usuarios
             SET senha_hash = :senha_hash, sessao_versao = sessao_versao + 1
             WHERE id = :id'
        );
        $stmt->execute([
            ':senha_hash' => $senhaHash,
            ':id' => $id,
        ]);
        $atual = $this->buscarPorId($id);
        return $atual !== null ? (int) $atual['sessao_versao'] : 1;
    }

    /**
     * Rehash transparente no login (password_needs_rehash) sem derrubar a sessão recém-criada.
     */
    public function rehashSenha(int $id, string $senhaHash): void
    {
        $stmt = $this->db->prepare('UPDATE usuarios SET senha_hash = :senha_hash WHERE id = :id');
        $stmt->execute([':senha_hash' => $senhaHash, ':id' => $id]);
    }

    /**
     * Exclui conta exclusivamente de cliente, anonimizando o resumo de endereço em pedidos históricos.
     */
    public function excluirClienteAtomico(int $id): bool
    {
        $this->db->beginTransaction();
        try {
            $stmtVer = $this->db->prepare('SELECT id, papel FROM usuarios WHERE id = :id FOR UPDATE');
            $stmtVer->execute([':id' => $id]);
            $u = $stmtVer->fetch();
            if ($u === false || $u['papel'] !== 'cliente') {
                $this->db->rollBack();
                return false;
            }

            $this->db->prepare(
                "UPDATE pedidos
                 SET endereco_resumo = 'Endereço removido após exclusão da conta',
                     endereco_id = NULL,
                     usuario_id = NULL
                 WHERE usuario_id = :id"
            )->execute([':id' => $id]);

            $this->db->prepare('DELETE FROM favoritos WHERE usuario_id = :id')->execute([':id' => $id]);
            $this->db->prepare('DELETE FROM enderecos WHERE usuario_id = :id')->execute([':id' => $id]);
            $del = $this->db->prepare("DELETE FROM usuarios WHERE id = :id AND papel = 'cliente'");
            $del->execute([':id' => $id]);

            $this->db->commit();
            return $del->rowCount() === 1;
        } catch (Throwable $erro) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $erro;
        }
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
            'sessao_versao' => (int) ($linha['sessao_versao'] ?? 1),
        ];
    }
}
