<?php
declare(strict_types=1);

final class EnderecoRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function listarPorUsuario(int $usuarioId): array
    {
        $stmt = $this->db->prepare(
            'SELECT id, usuario_id, rotulo, cep, logradouro, numero, complemento, bairro, cidade, uf, principal, criado_em, atualizado_em
             FROM enderecos
             WHERE usuario_id = :uid
             ORDER BY principal DESC, id DESC'
        );
        $stmt->execute([':uid' => $usuarioId]);
        return array_map([$this, 'normalizar'], $stmt->fetchAll());
    }

    public function buscarDoUsuario(int $usuarioId, int $id): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT id, usuario_id, rotulo, cep, logradouro, numero, complemento, bairro, cidade, uf, principal, criado_em, atualizado_em
             FROM enderecos
             WHERE id = :id AND usuario_id = :uid
             LIMIT 1'
        );
        $stmt->execute([':id' => $id, ':uid' => $usuarioId]);
        $item = $stmt->fetch();
        return $item !== false ? $this->normalizar($item) : null;
    }

    public function contarPorUsuario(int $usuarioId): int
    {
        $stmt = $this->db->prepare('SELECT COUNT(*) FROM enderecos WHERE usuario_id = :uid');
        $stmt->execute([':uid' => $usuarioId]);
        return (int) $stmt->fetchColumn();
    }

    public function criar(int $usuarioId, array $dados): array
    {
        $this->db->beginTransaction();
        try {
            $principal = $dados['principal'] ? 1 : 0;
            if ($principal === 0 && $this->contarPorUsuario($usuarioId) === 0) {
                $principal = 1;
            }
            if ($principal === 1) {
                $this->db->prepare('UPDATE enderecos SET principal = 0 WHERE usuario_id = :uid')
                    ->execute([':uid' => $usuarioId]);
            }

            $stmt = $this->db->prepare(
                'INSERT INTO enderecos (usuario_id, rotulo, cep, logradouro, numero, complemento, bairro, cidade, uf, principal)
                 VALUES (:uid, :rotulo, :cep, :logradouro, :numero, :complemento, :bairro, :cidade, :uf, :principal)'
            );
            $stmt->execute([
                ':uid' => $usuarioId,
                ':rotulo' => $dados['rotulo'],
                ':cep' => $dados['cep'],
                ':logradouro' => $dados['logradouro'],
                ':numero' => $dados['numero'],
                ':complemento' => $dados['complemento'],
                ':bairro' => $dados['bairro'],
                ':cidade' => $dados['cidade'],
                ':uf' => $dados['uf'],
                ':principal' => $principal,
            ]);
            $id = (int) $this->db->lastInsertId();
            $this->db->commit();
        } catch (Throwable $erro) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $erro;
        }

        return $this->buscarDoUsuario($usuarioId, $id) ?? [];
    }

    public function atualizar(int $usuarioId, int $id, array $dados): ?array
    {
        if ($this->buscarDoUsuario($usuarioId, $id) === null) {
            return null;
        }

        $this->db->beginTransaction();
        try {
            $principal = $dados['principal'] ? 1 : 0;
            if ($principal === 1) {
                $this->db->prepare('UPDATE enderecos SET principal = 0 WHERE usuario_id = :uid')
                    ->execute([':uid' => $usuarioId]);
            }

            $stmt = $this->db->prepare(
                'UPDATE enderecos
                 SET rotulo = :rotulo, cep = :cep, logradouro = :logradouro, numero = :numero,
                     complemento = :complemento, bairro = :bairro, cidade = :cidade, uf = :uf, principal = :principal
                 WHERE id = :id AND usuario_id = :uid'
            );
            $stmt->execute([
                ':rotulo' => $dados['rotulo'],
                ':cep' => $dados['cep'],
                ':logradouro' => $dados['logradouro'],
                ':numero' => $dados['numero'],
                ':complemento' => $dados['complemento'],
                ':bairro' => $dados['bairro'],
                ':cidade' => $dados['cidade'],
                ':uf' => $dados['uf'],
                ':principal' => $principal,
                ':id' => $id,
                ':uid' => $usuarioId,
            ]);
            $this->db->commit();
        } catch (Throwable $erro) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $erro;
        }

        return $this->buscarDoUsuario($usuarioId, $id);
    }

    public function definirPrincipal(int $usuarioId, int $id): ?array
    {
        if ($this->buscarDoUsuario($usuarioId, $id) === null) {
            return null;
        }

        $this->db->beginTransaction();
        try {
            $this->db->prepare('UPDATE enderecos SET principal = 0 WHERE usuario_id = :uid')
                ->execute([':uid' => $usuarioId]);
            $this->db->prepare('UPDATE enderecos SET principal = 1 WHERE id = :id AND usuario_id = :uid')
                ->execute([':id' => $id, ':uid' => $usuarioId]);
            $this->db->commit();
        } catch (Throwable $erro) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $erro;
        }

        return $this->buscarDoUsuario($usuarioId, $id);
    }

    private function normalizar(array $e): array
    {
        return [
            'id' => (int) $e['id'],
            'rotulo' => (string) $e['rotulo'],
            'cep' => (string) $e['cep'],
            'logradouro' => (string) $e['logradouro'],
            'numero' => (string) $e['numero'],
            'complemento' => $e['complemento'] !== null ? (string) $e['complemento'] : '',
            'bairro' => (string) $e['bairro'],
            'cidade' => (string) $e['cidade'],
            'uf' => (string) $e['uf'],
            'principal' => (int) $e['principal'],
        ];
    }
}
