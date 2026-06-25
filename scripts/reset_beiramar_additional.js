/**
 * reset_beiramar_additional.js
 * Apaga permanentemente os registros de trocas, contagens e danificados da loja Beiramar (ID: 1).
 */

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

let credentialPath = null;
const possiblePaths = [
  path.join(__dirname, '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  './estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json',
];
for (const p of possiblePaths) {
  if (fs.existsSync(p)) { credentialPath = p; break; }
}
if (!credentialPath) {
  console.error('Erro: credencial Firebase Admin SDK nao encontrada!');
  process.exit(1);
}

initializeApp({ credential: cert(credentialPath), projectId: 'estoque-planetcap' });
const db = getFirestore();

async function deletarEmLotes(docs, label) {
  let batch = db.batch();
  let count = 0;
  let total = 0;
  for (const doc of docs) {
    batch.delete(doc.ref);
    count++;
    total++;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
  console.log(`OK: ${total} documentos de ${label} deletados.`);
  return total;
}

async function main() {
  const lojaId = "1"; // Beiramar
  console.log(`Iniciando delecao para a Loja Beiramar (ID: ${lojaId})...`);

  // 1. Trocas
  console.log('Buscando trocas...');
  const trocasSnap = await db.collection('trocas').where('idLoja', '==', lojaId).get();
  if (!trocasSnap.empty) {
    await deletarEmLotes(trocasSnap.docs, 'trocas');
  } else {
    console.log('Nenhuma troca encontrada.');
  }

  // 2. Contagens
  console.log('Buscando contagens...');
  const contagensSnap = await db.collection('contagens').where('idLoja', '==', lojaId).get();
  if (!contagensSnap.empty) {
    await deletarEmLotes(contagensSnap.docs, 'contagens');
  } else {
    console.log('Nenhuma contagem encontrada.');
  }

  // 3. Danificados
  console.log('Buscando danificados...');
  const danificadosSnap = await db.collection('danificados').where('idLoja', '==', lojaId).get();
  if (!danificadosSnap.empty) {
    await deletarEmLotes(danificadosSnap.docs, 'danificados');
  } else {
    console.log('Nenhum registro de danificado encontrado.');
  }

  console.log('\nOperacao concluida com sucesso!');
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Erro na execucao:', err);
    process.exit(1);
  });
