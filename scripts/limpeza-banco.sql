-- =============================================================
-- Script de limpeza do banco (estoque-novo)
-- Uso: rode cada bloco como SELECT primeiro para conferir o que
-- seria afetado. Só descomente o DELETE correspondente depois
-- de validar o resultado do SELECT. Faça backup antes
-- (scripts/backup-db.ps1) e rode dentro de uma transação.
-- =============================================================

--BEGIN;

-- -------------------------------------------------------------
-- 1) Fornecedores sem nenhum produto vinculado
-- -------------------------------------------------------------
SELECT * FROM fornecedor
WHERE id NOT IN (SELECT DISTINCT id_fornecedor FROM produto WHERE id_fornecedor IS NOT NULL);

-- DELETE FROM fornecedor
-- WHERE id NOT IN (SELECT DISTINCT id_fornecedor FROM produto WHERE id_fornecedor IS NOT NULL);


-- -------------------------------------------------------------
-- 2) Categorias sem nenhum produto vinculado
-- -------------------------------------------------------------
SELECT * FROM categoria
WHERE id NOT IN (SELECT DISTINCT id_categoria FROM produto WHERE id_categoria IS NOT NULL);

-- DELETE FROM categoria
-- WHERE id NOT IN (SELECT DISTINCT id_categoria FROM produto WHERE id_categoria IS NOT NULL);


-- -------------------------------------------------------------
-- 3) Produtos sem nenhum registro de estoque em qualquer loja
--    (nunca entraram em "estoque" — ex.: cadastrado mas nunca
--    recebeu entrada/transferência)
-- -------------------------------------------------------------
SELECT * FROM produto
WHERE id NOT IN (SELECT DISTINCT id_produto FROM estoque);

-- Cuidado: produto tem FK ON DELETE RESTRICT em movimento_produto,
-- entrada_produto, troca, danificado_produto, transferencia_produto,
-- contagem_produto. Um produto só será removível se também não tiver
-- histórico nessas tabelas. Rode a query abaixo para achar os
-- realmente "órfãos" (sem estoque E sem qualquer histórico):
SELECT p.*
FROM produto p
WHERE NOT EXISTS (SELECT 1 FROM estoque e WHERE e.id_produto = p.id)
  AND NOT EXISTS (SELECT 1 FROM movimento_produto mp WHERE mp.id_produto = p.id)
  AND NOT EXISTS (SELECT 1 FROM entrada_produto ep WHERE ep.id_produto = p.id)
  AND NOT EXISTS (SELECT 1 FROM transferencia_produto tp WHERE tp.id_produto = p.id)
  AND NOT EXISTS (SELECT 1 FROM contagem_produto cp WHERE cp.id_produto = p.id)
  AND NOT EXISTS (SELECT 1 FROM danificado_produto dp WHERE dp.id_produto = p.id)
  AND NOT EXISTS (SELECT 1 FROM troca t WHERE t.id_produto_entrada = p.id OR t.id_produto_saida = p.id);

-- DELETE FROM produto p
-- WHERE NOT EXISTS (SELECT 1 FROM estoque e WHERE e.id_produto = p.id)
--   AND NOT EXISTS (SELECT 1 FROM movimento_produto mp WHERE mp.id_produto = p.id)
--   AND NOT EXISTS (SELECT 1 FROM entrada_produto ep WHERE ep.id_produto = p.id)
--   AND NOT EXISTS (SELECT 1 FROM transferencia_produto tp WHERE tp.id_produto = p.id)
--   AND NOT EXISTS (SELECT 1 FROM contagem_produto cp WHERE cp.id_produto = p.id)
--   AND NOT EXISTS (SELECT 1 FROM danificado_produto dp WHERE dp.id_produto = p.id)
--   AND NOT EXISTS (SELECT 1 FROM troca t WHERE t.id_produto_entrada = p.id OR t.id_produto_saida = p.id);


-- -------------------------------------------------------------
-- 4) Linhas de estoque zeradas (quantidade = 0) — opcional,
--    reduz o tamanho da tabela "estoque" mas perde o histórico
--    de que aquele produto já existiu naquela loja.
-- -------------------------------------------------------------
SELECT * FROM estoque WHERE quantidade = 0;

