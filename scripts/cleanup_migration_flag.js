const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

let credentialPath = null;
const possiblePaths = [
  './estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json',
  '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json',
  path.join(__dirname, '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  path.join(__dirname, './estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json')
];

for (const p of possiblePaths) {
  if (fs.existsSync(p)) {
    credentialPath = p;
    break;
  }
}

if (!credentialPath) {
  console.error("Erro: Arquivo de credenciais Firebase Admin SDK não encontrado!");
  process.exit(1);
}

console.log(`Usando credencial: ${credentialPath}`);
const credential = cert(credentialPath);

initializeApp({ credential, projectId: "estoque-planetcap" });
const db = getFirestore();

const collections = [
  "movimentacoes", "entradas", "danificados", "contagens",
  "transferencias", "trocas", "previsoes"
];

async function runCleanup() {
  for (const col of collections) {
    console.log(`Limpando isMigration da coleção: '${col}'...`);
    const snapshot = await db.collection(col).get();

    if (snapshot.empty) {
      console.log(`  Coleção '${col}' está vazia.`);
      continue;
    }

    let batch = db.batch();
    let count = 0;
    let totalCleaned = 0;

    for (const doc of snapshot.docs) {
      if (doc.data().isMigration !== undefined) {
        batch.update(doc.ref, { isMigration: FieldValue.delete() });
        count++;
        totalCleaned++;

        if (count >= 400) {
          await batch.commit();
          batch = db.batch();
          count = 0;
        }
      }
    }

    if (count > 0) {
      await batch.commit();
    }
    console.log(`  Concluído '${col}': ${totalCleaned} documentos limpos.`);
  }
}

runCleanup()
  .then(() => {
    console.log("Limpeza de isMigration concluída com sucesso!");
    process.exit(0);
  })
  .catch(err => {
    console.error("Erro durante a execução:", err);
    process.exit(1);
  });
