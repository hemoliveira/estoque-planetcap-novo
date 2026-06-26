/**
 * Migra senhas em texto puro para hashes bcrypt.
 * Executar UMA VEZ após exportar-usuarios.js e após deploy do novo código.
 *
 * Uso:
 *   GOOGLE_APPLICATION_CREDENTIALS=./estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json \
 *   node scripts/migrar-senhas-bcrypt.js
 *
 * O script detecta automaticamente senhas já migradas (iniciam com $2b$)
 * e pula os documentos correspondentes — seguro rodar mais de uma vez.
 */

const admin = require("firebase-admin");
const bcrypt = require("bcrypt");
const fs = require("fs");
const path = require("path");

const credPath = path.join(__dirname, "..", "estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
if (fs.existsSync(credPath)) {
  process.env.GOOGLE_APPLICATION_CREDENTIALS = credPath;
}

admin.initializeApp();
const db = admin.firestore();

const SALT_ROUNDS = 10;

async function migrar() {
  console.log("Buscando usuários...");
  const snap = await db.collection("usuario").get();

  if (snap.empty) {
    console.log("Nenhum usuário encontrado.");
    process.exit(0);
  }

  let migrados = 0;
  let pulados = 0;

  for (const doc of snap.docs) {
    const d = doc.data();
    const senha = d.password || "";

    if (senha.startsWith("$2b$") || senha.startsWith("$2a$")) {
      console.log(`  [SKIP] ${d.username} — já migrado`);
      pulados++;
      continue;
    }

    const hash = await bcrypt.hash(senha, SALT_ROUNDS);
    await db.collection("usuario").doc(doc.id).update({ password: hash });
    console.log(`  [OK]   ${d.username} — senha migrada`);
    migrados++;
  }

  console.log("\n" + "=".repeat(40));
  console.log(`Migrados: ${migrados} | Pulados: ${pulados}`);
  console.log("Migração concluída.");
}

migrar().catch(err => {
  console.error("Erro:", err);
  process.exit(1);
});
