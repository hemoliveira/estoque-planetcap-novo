-- =============================================================
-- Padronização de data_criacao / data_atualizacao
-- Aplica em todas as tabelas mestre e transacionais.
-- Não altera usuario_acesso (data_hora já é o timestamp do evento).
-- Idempotente: pode rodar mais de uma vez sem erro.
-- =============================================================

-- -------------------------------------------------------------
-- 1. Função de trigger — atualiza data_atualizacao em todo UPDATE
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_data_atualizacao()
RETURNS TRIGGER AS $$
BEGIN
  NEW.data_atualizacao = NOW() AT TIME ZONE 'America/Sao_Paulo';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;


-- -------------------------------------------------------------
-- 2. Adicionar colunas
-- Tabelas que já têm data_atualizacao (produto, movimento, troca)
-- só recebem data_criacao; as demais recebem as duas.
-- -------------------------------------------------------------

-- categoria
ALTER TABLE categoria
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- fornecedor
ALTER TABLE fornecedor
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- loja
ALTER TABLE loja
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- usuario
ALTER TABLE usuario
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- produto (já tem data_atualizacao)
ALTER TABLE produto
  ADD COLUMN IF NOT EXISTS data_criacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');
--ALTER TABLE produto
--  ALTER COLUMN data_atualizacao SET NOT NULL;

-- estoque (PK composta id_loja+id_produto, sem coluna id)
ALTER TABLE estoque
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- movimento (já tem data_atualizacao)
ALTER TABLE movimento
  ADD COLUMN IF NOT EXISTS data_criacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');
ALTER TABLE movimento
  ALTER COLUMN data_atualizacao SET NOT NULL;

-- movimento_produto
ALTER TABLE movimento_produto
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- troca (já tem data_atualizacao)
ALTER TABLE troca
  ADD COLUMN IF NOT EXISTS data_criacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');
ALTER TABLE troca
  ALTER COLUMN data_atualizacao SET NOT NULL;

-- danificado
ALTER TABLE danificado
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- danificado_produto
ALTER TABLE danificado_produto
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- entrada
ALTER TABLE entrada
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- entrada_produto
ALTER TABLE entrada_produto
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- contagem
ALTER TABLE contagem
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');

-- contagem_produto
ALTER TABLE contagem_produto
  ADD COLUMN IF NOT EXISTS data_criacao     TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo'),
  ADD COLUMN IF NOT EXISTS data_atualizacao TIMESTAMP NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Sao_Paulo');


-- -------------------------------------------------------------
-- 3. Triggers — uma por tabela, todas usando a mesma função
-- DROP + CREATE para ser idempotente em qualquer versão do PG
-- (CREATE OR REPLACE TRIGGER só existe a partir do PG 14)
-- -------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_categoria_atualizacao ON categoria;
CREATE TRIGGER trg_categoria_atualizacao
  BEFORE UPDATE ON categoria
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_fornecedor_atualizacao ON fornecedor;
CREATE TRIGGER trg_fornecedor_atualizacao
  BEFORE UPDATE ON fornecedor
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_loja_atualizacao ON loja;
CREATE TRIGGER trg_loja_atualizacao
  BEFORE UPDATE ON loja
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_usuario_atualizacao ON usuario;
CREATE TRIGGER trg_usuario_atualizacao
  BEFORE UPDATE ON usuario
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_produto_atualizacao ON produto;
CREATE TRIGGER trg_produto_atualizacao
  BEFORE UPDATE ON produto
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_estoque_atualizacao ON estoque;
CREATE TRIGGER trg_estoque_atualizacao
  BEFORE UPDATE ON estoque
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_movimento_atualizacao ON movimento;
CREATE TRIGGER trg_movimento_atualizacao
  BEFORE UPDATE ON movimento
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_movimento_produto_atualizacao ON movimento_produto;
CREATE TRIGGER trg_movimento_produto_atualizacao
  BEFORE UPDATE ON movimento_produto
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_troca_atualizacao ON troca;
CREATE TRIGGER trg_troca_atualizacao
  BEFORE UPDATE ON troca
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_danificado_atualizacao ON danificado;
CREATE TRIGGER trg_danificado_atualizacao
  BEFORE UPDATE ON danificado
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_danificado_produto_atualizacao ON danificado_produto;
CREATE TRIGGER trg_danificado_produto_atualizacao
  BEFORE UPDATE ON danificado_produto
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_entrada_atualizacao ON entrada;
CREATE TRIGGER trg_entrada_atualizacao
  BEFORE UPDATE ON entrada
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_entrada_produto_atualizacao ON entrada_produto;
CREATE TRIGGER trg_entrada_produto_atualizacao
  BEFORE UPDATE ON entrada_produto
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_contagem_atualizacao ON contagem;
CREATE TRIGGER trg_contagem_atualizacao
  BEFORE UPDATE ON contagem
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();

DROP TRIGGER IF EXISTS trg_contagem_produto_atualizacao ON contagem_produto;
CREATE TRIGGER trg_contagem_produto_atualizacao
  BEFORE UPDATE ON contagem_produto
  FOR EACH ROW EXECUTE FUNCTION set_data_atualizacao();


-- -------------------------------------------------------------
-- 4. Verificação — confirma que todas as tabelas (exceto
-- usuario_acesso) têm as duas colunas
-- -------------------------------------------------------------
SELECT table_name,
       bool_or(column_name = 'data_criacao')     AS tem_data_criacao,
       bool_or(column_name = 'data_atualizacao') AS tem_data_atualizacao
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name NOT IN ('usuario_acesso')
GROUP BY table_name
ORDER BY table_name;