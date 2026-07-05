-- =============================================================
-- Soft delete de categoria e fornecedor
-- Mesmo padrão de produto.ativo (schema_update3.sql): permite
-- "remover" categorias/fornecedores referenciados por produtos
-- (FK ON DELETE RESTRICT impede apagar essas linhas de verdade).
-- Idempotente: pode rodar mais de uma vez sem erro.
-- =============================================================

ALTER TABLE categoria
  ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_categoria_ativo ON categoria (ativo);

ALTER TABLE fornecedor
  ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_fornecedor_ativo ON fornecedor (ativo);

-- Verificação
SELECT table_name, column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name IN ('categoria', 'fornecedor') AND column_name = 'ativo';
