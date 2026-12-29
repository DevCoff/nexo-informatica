-- Etapa 06B: Versionamento de sessões por usuário para invalidação imediata após troca de senha ou revogação.
-- Executar sobre o banco já atualizado pela migration 002.

ALTER TABLE usuarios
    ADD COLUMN sessao_versao INT UNSIGNED NOT NULL DEFAULT 1 AFTER ativo;
