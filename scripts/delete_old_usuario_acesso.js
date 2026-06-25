/**
 * delete_old_usuario_acesso.js
 * Apaga registros da colecao usuario_acesso com mais de 6 meses no Firestore.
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
  const hoje = new Date();
  const limite = new Date(hoje.setMonth(hoje.getMonth() - 6));
  
  const year = limite.getFullYear();
  const month = String(limite.getMonth() + 1).padStart(2, '0');
  const day = String(limite.getDate()).padStart(2, '0');
  const hours = String(limite.getHours()).padStart(2, '0');
  const minutes = String(limite.getMinutes()).padStart(2, '0');
  const seconds = String(limite.getSeconds()).padStart(2, '0');
  
  const dataLimiteStr = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  console.log(`Excluindo acessos anteriores a: ${dataLimiteStr}...`);

  const snap = await db.collection('usuario_acesso').get();
  
  const docsParaDeletar = [];
  snap.forEach(doc => {
    const d = doc.data();
    const dataVal = d.data || d.DATA || '';
    if (dataVal && dataVal < dataLimiteStr) {
      docsParaDeletar.push(doc);
    }
  });

  if (docsParaDeletar.length > 0) {
    await deletarEmLotes(docsParaDeletar, 'usuario_acesso');
  } else {
    console.log('Nenhum registro de acesso para deletar.');
  }

  console.log('\nOperacao concluida com sucesso!');
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Erro na execucao:', err);
    process.exit(1);
  });