-- DELETE FROM estoque WHERE quantidade = 0;


-- -------------------------------------------------------------
-- 5) IDs de loja "fantasma" dentro de usuario.lojas
--    (o array não tem FK, então pode ficar com ids de lojas
--    já excluídas)
-- -------------------------------------------------------------
SELECT u.id, u.username, u.lojas
FROM usuario u
WHERE EXISTS (
  SELECT 1 FROM unnest(u.lojas) AS loja_id
  WHERE loja_id NOT IN (SELECT id FROM loja)
);

-- Remove da array apenas os ids que não existem mais em loja:
-- UPDATE usuario u
-- SET lojas = ARRAY(
--   SELECT loja_id FROM unnest(u.lojas) AS loja_id
--   WHERE loja_id IN (SELECT id FROM loja)
-- )
-- WHERE EXISTS (
--   SELECT 1 FROM unnest(u.lojas) AS loja_id
--   WHERE loja_id NOT IN (SELECT id FROM loja)
-- );


-- -------------------------------------------------------------
-- 6) Retenção de log de acessos (usuario_acesso) — ex.: manter
--    só os últimos 6 meses. Ajuste o intervalo conforme a política.
-- -------------------------------------------------------------
SELECT count(*) FROM usuario_acesso
WHERE data_hora < (NOW() AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '6 months';

-- DELETE FROM usuario_acesso
-- WHERE data_hora < (NOW() AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '6 months';


-- -------------------------------------------------------------
-- 7) Retenção de log de erros (log_erro) — ex.: manter só os
--    últimos 3 meses.
-- -------------------------------------------------------------
SELECT count(*) FROM log_erro
WHERE data_hora < (NOW() AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '3 months';

-- DELETE FROM log_erro
-- WHERE data_hora < (NOW() AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '3 months';


-- -------------------------------------------------------------
-- 8) Movimentos "vazios" — todos os valores financeiros zerados,
--    sem despesas/observações e sem nenhum produto vinculado
--    (provavelmente lançamento em branco/duplicado)
-- -------------------------------------------------------------
SELECT m.*
FROM movimento m
WHERE m.movimento_total = 0
  AND m.planos = 0 AND m.criacoes = 0 AND m.planos_entrada = 0
  AND m.costuras = 0 AND m.moda_praia = 0
  AND m.visa_credito = 0 AND m.visa_debito = 0
  AND m.master_credito = 0 AND m.master_debito = 0
  AND m.amex_credito = 0 AND m.hipercard_credito = 0
  AND m.deposito_dinheiro = 0 AND m.deposito_cheque = 0
  AND m.qtde_bones_bordados = 0 AND m.qtde_bones_lisos = 0
  AND m.despesas IS NULL AND m.observacoes IS NULL
  AND NOT EXISTS (SELECT 1 FROM movimento_produto mp WHERE mp.id_movimento = m.id);

-- DELETE FROM movimento m
-- WHERE m.movimento_total = 0
--   AND m.planos = 0 AND m.criacoes = 0 AND m.planos_entrada = 0
--   AND m.costuras = 0 AND m.moda_praia = 0
--   AND m.visa_credito = 0 AND m.visa_debito = 0
--   AND m.master_credito = 0 AND m.master_debito = 0
--   AND m.amex_credito = 0 AND m.hipercard_credito = 0
--   AND m.deposito_dinheiro = 0 AND m.deposito_cheque = 0
--   AND m.qtde_bones_bordados = 0 AND m.qtde_bones_lisos = 0
--   AND m.despesas IS NULL AND m.observacoes IS NULL
--   AND NOT EXISTS (SELECT 1 FROM movimento_produto mp WHERE mp.id_movimento = m.id);


-- -------------------------------------------------------------
-- 9) Registros de entrada/danificado/contagem sem nenhum produto
--    vinculado (cabeçalho criado mas nunca preenchido)
-- -------------------------------------------------------------
SELECT * FROM entrada e
WHERE NOT EXISTS (SELECT 1 FROM entrada_produto ep WHERE ep.id_entrada = e.id);

-- DELETE FROM entrada e
-- WHERE NOT EXISTS (SELECT 1 FROM entrada_produto ep WHERE ep.id_entrada = e.id);

SELECT * FROM danificado d
WHERE NOT EXISTS (SELECT 1 FROM danificado_produto dp WHERE dp.id_danificado = d.id);

-- DELETE FROM danificado d
-- WHERE NOT EXISTS (SELECT 1 FROM danificado_produto dp WHERE dp.id_danificado = d.id);

SELECT * FROM contagem c
WHERE NOT EXISTS (SELECT 1 FROM contagem_produto cp WHERE cp.id_contagem = c.id);

-- DELETE FROM contagem c
-- WHERE NOT EXISTS (SELECT 1 FROM contagem_produto cp WHERE cp.id_contagem = c.id);

SELECT * FROM transferencia t
WHERE NOT EXISTS (SELECT 1 FROM transferencia_produto tp WHERE tp.id_transferencia = t.id);

-- DELETE FROM transferencia t
-- WHERE NOT EXISTS (SELECT 1 FROM transferencia_produto tp WHERE tp.id_transferencia = t.id);


-- -------------------------------------------------------------
-- 10) Produtos com estoque zerado em todas as lojas E sem venda
--     desde 01/01/2026 — não são "órfãos" (têm histórico em
--     movimento_produto/entrada_produto/etc., protegido por FK
--     RESTRICT), então em vez de apagar, marcamos como inativo
--     (requer schema_update3.sql).
-- -------------------------------------------------------------
SELECT p.*
FROM produto p
WHERE p.ativo = TRUE
  AND NOT EXISTS (
    SELECT 1 FROM estoque e WHERE e.id_produto = p.id AND e.quantidade > 0
  )
  AND NOT EXISTS (
    SELECT 1
    FROM movimento_produto mp
    JOIN movimento m ON m.id = mp.id_movimento
    WHERE mp.id_produto = p.id
      AND m.data >= '2025-06-01'
  );

