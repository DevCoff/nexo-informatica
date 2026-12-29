-- Etapa 5: Campos de pagamento simulado, idempotência e preservação histórica em pedidos
-- Executar sobre o banco já inicializado pela migration 001.

ALTER TABLE pedidos
    ADD COLUMN metodo_pagamento ENUM('pix', 'cartao') NOT NULL DEFAULT 'pix' AFTER total_centavos,
    ADD COLUMN pagamento_status ENUM('aprovado', 'recusado') NOT NULL DEFAULT 'aprovado' AFTER metodo_pagamento,
    ADD COLUMN chave_idempotencia VARCHAR(64) DEFAULT NULL AFTER pagamento_status,
    ADD COLUMN payload_hash CHAR(64) DEFAULT NULL AFTER chave_idempotencia,
    ADD COLUMN estoque_baixado TINYINT(1) NOT NULL DEFAULT 0 AFTER payload_hash,
    ADD COLUMN estoque_restituido TINYINT(1) NOT NULL DEFAULT 0 AFTER estoque_baixado,
    ADD COLUMN endereco_resumo VARCHAR(255) DEFAULT NULL AFTER estoque_restituido,
    ADD UNIQUE KEY uq_pedidos_idempotencia (usuario_id, chave_idempotencia);

ALTER TABLE itens_pedido
    ADD COLUMN produto_nome VARCHAR(120) NOT NULL DEFAULT '' AFTER produto_id;
