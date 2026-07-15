-- =============================================================
-- Renomear movimento.acessorios para movimento.planos_entrada
-- Campo passa a representar "Planos Entrada" em vez de Acessórios.
-- RENAME COLUMN preserva os dados existentes.
-- Idempotente: pode rodar mais de uma vez sem erro (não falha se
-- a coluna já tiver sido renomeada).
-- =============================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'movimento' AND column_name = 'acessorios'
  ) THEN
    ALTER TABLE movimento RENAME COLUMN acessorios TO planos_entrada;
  END IF;
END $$;

-- Verificação
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'movimento' AND column_name = 'planos_entrada';
