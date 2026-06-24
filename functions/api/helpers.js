const admin = require("firebase-admin");
const db = admin.firestore();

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

const floatVal = (val) => {
  if (!val) return 0;
  return Number(String(val).replace(/\./g, "").replace(",", "."));
};

function normalizeFiltroId(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function textoContem(valor, filtro) {
  if (!filtro) return true;
  return String(valor || "").toLowerCase().includes(String(filtro).toLowerCase());
}

function formatDateOnly(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateFilter(value) {
  if (!value) return "";
  const dateValue = String(value);
  return dateValue.includes("/") ? dateValue.split("/").reverse().join("-") : dateValue.split("T")[0];
}

function resolveDateRange(dataInicial, dataFinal) {
  const dataFinalPadrao = new Date();
  const dataInicialPadrao = new Date();
  dataInicialPadrao.setDate(dataInicialPadrao.getDate() - 30);
  return {
    dataIStr: parseDateFilter(dataInicial) || formatDateOnly(dataInicialPadrao),
    dataFStr: parseDateFilter(dataFinal) || formatDateOnly(dataFinalPadrao)
  };
}

function resolveLojaIdFilter(loja, lojaMap) {
  const lojaId = normalizeFiltroId(loja);
  return lojaId && lojaMap[lojaId] ? lojaId : "";
}

function filtrarProdutoPorCadastro(query, filtros) {
  if (filtros.categoriaId) {
    query = query.where("idCategoria", "==", filtros.categoriaId);
  }
  if (filtros.fornecedorId) {
    query = query.where("idFornecedor", "==", filtros.fornecedorId);
  }
  if (filtros.ativo !== undefined) {
    query = query.where("ativo", "==", filtros.ativo);
  }
  return query;
}

async function buscarEstoquesPorProdutos(produtoIds) {
  if (produtoIds.length === 0) return [];

  const docs = [];
  for (let i = 0; i < produtoIds.length; i += 30) {
    const chunk = produtoIds.slice(i, i + 30);
    const snap = await db.collection("estoques")
      .where("idProduto", "in", chunk)
      .get();
    docs.push(...snap.docs);
  }
  return docs;
}

async function buscarProdutosPorIds(produtoIds) {
  const ids = [...new Set(produtoIds.filter(Boolean))];
  if (ids.length === 0) return [];

  const docs = [];
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    const snap = await db.collection("produto")
      .where(admin.firestore.FieldPath.documentId(), "in", chunk)
      .get();
    docs.push(...snap.docs);
  }
  return docs;
}

async function getMapeamentosRelatorios() {
  const cats = await db.collection("categoria").get();
  const catMap = {};
  cats.forEach(d => { catMap[d.id] = d.data().nome; });

  const forns = await db.collection("fornecedor").get();
  const fornMap = {};
  const fornOrdem = {};
  forns.forEach(d => {
    fornMap[d.id] = d.data().nome;
    fornOrdem[d.id] = d.data().ordem || 0;
  });

  const lojas = await db.collection("loja").orderBy("nome").get();
  const lojasList = [];
  const lojaMap = {};
  lojas.forEach(d => {
    lojasList.push({ id: d.id, nome: d.data().nome });
    lojaMap[d.id] = d.data().nome;
  });

  return { catMap, fornMap, fornOrdem, lojasList, lojaMap };
}

const obterResumoFinanceiro = async (DATA_INICIAL, DATA_FINAL) => {
  const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

  const snap = await db.collection("movimentacoes")
    .where("data", ">=", dataIStr)
    .where("data", "<=", dataFStr)
    .get();

  const financeiro = {}; // { data: { idLoja: { movimentoTotal, etc } } }
  snap.forEach(doc => {
    const d = doc.data();
    if (!financeiro[d.data]) financeiro[d.data] = {};
    financeiro[d.data][d.idLoja] = {
      movimentoTotal: d.movimentoTotal || 0,
      planos: d.planos || 0,
      criacoes: d.criacoes || 0,
      acessorios: d.acessorios || 0,
      costuras: d.costuras || 0,
      modaPraia: d.modaPraia || 0,
      visaCredito: d.visaCredito || 0,
      visaDebito: d.visaDebito || 0,
      masterCredito: d.masterCredito || 0,
      masterDebito: d.masterDebito || 0,
      amexCredito: d.amexCredito || 0,
      hipercardCredito: d.hipercardCredito || 0,
      depositoDinheiro: d.depositoDinheiro || 0,
      depositoCheque: d.depositoCheque || 0,
      qtdeBonesBordados: d.qtdeBonesBordados || 0,
      qtdeBonesLisos: d.qtdeBonesLisos || 0
    };
  });
  return financeiro;
};

const handleCollectionList = async (collectionName, req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username, limit, startAfter } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    
    // Busca as lojas e dados de usuário em paralelo
    const promises = [db.collection("loja").get()];
    if (username) {
      promises.push(db.collection("usuario").where("username", "==", username).limit(1).get());
    }
    const [lojasSnapshot, uSnap] = await Promise.all(promises);

    const lojaMap = {};
    lojasSnapshot.forEach(doc => { lojaMap[doc.id] = doc.data().nome; });

    let userLojas = null;
    if (username && uSnap && !uSnap.empty) {
      const uData = uSnap.docs[0].data();
      if (uData.perfil !== "ADMINISTRADOR" && uData.perfil !== "SUPERVISOR") {
        userLojas = uData.lojas || [];
      }
    }

    const lojaIdFiltro = resolveLojaIdFilter(LOJA, lojaMap);
    const lojaFieldFiltro = lojaIdFiltro && collectionName !== "previsoes"
      ? (collectionName === "transferencias" ? "idLojaOrigem" : "idLoja")
      : "";
    let query = db.collection(collectionName)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaFieldFiltro) {
      query = query.where(lojaFieldFiltro, "==", lojaIdFiltro);
    }

    // Ordenação por data
    query = query.orderBy("data", "desc");

    // Paginação com Cursor (startAfter)
    if (startAfter) {
      const startAfterDoc = await db.collection(collectionName).doc(startAfter).get();
      if (startAfterDoc.exists) {
        query = query.startAfter(startAfterDoc);
      }
    }

    const pageSize = parseInt(limit) || 50;
    const snapshot = await query.limit(pageSize + 1).get();

    const docs = snapshot.docs;
    const hasMore = docs.length > pageSize;
    if (hasMore) {
      docs.pop();
    }

    const list = [];
    docs.forEach(doc => {
      const d = doc.data();
      let lojaNome = "";
      if (d.idLoja) {
        lojaNome = lojaMap[d.idLoja] || "";
      } else if (d.idLojaOrigem) {
        lojaNome = (lojaMap[d.idLojaOrigem] || "") + " -> " + (lojaMap[d.idLojaDestino] || "");
      }
      
      if (d.idLoja && userLojas && !userLojas.includes(d.idLoja)) return;
      if (d.idLojaOrigem && userLojas && !userLojas.includes(d.idLojaOrigem)) return;
      
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA && d.idLojaOrigem !== LOJA) return;

      list.push({
        ID: doc.id,
        DATA: d.data,
        LOJA: lojaNome,
        idLoja: d.idLoja,
        idLojaOrigem: d.idLojaOrigem,
        idLojaDestino: d.idLojaDestino,
        itens: d.itens || []
      });
    });

    const lastRowId = list.length > 0 ? list[list.length - 1].ID : null;

    res.json({ total: list.length, results: list, hasMore, lastRowId });
  } catch (error) {
    res.status(500).send(error.toString());
  }
};

module.exports = {
  db,
  stockDocId,
  updateStock,
  setStockAbsolute,
  floatVal,
  normalizeFiltroId,
  textoContem,
  formatDateOnly,
  parseDateFilter,
  resolveDateRange,
  resolveLojaIdFilter,
  filtrarProdutoPorCadastro,
  buscarEstoquesPorProdutos,
  buscarProdutosPorIds,
  getMapeamentosRelatorios,
  obterResumoFinanceiro,
  handleCollectionList
};
