#!/usr/bin/env node
/**
 * verify-migration.js
 * Compara contagens entre Firestore e Neon para validar a migração.
 * Uso: node scripts/verify-migration.js
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env.local") });

const path  = require("path");
const admin = require("firebase-admin");
const { neon } = require("@neondatabase/serverless");

const keyPath = path.join(__dirname, "../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;
admin.initializeApp();
const db = admin.firestore();

if (!process.env.DATABASE_URL) {
  console.error("ERRO: DATABASE_URL não encontrada.");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);

async function countFirestore(collection) {
  // Firestore não tem COUNT — lê todos e conta
  let total = 0;
  let lastSnap = null;
  while (true) {
    let q = db.collection(collection)
      .orderBy(admin.firestore.FieldPath.documentId())
      .limit(500);
    if (lastSnap) q = q.startAfter(lastSnap);
    const snap = await q.get();
    if (snap.empty) break;
    total += snap.size;
    lastSnap = snap.docs[snap.docs.length - 1];
    if (snap.size < 500) break;
  }
  return total;
}

async function countNeon(table) {
  const rows = await sql`SELECT COUNT(*)::int AS n FROM ${sql(table)}`;
  return rows[0].n;
}

const MAPA = [
  { firestore: "categoria",      neon: "categorias"      },
  { firestore: "fornecedor",     neon: "fornecedores"    },
  { firestore: "loja",           neon: "lojas"           },
  { firestore: "usuario",        neon: "usuarios"        },
  { firestore: "usuario_acesso", neon: "usuario_acessos" },
  { firestore: "produto",        neon: "produtos"        },
  { firestore: "estoques",       neon: "estoques"        },
  { firestore: "movimentacoes",  neon: "movimentacoes"   },
  { firestore: "trocas",         neon: "trocas"          },
  { firestore: "danificados",    neon: "danificados"     },
  { firestore: "entradas",       neon: "entradas"        },
  { firestore: "transferencias", neon: "transferencias"  },
  { firestore: "contagens",      neon: "contagens"       },
  { firestore: "previsoes",      neon: "previsoes"       },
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
