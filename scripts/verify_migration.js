const fs = require('fs');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

let credential;
if (fs.existsSync('./estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json')) {
  credential = cert('./estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json');
} else if (fs.existsSync('../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json')) {
  credential = cert('../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json');
}

initializeApp({
  credential,
  projectId: "estoque-planetcap"
});
const db = getFirestore();

async function verify() {
  console.log("Iniciando verificação do banco de dados Firestore...");
  
  const collections = [
    "categoria", "fornecedor", "loja", "usuario", "usuario_acesso", "produto",
    "entradas", "danificados", "contagens", "movimentacoes", "transferencias", "trocas", "estoques"
  ];
  
  for (const col of collections) {
    const snapshot = await db.collection(col).get();
    console.log(`Coleção '${col}': ${snapshot.size} documentos.`);
  }
  
  console.log("\n=== Amostra de Documento de Entradas ===");
  const eSnap = await db.collection("entradas").limit(1).get();
  if (!eSnap.empty) {
    console.log(JSON.stringify({ id: eSnap.docs[0].id, ...eSnap.docs[0].data() }, null, 2));
  } else {
    console.log("Nenhum documento encontrado.");
  }

  console.log("\n=== Amostra de Documento de Movimentações ===");
  const mSnap = await db.collection("movimentacoes").limit(1).get();
  if (!mSnap.empty) {
    console.log(JSON.stringify({ id: mSnap.docs[0].id, ...mSnap.docs[0].data() }, null, 2));
  } else {
    console.log("Nenhum documento encontrado.");
  }

  console.log("\n=== Amostra de Documento de Estoques ===");
  const sSnap = await db.collection("estoques").limit(1).get();
  if (!sSnap.empty) {
    console.log(JSON.stringify({ id: sSnap.docs[0].id, ...sSnap.docs[0].data() }, null, 2));
  } else {
    console.log("Nenhum documento encontrado.");
  }
}

verify().catch(console.error);
