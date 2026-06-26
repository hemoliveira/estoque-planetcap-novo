const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

const credentialPath = [
  path.join(__dirname, '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  path.join(process.cwd(), 'estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json')
].find(p => fs.existsSync(p));

if (!credentialPath) {
  console.error('Credencial Firebase Admin SDK nao encontrada.');
  process.exit(1);
}

initializeApp({ credential: cert(credentialPath), projectId: 'estoque-planetcap' });
const db = getFirestore();

async function countProducts() {
  console.log('Buscando produtos da coleção "produto"...');
  const snap = await db.collection('produto').get();
  
  let total = snap.size;
  let active = 0;
  let inactive = 0;
  let other = 0;
  let otherValues = {};
  
  snap.forEach(doc => {
    const data = doc.data();
    const activeVal = data.ativo;
    
    if (activeVal === true) {
      active++;
    } else if (activeVal === false) {
      inactive++;
    } else {
      other++;
      const valStr = String(activeVal);
      otherValues[valStr] = (otherValues[valStr] || 0) + 1;
    }
  });
  
  console.log('\n=== Resultados ===');
  console.log(`Total de documentos: ${total}`);
  console.log(`Ativos (true): ${active}`);
  console.log(`Inativos (false): ${inactive}`);
  console.log(`Outros/Indefinidos: ${other}`);
  if (other > 0) {
    console.log('Valores de "ativo" indefinidos:', otherValues);
  }
}

countProducts().catch(console.error);
