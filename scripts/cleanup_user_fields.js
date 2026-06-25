const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

// Tenta carregar a credencial a partir de múltiplos caminhos relativos possíveis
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

initializeApp({
  credential,
  projectId: "estoque-planetcap"
});
const db = getFirestore();

async function runCleanup() {
  console.log("Iniciando limpeza dos campos obsoletos (cadastro, controle_ci, estoque) na coleção 'usuario'...");
  const snapshot = await db.collection("usuario").get();
  
  if (snapshot.empty) {
    console.log("Coleção 'usuario' está vazia.");
    process.exit(0);
  }

  let batch = db.batch();
  let count = 0;
  let totalCleaned = 0;

  for (const doc of snapshot.docs) {
    const data = doc.data();
    const updatePayload = {};

    if (data.cadastro !== undefined) {
      updatePayload.cadastro = FieldValue.delete();
    }
    if (data.controle_ci !== undefined) {
      updatePayload.controle_ci = FieldValue.delete();
    }
    if (data.estoque !== undefined) {
      updatePayload.estoque = FieldValue.delete();
    }

    if (Object.keys(updatePayload).length > 0) {
      batch.update(doc.ref, updatePayload);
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

  console.log(`Limpeza concluída! Total de documentos de usuário atualizados: ${totalCleaned}`);
}

runCleanup()
  .then(() => {
    process.exit(0);
  })
  .catch(err => {
    console.error("Erro durante a execução da limpeza dos usuários:", err);
    process.exit(1);
  });
