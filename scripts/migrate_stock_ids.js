const fs = require("fs");
const path = require("path");
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const apply = process.argv.includes("--apply");
const keyPath = path.join(__dirname, "..", "estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");

if (fs.existsSync(keyPath)) {
  initializeApp({
    credential: cert(keyPath),
    projectId: "estoque-planetcap"
  });
} else {
  initializeApp({ projectId: "estoque-planetcap" });
}

const db = getFirestore();

function stockDocId(idLoja, idProduto) {
  return `${idLoja}_${idProduto}`;
}

async function commitOperations(operations) {
  let batch = db.batch();
  let count = 0;

  for (const operation of operations) {
    operation(batch);
    count++;

    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }

  if (count > 0) {
    await batch.commit();
  }
}

async function migrate() {
  const snapshot = await db.collection("estoques").get();
  const groups = new Map();
  let skipped = 0;

  snapshot.forEach(doc => {
    const data = doc.data();
    if (!data.idLoja || !data.idProduto) {
      skipped++;
      return;
    }

    const idLoja = String(data.idLoja);
    const idProduto = String(data.idProduto);
    const targetId = stockDocId(idLoja, idProduto);
    const current = groups.get(targetId) || {
      idLoja,
      idProduto,
      quantidade: 0,
      docs: []
    };

    current.quantidade += Number(data.quantidade) || 0;
    current.docs.push(doc);
    groups.set(targetId, current);
  });

  const operations = [];
  let alreadyOk = 0;
  let targetWrites = 0;
  let legacyDeletes = 0;
  let duplicateGroups = 0;

  for (const [targetId, group] of groups.entries()) {
    const targetRef = db.collection("estoques").doc(targetId);
    const legacyDocs = group.docs.filter(doc => doc.id !== targetId);

    if (legacyDocs.length === 0 && group.docs.length === 1) {
      alreadyOk++;
      continue;
    }

    if (group.docs.length > 1) {
      duplicateGroups++;
    }

    targetWrites++;
    operations.push(batch => {
      batch.set(targetRef, {
        idLoja: group.idLoja,
        idProduto: group.idProduto,
        quantidade: Math.max(0, group.quantidade)
      }, { merge: true });
    });

    for (const doc of legacyDocs) {
      legacyDeletes++;
      operations.push(batch => batch.delete(doc.ref));
    }
  }

  console.log("Resumo da migracao de estoques:");
  console.log(`- documentos lidos: ${snapshot.size}`);
  console.log(`- grupos idLoja/idProduto: ${groups.size}`);
  console.log(`- grupos ja corretos: ${alreadyOk}`);
  console.log(`- grupos com duplicidade/legado: ${targetWrites}`);
  console.log(`- grupos com mais de um documento: ${duplicateGroups}`);
  console.log(`- documentos legados a remover: ${legacyDeletes}`);
  console.log(`- documentos ignorados sem idLoja/idProduto: ${skipped}`);

  if (!apply) {
    console.log("Simulacao concluida. Rode com --apply para gravar e remover legados.");
    return;
  }

  await commitOperations(operations);
  console.log("Migracao aplicada com sucesso.");
}

migrate().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
