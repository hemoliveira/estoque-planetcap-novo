-- =============================================================
-- Campo "Costuras Entrada" em movimento
-- Novo campo monetário, ao lado de costuras, para registrar
-- entradas separadas de costura no movimento diário.
-- Idempotente: pode rodar mais de uma vez sem erro.
-- =============================================================

ALTER TABLE movimento
  ADD COLUMN IF NOT EXISTS costuras_entrada NUMERIC(10,2) DEFAULT 0;

-- Verificação
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'movimento' AND column_name = 'costuras_entrada';
