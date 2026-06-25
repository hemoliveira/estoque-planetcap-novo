/**
 * verify_beiramar_cleanup.js
 * Verifica se ainda restam documentos da loja Beiramar (ID: 1) nas colecoes principais.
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

async function verificarColecao(nomeColecao, campoLoja = 'idLoja') {
  const snap = await db.collection(nomeColecao).where(campoLoja, '==', '1').get();
  console.log(`- Colecao "${nomeColecao}": ${snap.size} documentos remanescentes`);
  return snap.size;
}

async function main() {
  console.log('=== VERIFICANDO LIMPEZA DA LOJA BEIRAMAR (ID: 1) ===\n');

  await verificarColecao('contagens');
  await verificarColecao('danificados');
  await verificarColecao('entradas');
  await verificarColecao('estoques');
  await verificarColecao('trocas');

  // Adicionando verificacoes adicionais de seguranca
  await verificarColecao('transferencias', 'idLojaOrigem');
  await verificarColecao('transferencias', 'idLojaDestino');
  
  console.log('\n=== VERIFICACAO CONCLUIDA ===');
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
