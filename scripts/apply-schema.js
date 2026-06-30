#!/usr/bin/env node
/**
 * apply-schema.js
 * Aplica functions/schema.sql no banco Neon.
 * Uso: node scripts/apply-schema.js
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env.local") });

const fs    = require("fs");
const path  = require("path");
const { neon } = require("@neondatabase/serverless");

if (!process.env.DATABASE_URL) {
  console.error("ERRO: DATABASE_URL não encontrada. Configure em .env.local na raiz do projeto.");
  process.exit(1);
}

const sql        = neon(process.env.DATABASE_URL);
const schemaPath = path.join(__dirname, "../functions/schema.sql");
const schema     = fs.readFileSync(schemaPath, "utf8");

async function main() {
  console.log(`Aplicando schema em: ${process.env.DATABASE_URL.replace(/:[^@]+@/, ":***@")}\n`);

  // O neon() não aceita múltiplos statements em uma chamada — divide por ";"
  // Remove linhas de comentário (--) de cada statement antes de filtrar
  const statements = schema
    .split(";")
    .map(s =>
      s.split("\n")
        .filter(line => !line.trim().startsWith("--"))
        .join("\n")
        .trim()
    )
    .filter(s => s.length > 0);

  let ok = 0;
  for (const stmt of statements) {
    try {
      await sql(stmt);
      ok++;
      // mostra só o inicio de cada statement para não poluir o log
      const preview = stmt.replace(/\s+/g, " ").substring(0, 60);
      console.log(`  ✓ ${preview}...`);
    } catch (e) {
      console.error(`  ✗ ERRO: ${e.message}`);
      console.error(`    Statement: ${stmt.substring(0, 100)}`);
    }
  }

  console.log(`\n${ok}/${statements.length} statements executados.`);
  process.exit(0);
}

main().catch(err => {
  console.error("Erro fatal:", err);
  process.exit(1);
});
