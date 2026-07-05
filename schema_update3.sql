-- =============================================================
-- Soft delete de produtos
-- Adiciona produto.ativo para permitir "remover" produtos que
-- têm histórico em movimento_produto/entrada_produto/etc. (FKs
-- ON DELETE RESTRICT impedem apagar essas linhas de verdade).
-- Idempotente: pode rodar mais de uma vez sem erro.
-- =============================================================

ALTER TABLE produto
  ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_produto_ativo ON produto (ativo);

-- Verificação
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'produto' AND column_name = 'ativo';
