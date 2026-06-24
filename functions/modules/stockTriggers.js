const { onDocumentCreated, onDocumentDeleted, onDocumentUpdated } = require("firebase-functions/v2/firestore");

function createStockTriggers(db) {

function stockDocId(idLoja, idProduto) {
  return `${idLoja}_${idProduto}`;
}

async function updateStock(idLoja, idProduto, delta) {
  await db.runTransaction(async (transaction) => {
    const stockRef = db.collection("estoques").doc(stockDocId(idLoja, idProduto));
    const stockDoc = await transaction.get(stockRef);
    if (stockDoc.exists) {
      const novaQtd = Math.max(0, (stockDoc.data().quantidade || 0) + delta);
      transaction.update(stockRef, { idLoja, idProduto, quantidade: novaQtd });
      return;
    }

    const stockQuery = db.collection("estoques")
      .where("idLoja", "==", idLoja)
      .where("idProduto", "==", idProduto)
      .limit(1);

    const snapshot = await transaction.get(stockQuery);
    if (snapshot.empty) {
      transaction.set(stockRef, {
        idLoja,
        idProduto,
        quantidade: Math.max(0, delta)
      });
    } else {
      const doc = snapshot.docs[0];
      const novaQtd = Math.max(0, (doc.data().quantidade || 0) + delta);
      transaction.set(stockRef, { idLoja, idProduto, quantidade: novaQtd });
      if (doc.ref.path !== stockRef.path) {
        transaction.delete(doc.ref);
      }
    }
  });
}

async function setStockAbsolute(idLoja, idProduto, absoluteValue) {
  await db.runTransaction(async (transaction) => {
    const stockRef = db.collection("estoques").doc(stockDocId(idLoja, idProduto));
    const stockDoc = await transaction.get(stockRef);
    if (stockDoc.exists) {
      transaction.update(stockRef, { idLoja, idProduto, quantidade: Math.max(0, absoluteValue) });
      return;
    }

    const stockQuery = db.collection("estoques")
      .where("idLoja", "==", idLoja)
      .where("idProduto", "==", idProduto)
      .limit(1);

    const snapshot = await transaction.get(stockQuery);
    if (snapshot.empty) {
      transaction.set(stockRef, {
        idLoja,
        idProduto,
        quantidade: Math.max(0, absoluteValue)
      });
    } else {
      const doc = snapshot.docs[0];
      transaction.set(stockRef, { idLoja, idProduto, quantidade: Math.max(0, absoluteValue) });
      if (doc.ref.path !== stockRef.path) {
        transaction.delete(doc.ref);
      }
    }
  });
}

// --- Triggers Firestore correspondentes Ã s 13 Triggers MySQL ---

// 1. ENTRADA_PRODUTO: onCreate
const onCreateEntrada = onDocumentCreated("entradas/{entradaId}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 2. ENTRADA_PRODUTO: onDelete
const onDeleteEntrada = onDocumentDeleted("entradas/{entradaId}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, -item.quantidade);
  }
});

// 3. DANIFICADO_PRODUTO: onCreate
const onCreateDanificado = onDocumentCreated("danificados/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, -item.quantidade);
  }
});

// 4. DANIFICADO_PRODUTO: onDelete
const onDeleteDanificado = onDocumentDeleted("danificados/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 5. CONTAGEM_PRODUTO: onCreate
const onCreateContagem = onDocumentCreated("contagens/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await setStockAbsolute(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 6. CONTAGEM_PRODUTO: onDelete (Opcional, apenas remove histÃ³rico)
const onDeleteContagem = onDocumentDeleted("contagens/{id}", async (event) => {
  // LÃ³gica opcional se houver necessidade de reverter contagem anterior
});

// 7. MOVIMENTO_PRODUTO: onCreate
const onCreateMovimento = onDocumentCreated("movimentacoes/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, -item.quantidade);
  }
});

// 8. MOVIMENTO_PRODUTO: onDelete
const onDeleteMovimento = onDocumentDeleted("movimentacoes/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 9. TRANSFERENCIA_PRODUTO: onCreate
const onCreateTransferencia = onDocumentCreated("transferencias/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    // Sai da origem
    await updateStock(data.idLojaOrigem, item.idProduto, -item.quantidade);
    // Entra no destino
    await updateStock(data.idLojaDestino, item.idProduto, item.quantidade);
  }
});

// 10. TRANSFERENCIA_PRODUTO: onDelete
const onDeleteTransferencia = onDocumentDeleted("transferencias/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    // Devolve para a origem
    await updateStock(data.idLojaOrigem, item.idProduto, item.quantidade);
    // Remove do destino
    await updateStock(data.idLojaDestino, item.idProduto, -item.quantidade);
  }
});

// 11. TROCA: onCreate
const onCreateTroca = onDocumentCreated("trocas/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration) return;
  // Entra produto devolvido
  await updateStock(data.idLoja, data.idProdutoEntrada, data.quantidadeEntrada);
  // Sai produto novo
  await updateStock(data.idLoja, data.idProdutoSaida, -data.quantidadeSaida);
});

// 12. TROCA: onDelete
const onDeleteTroca = onDocumentDeleted("trocas/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration) return;
  // Devolve estoque do produto retirado
  await updateStock(data.idLoja, data.idProdutoSaida, data.quantidadeSaida);
  // Retira estoque do produto devolvido
  await updateStock(data.idLoja, data.idProdutoEntrada, -data.quantidadeEntrada);
});

// 13. TROCA: onUpdate
const onUpdateTroca = onDocumentUpdated("trocas/{id}", async (event) => {
  const oldData = event.data.before.data();
  const newData = event.data.after.data();
  if (!oldData || oldData.isMigration || !newData || newData.isMigration) return;

  // Reverte antigo
  await updateStock(oldData.idLoja, oldData.idProdutoEntrada, -oldData.quantidadeEntrada);
  await updateStock(oldData.idLoja, oldData.idProdutoSaida, oldData.quantidadeSaida);

  // Aplica novo
  await updateStock(newData.idLoja, newData.idProdutoEntrada, newData.quantidadeEntrada);
  await updateStock(newData.idLoja, newData.idProdutoSaida, -newData.quantidadeSaida);
});

  return {
    onCreateEntrada,
    onDeleteEntrada,
    onCreateDanificado,
    onDeleteDanificado,
    onCreateContagem,
    onDeleteContagem,
    onCreateMovimento,
    onDeleteMovimento,
    onCreateTransferencia,
    onDeleteTransferencia,
    onCreateTroca,
    onDeleteTroca,
    onUpdateTroca
  };
}

module.exports = { createStockTriggers };
