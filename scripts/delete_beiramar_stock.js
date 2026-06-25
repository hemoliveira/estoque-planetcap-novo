/**
 * delete_beiramar_stock.js
 * Remove definitivamente todos os documentos de estoque da loja Beiramar (ID: 1).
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
  console.log(`OK: ${total} documentos de ${label} removidos do Firestore.`);
  return total;
}

async function main() {
  const lojaId = "1"; // Beiramar
  console.log(`Buscando registros de estoque da Loja Beiramar (ID: ${lojaId}) para exclusao definitiva...`);

  const snap = await db.collection('estoques').where('idLoja', '==', lojaId).get();
  if (!snap.empty) {
    await deletarEmLotes(snap.docs, 'estoques');
  } else {
    console.log('Nenhum registro de estoque encontrado.');
  }

  console.log('\nOperacao concluida com sucesso!');
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Erro na execucao:', err);
    process.exit(1);
  });