-- UPDATE produto p
-- SET ativo = FALSE
-- WHERE p.ativo = TRUE
--   AND NOT EXISTS (
--     SELECT 1 FROM estoque e WHERE e.id_produto = p.id AND e.quantidade > 0
--   )
--   AND NOT EXISTS (
--     SELECT 1
--     FROM movimento_produto mp
--     JOIN movimento m ON m.id = mp.id_movimento
--     WHERE mp.id_produto = p.id
--       AND m.data >= '2025-06-01'
--   );


-- -------------------------------------------------------------
-- 11) Categorias e fornecedores sem nenhum produto ativo —
--     desativamos em vez de apagar, pois produto tem FK RESTRICT
--     em id_categoria/id_fornecedor (requer schema_update4.sql).
-- -------------------------------------------------------------
SELECT c.*
FROM categoria c
WHERE c.ativo = TRUE
  AND NOT EXISTS (
    SELECT 1 FROM produto p WHERE p.id_categoria = c.id AND p.ativo = TRUE
  );

-- UPDATE categoria c
-- SET ativo = FALSE
-- WHERE c.ativo = TRUE
--   AND NOT EXISTS (
--     SELECT 1 FROM produto p WHERE p.id_categoria = c.id AND p.ativo = TRUE
--   );

SELECT f.*
FROM fornecedor f
WHERE f.ativo = TRUE
  AND NOT EXISTS (
    SELECT 1 FROM produto p WHERE p.id_fornecedor = f.id AND p.ativo = TRUE
  );

-- UPDATE fornecedor f
-- SET ativo = FALSE
-- WHERE f.ativo = TRUE
--   AND NOT EXISTS (
--     SELECT 1 FROM produto p WHERE p.id_fornecedor = f.id AND p.ativo = TRUE
--   );


-- Revise os resultados dos SELECTs acima antes de prosseguir.
-- Depois de descomentar os DELETEs/UPDATEs desejados e rodar, finalize com:
-- COMMIT;
-- ou, para desfazer tudo:
-- ROLLBACK;

--ROLLBACK; -- troque para COMMIT quando estiver pronto para aplicar
