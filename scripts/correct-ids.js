#!/usr/bin/env node
/**
 * correct-ids.js
 * Corrige os IDs hash das tabelas usuario_acesso, movimento e troca
 * para inteiros sequenciais (1, 2, 3...) e reinicia suas sequências.
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env.local") });
const { Client } = require("@neondatabase/serverless");

if (!process.env.DATABASE_URL) {
  console.error("ERRO: DATABASE_URL não encontrada. Configure em .env.local.");
  process.exit(1);
}

async function main() {
  console.log("=== Corrigindo IDs de usuario_acesso, movimento e troca ===");
  console.log("Conectando ao banco de dados...");
  
  const client = new Client(process.env.DATABASE_URL);
  await client.connect();

  try {
    console.log("Iniciando transação de correção de IDs...");
    await client.query("BEGIN");

    // --- A. USUARIO_ACESSO ---
    console.log("  Processando usuario_acesso...");
    await client.query(`
      CREATE TEMP TABLE temp_usuario_acesso AS
      SELECT 
        row_number() OVER (ORDER BY data_hora, id) AS new_id,
        username, data_hora, ip, sucesso
      FROM usuario_acesso;
    `);
    await client.query(`TRUNCATE TABLE usuario_acesso RESTART IDENTITY CASCADE;`);
    await client.query(`
      INSERT INTO usuario_acesso (id, username, data_hora, ip, sucesso)
      SELECT new_id, username, data_hora, ip, sucesso FROM temp_usuario_acesso;
    `);

    // --- B. TROCA ---
    console.log("  Processando troca...");
    await client.query(`
      CREATE TEMP TABLE temp_troca AS
      SELECT 
        row_number() OVER (ORDER BY data, id) AS new_id,
        id_loja, data, id_produto_entrada, quantidade_entrada, codigo_entrada,
        id_produto_saida, quantidade_saida, codigo_saida, usuario, data_atualizacao
      FROM troca;
    `);
    await client.query(`TRUNCATE TABLE troca RESTART IDENTITY CASCADE;`);
    await client.query(`
      INSERT INTO troca (id, id_loja, data, id_produto_entrada, quantidade_entrada, codigo_entrada, id_produto_saida, quantidade_saida, codigo_saida, usuario, data_atualizacao)
      SELECT new_id, id_loja, data, id_produto_entrada, quantidade_entrada, codigo_entrada, id_produto_saida, quantidade_saida, codigo_saida, usuario, data_atualizacao FROM temp_troca;
    `);

    // --- C. MOVIMENTO & MOVIMENTO_PRODUTO ---
    console.log("  Processando movimento e movimento_produto...");
    await client.query(`
      CREATE TEMP TABLE temp_movimento AS
      SELECT 
        row_number() OVER (ORDER BY data, id) AS new_id,
        id AS old_id,
        id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes
      FROM movimento;
    `);
    await client.query(`
      CREATE TEMP TABLE temp_movimento_produto AS
      SELECT 
        map.new_id AS new_id_movimento,
        mp.id_produto,
        mp.quantidade
      FROM movimento_produto mp
      JOIN temp_movimento map ON mp.id_movimento = map.old_id;
    `);

    // Limpar tabelas originais (CASCADE garante a limpeza de movimento_produto)
    await client.query(`TRUNCATE TABLE movimento RESTART IDENTITY CASCADE;`);

    // Inserir movimentos com novos IDs
    await client.query(`
      INSERT INTO movimento (
        id, id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes
      )
      SELECT 
        new_id, id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes
      FROM temp_movimento;
    `);

    // Inserir itens de movimento_produto
    await client.query(`
      INSERT INTO movimento_produto (id_movimento, id_produto, quantidade)
      SELECT new_id_movimento, id_produto, quantidade FROM temp_movimento_produto;
    `);

    // --- D. RESETAR SEQUÊNCIAS ---
    console.log("  Resetando sequências...");
    await client.query(`SELECT setval(pg_get_serial_sequence('usuario_acesso', 'id'), COALESCE(MAX(id), 0) + 1, false) FROM usuario_acesso;`);
    await client.query(`SELECT setval(pg_get_serial_sequence('troca', 'id'), COALESCE(MAX(id), 0) + 1, false) FROM troca;`);
    await client.query(`SELECT setval(pg_get_serial_sequence('movimento', 'id'), COALESCE(MAX(id), 0) + 1, false) FROM movimento;`);
    await client.query(`SELECT setval(pg_get_serial_sequence('movimento_produto', 'id'), COALESCE(MAX(id), 0) + 1, false) FROM movimento_produto;`);

    await client.query("COMMIT");
    console.log("\n✓ Transação concluída com sucesso!");

    // Consultar novos valores das sequências
    const seqsRes = await client.query(`
      SELECT 
        (SELECT COALESCE(MAX(id), 0) + 1 FROM usuario_acesso) AS next_acesso,
        (SELECT COALESCE(MAX(id), 0) + 1 FROM troca) AS next_troca,
        (SELECT COALESCE(MAX(id), 0) + 1 FROM movimento) AS next_movimento
    `);
    const seqs = seqsRes.rows[0];
    console.log(`Próximo ID usuario_acesso: ${seqs.next_acesso}`);
    console.log(`Próximo ID troca:          ${seqs.next_troca}`);
    console.log(`Próximo ID movimento:      ${seqs.next_movimento}`);
    process.exit(0);

  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("\n❌ ERRO FATAL ao executar a transação (alterações desfeitas):", error);
    process.exit(1);
  } finally {
    await client.end().catch(() => {});
  }
}

main();
