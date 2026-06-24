const path = require("path");
const fs = require("fs");

process.env.GOOGLE_APPLICATION_CREDENTIALS = 'c:\\Users\\hemoliveira\\Documents\\temp\\workspace\\estoque-novo\\estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json';

const admin = require("firebase-admin");
admin.initializeApp({
  projectId: "estoque-planetcap"
});
const db = admin.firestore();

async function run() {
  try {
    console.log("Querying lojas...");
    const lSnap = await db.collection("loja").limit(1).get();
    if (lSnap.empty) {
      console.log("No lojas found.");
      return;
    }
    const idLoja = lSnap.docs[0].id;
    const nomeLoja = lSnap.docs[0].data().nome;
    console.log(`Using Loja: ${nomeLoja} (${idLoja})`);

    const dataIStr = "2026-06-01";
    const dataFStr = "2026-06-30";

    console.log(`Querying movimentacoes for idLoja: ${idLoja} between ${dataIStr} and ${dataFStr}...`);
    const snap = await db.collection("movimentacoes")
      .where("idLoja", "==", idLoja)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr)
      .get();

    console.log(`Found ${snap.size} documents.`);
    const results = [];
    snap.forEach(doc => {
      const d = doc.data();
      results.push({
        id: doc.id,
        data: d.data,
        movimentoTotal: d.movimentoTotal || 0,
      });
    });

    console.log("Attempting to sort...");
    results.sort((a, b) => {
      if (!a.data || !b.data) {
        console.log(`Warning: doc with undefined/null data! a.id=${a.id}, a.data=${a.data}, b.id=${b.id}, b.data=${b.data}`);
        const dataA = a.data || '';
        const dataB = b.data || '';
        return dataA.localeCompare(dataB);
      }
      return a.data.localeCompare(b.data);
    });
    console.log("Sorted successfully! First few results:", results.slice(0, 5));

  } catch (error) {
    console.error("Error occurred:", error);
  }
}

run();
