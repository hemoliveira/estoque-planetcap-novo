#!/usr/bin/env node
/**
 * verify-migration.js
 * Compara contagens entre Firestore e Neon para validar a migração.
 * Uso: node scripts/verify-migration.js
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env.local") });

const path  = require("path");
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore, FieldPath } = require("firebase-admin/firestore");
const { neon } = require("@neondatabase/serverless");

const keyPath = path.join(__dirname, "../estoque-planetcap-firebase-adminsdk-fbsvc-6fbf17e71d.json");
initializeApp({ credential: cert(keyPath) });
const db = getFirestore();

if (!process.env.DATABASE_URL) {
  console.error("ERRO: DATABASE_URL não encontrada.");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);

async function countFirestore(collection) {
  // Usa aggregation query count() — não consome cota de leitura por documento
  const snap = await db.collection(collection).count().get();
  return snap.data().count;
}

async function countNeon(table) {
  const rows = await sql(`SELECT COUNT(*)::int AS n FROM ${table}`);
  return rows[0].n;
}

const MAPA = [
  { firestore: "categoria",      neon: "categoria"      },
  { firestore: "fornecedor",     neon: "fornecedor"     },
  { firestore: "loja",           neon: "loja"           },
  { firestore: "usuario",        neon: "usuario"        },
  { firestore: "usuario_acesso", neon: "usuario_acesso" },
  { firestore: "produto",        neon: "produto"        },
  { firestore: "estoques",       neon: "estoque"        },
  { firestore: "movimentacoes",  neon: "movimento"      },
  { firestore: "trocas",         neon: "troca"          },
  { firestore: "danificados",    neon: "danificado"     },
  { firestore: "entradas",       neon: "entrada"        },
  { firestore: "transferencias", neon: "transferencia"  },
  { firestore: "contagens",      neon: "contagem"       },
];

async function main() {
  console.log("=== Verificação Firestore vs Neon ===\n");
  console.log(
    "Coleção".padEnd(22) +
    "Firestore".padStart(12) +
    "Neon".padStart(10) +
    "Status".padStart(10)
  );
  console.log("─".repeat(54));

  let totalOk = 0, totalDiff = 0;

  for (const { firestore, neon: tabela } of MAPA) {
    process.stdout.write(`  ${firestore.padEnd(20)}`);
    try {
      const [fs, pg] = await Promise.all([
        countFirestore(firestore),
        countNeon(tabela)
      ]);
      const ok     = fs === pg;
      const status = ok ? "✓ OK" : `✗ diff ${pg - fs > 0 ? "+" : ""}${pg - fs}`;
      console.log(`${String(fs).padStart(12)}${String(pg).padStart(10)}${status.padStart(10)}`);
      ok ? totalOk++ : totalDiff++;
    } catch (e) {
      console.log(`  ERRO: ${e.message}`);
      totalDiff++;
    }
  }

  console.log("─".repeat(54));
  console.log(`\n${totalOk} OK  |  ${totalDiff} com diferença`);

  if (totalDiff === 0) {
    console.log("\n✓ Migração completa — todos os registros batem.");
  } else {
    console.log("\n⚠ Re-rode o migration script para as coleções com diferença.");
  }

  process.exit(0);
}

main().catch(err => {
  console.error("Erro fatal:", err);
  process.exit(1);
});
