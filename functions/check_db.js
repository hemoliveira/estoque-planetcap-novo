const admin = require("firebase-admin");
const serviceAccount = require("./../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function check() {
  // 1. Check user henrique
  const uSnap = await db.collection("usuario").where("username", "==", "henrique").get();
  if (uSnap.empty) {
    console.log("User 'henrique' not found");
  } else {
    console.log("User 'henrique' data:", uSnap.docs[0].data());
  }

  // 2. Check total documents in collections
  const eSnap = await db.collection("entradas").limit(5).get();
  console.log("Total sample documents in 'entradas':", eSnap.size);
  
  const dSnap = await db.collection("danificados").limit(5).get();
  console.log("Total sample documents in 'danificados':", dSnap.size);

  const tSnap = await db.collection("trocas").limit(5).get();
  console.log("Total sample documents in 'trocas':", tSnap.size);

  const mSnap = await db.collection("movimentacoes").limit(5).get();
  console.log("Total sample documents in 'movimentacoes':", mSnap.size);

  // 3. Check total documents in 'loja'
  const lSnap = await db.collection("loja").limit(5).get();
  console.log("Total sample documents in 'loja':", lSnap.size);
  lSnap.forEach(doc => {
    console.log(doc.id, "=>", doc.data());
  });
}

check().catch(console.error);
