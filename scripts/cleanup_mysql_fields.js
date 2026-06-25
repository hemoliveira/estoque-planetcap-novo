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

// Coleções que contêm o campo id_mysql vindo da migração
const collections = [
  "categoria", "fornecedor", "loja", "usuario", "usuario_acesso", 
  "produto", "entradas", "danificados", "contagens", "movimentacoes", 
  "transferencias", "trocas"
];

async function runCleanup() {
  for (const col of collections) {
    console.log(`Limpando id_mysql da coleção: '${col}'...`);
    const snapshot = await db.collection(col).get();
    
    if (snapshot.empty) {
      console.log(`Coleção '${col}' está vazia ou não existe.`);
      continue;
    }

    let batch = db.batch();
    let count = 0;
    let totalCleaned = 0;
    
    for (const doc of snapshot.docs) {
      if (doc.data().id_mysql !== undefined) {
        batch.update(doc.ref, {
          id_mysql: FieldValue.delete()
        });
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
    console.log(`Concluído para '${col}'. Total de documentos limpos: ${totalCleaned}`);
  }
}

runCleanup()
  .then(() => {
    console.log("Limpeza de id_mysql concluída com sucesso em todas as coleções!");
    process.exit(0);
  })
  .catch(err => {
    console.error("Erro durante a execução da limpeza:", err);
    process.exit(1);
  });
