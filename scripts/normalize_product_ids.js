const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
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

async function runNormalization() {
  console.log("Iniciando a normalização de idCategoria e idFornecedor para String na coleção 'produto'...");
  const snapshot = await db.collection("produto").get();
  
  if (snapshot.empty) {
    console.log("Coleção 'produto' está vazia.");
    process.exit(0);
  }

  let batch = db.batch();
  let count = 0;
  let totalUpdated = 0;

  for (const doc of snapshot.docs) {
    const data = doc.data();
    const updatePayload = {};

    // Verifica se idCategoria existe e não é string
    if (data.idCategoria !== undefined && data.idCategoria !== null && typeof data.idCategoria !== 'string') {
      updatePayload.idCategoria = String(data.idCategoria);
    }
    // Verifica se idFornecedor existe e não é string
    if (data.idFornecedor !== undefined && data.idFornecedor !== null && typeof data.idFornecedor !== 'string') {
      updatePayload.idFornecedor = String(data.idFornecedor);
    }

    if (Object.keys(updatePayload).length > 0) {
      batch.update(doc.ref, updatePayload);
      count++;
      totalUpdated++;

      if (count >= 400) {
        await batch.commit();
        batch = db.batch();
        count = 0;
        console.log(`  Progresso: ${totalUpdated} produtos atualizados...`);
      }
    }
  }

  if (count > 0) {
    await batch.commit();
  }

  console.log(`Normalização concluída! Total de produtos atualizados para String: ${totalUpdated}`);
}

runNormalization()
  .then(() => {
    process.exit(0);
  })
  .catch(err => {
    console.error("Erro durante a execução da normalização dos produtos:", err);
    process.exit(1);
  });
