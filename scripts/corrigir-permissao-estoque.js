/**
 * Corrige usuários que perderam o campo `estoque: 1` após edição
 * durante o período em que o bug estava ativo.
 *
 * O script seta estoque=1 em todos os usuários que têm estoque=0
 * ou que não possuem o campo estoque definido.
 *
 * Uso:
 *   GOOGLE_APPLICATION_CREDENTIALS=./estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json \
 *   node scripts/corrigir-permissao-estoque.js
 *
 * Seguro rodar mais de uma vez (idempotente).
 */

const admin = require("firebase-admin");
const path = require("path");
const fs = require("fs");

const credPath = path.join(__dirname, "..", "estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
if (fs.existsSync(credPath)) {
  process.env.GOOGLE_APPLICATION_CREDENTIALS = credPath;
}

admin.initializeApp();
const db = admin.firestore();

async function corrigir() {
  console.log("Buscando usuários...");
  const snap = await db.collection("usuario").get();

  if (snap.empty) {
    console.log("Nenhum usuário encontrado.");
    process.exit(0);
  }

  let corrigidos = 0;
  let pulados = 0;

  for (const doc of snap.docs) {
    const d = doc.data();
    const estoque = d.estoque;

    if (estoque === 1) {
      console.log(`  [SKIP] ${d.username} — estoque já é 1`);
      pulados++;
      continue;
    }

    await db.collection("usuario").doc(doc.id).update({ estoque: 1 });
    console.log(`  [OK]   ${d.username} — estoque corrigido para 1 (era: ${estoque})`);
    corrigidos++;
  }

  console.log("\n" + "=".repeat(40));
  console.log(`Corrigidos: ${corrigidos} | Pulados: ${pulados}`);
  console.log("Concluído.");
}

corrigir().catch(err => {
  console.error("Erro:", err);
  process.exit(1);
});
