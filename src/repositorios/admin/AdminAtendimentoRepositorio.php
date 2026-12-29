<?php
declare(strict_types=1);

require_once __DIR__ . '/AdminConsultaHelper.php';

final class AdminAtendimentoRepositorio
{
    public function __construct(private PDO $db)
    {
    }

    public function listarContatos(array $filtros): array
    {
        $condicoes = [];
        $params = [];

        $busca = trim((string) ($filtros['q'] ?? ''));
        if ($busca !== '') {
            $termo = '%' . AdminConsultaHelper::minusculo($busca) . '%';
            $condicoes[] = '(LOWER(protocolo) LIKE :q1 OR LOWER(nome) LIKE :q2 OR LOWER(assunto) LIKE :q3)';
            $params[':q1'] = $termo;
            $params[':q2'] = $termo;
            $params[':q3'] = $termo;
        }

        $situacao = (string) ($filtros['situacao'] ?? 'todos');
        if (in_array($situacao, ['recebido', 'em_atendimento', 'respondido', 'arquivado'], true)) {
            $condicoes[] = 'situacao = :situacao';
            $params[':situacao'] = $situacao;
        }

        $where = $condicoes !== [] ? 'WHERE ' . implode(' AND ', $condicoes) : '';
        $stmtTotal = $this->db->prepare("SELECT COUNT(*) FROM contatos $where");
        $stmtTotal->execute($params);
        $total = (int) $stmtTotal->fetchColumn();

        $pag = AdminConsultaHelper::paginar($total, $filtros, 10);
        $sql = "SELECT id, protocolo, nome, email, assunto, mensagem, situacao, criado_em, atualizado_em
                FROM contatos
                $where
                ORDER BY criado_em DESC, id DESC
                LIMIT {$pag['por_pagina']} OFFSET {$pag['offset']}";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $itens = array_map([$this, 'normalizar'], $stmt->fetchAll());

        return AdminConsultaHelper::respostaPaginada($itens, $total, $pag);
    }

    public function buscarContatoPorId(int $id): ?array
    {
        $stmt = $this->db->prepare(
            'SELECT id, protocolo, nome, email, assunto, mensagem, situacao, criado_em, atualizado_em
             FROM contatos
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $item = $stmt->fetch();
        return $item !== false ? $this->normalizar($item) : null;
    }

    public function atualizarSituacaoContato(int $id, string $situacao): ?array
    {
        $stmt = $this->db->prepare('UPDATE contatos SET situacao = :situacao WHERE id = :id');
        $stmt->execute([':situacao' => $situacao, ':id' => $id]);
        return $this->buscarContatoPorId($id);
    }

    private function normalizar(array $c): array
    {
        return [
            'id' => (int) $c['id'],
            'protocolo' => (string) $c['protocolo'],
            'nome' => (string) $c['nome'],
            'email' => (string) $c['email'],
            'assunto' => (string) $c['assunto'],
            'mensagem' => (string) $c['mensagem'],
            'situacao' => (string) $c['situacao'],
            'criado_em' => (string) $c['criado_em'],
            'atualizado_em' => (string) $c['atualizado_em'],
        ];
    }
}
