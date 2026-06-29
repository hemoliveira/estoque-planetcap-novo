const admin = require("firebase-admin");
let _db = null;
const db = new Proxy({}, {
  get(_, prop) {
    if (!_db) _db = admin.firestore();
    return _db[prop].bind(_db);
  }
});

function stockDocId(idLoja, idProduto) {
  return `${idLoja}_${idProduto}`;
}

async function updateStock(idLoja, idProduto, delta) {
  const stockRef = db.collection("estoques").doc(stockDocId(idLoja, idProduto));
  await db.runTransaction(async (transaction) => {
    const stockDoc = await transaction.get(stockRef);
    const currentQtd = stockDoc.exists ? (stockDoc.data().quantidade || 0) : 0;
    const novaQtd = Math.max(0, currentQtd + delta);
    transaction.set(stockRef, { idLoja, idProduto, quantidade: novaQtd }, { merge: true });
  });
}

async function setStockAbsolute(idLoja, idProduto, absoluteValue) {
  const stockRef = db.collection("estoques").doc(stockDocId(idLoja, idProduto));
  await db.runTransaction(async (transaction) => {
    transaction.set(stockRef, { idLoja, idProduto, quantidade: Math.max(0, absoluteValue) }, { merge: true });
  });
}

async function runInChunks(items, worker, chunkSize = 25) {
  for (let i = 0; i < items.length; i += chunkSize) {
    await Promise.all(items.slice(i, i + chunkSize).map(worker));
  }
}

function stockKey(idLoja, idProduto) {
  return `${idLoja}::${idProduto}`;
}

async function applyStockDeltas(updates) {
  const grouped = new Map();
  updates.forEach(update => {
    if (!update || !update.idLoja || !update.idProduto) return;
    const delta = Number(update.delta) || 0;
    if (delta === 0) return;

    const key = stockKey(update.idLoja, update.idProduto);
    const current = grouped.get(key) || {
      idLoja: update.idLoja,
      idProduto: update.idProduto,
      delta: 0
    };
    current.delta += delta;
    grouped.set(key, current);
  });

  const items = [...grouped.values()];
  if (items.length === 0) return;

  await db.runTransaction(async (transaction) => {
    // 1. Iniciar todas as leituras em paralelo
    const entries = items.map(item => {
      const ref = db.collection("estoques").doc(stockDocId(item.idLoja, item.idProduto));
      return {
        item,
        ref,
        snapshotPromise: transaction.get(ref)
      };
    });

    // 2. Aguardar a resolução de todas as leituras
    for (const entry of entries) {
      entry.snapshot = await entry.snapshotPromise;
    }

    // 3. Aplicar todas as escritas
    for (const entry of entries) {
      const { item, ref, snapshot } = entry;
      const currentQtd = snapshot.exists ? (snapshot.data().quantidade || 0) : 0;
      const novaQtd = Math.max(0, currentQtd + item.delta);
      transaction.set(ref, {
        idLoja: item.idLoja,
        idProduto: item.idProduto,
        quantidade: novaQtd
      }, { merge: true });
    }
  });
}

async function applyStockAbsoluteValues(updates) {
  const grouped = new Map();
  updates.forEach(update => {
    if (!update || !update.idLoja || !update.idProduto) return;
    grouped.set(stockKey(update.idLoja, update.idProduto), {
      idLoja: update.idLoja,
      idProduto: update.idProduto,
      quantidade: Number(update.quantidade) || 0
    });
  });

  const items = [...grouped.values()];
  if (items.length === 0) return;

  // Como é valor absoluto, podemos gravar diretamente em lote (write batch) de forma super rápida e atômica
  const batch = db.batch();
  items.forEach(item => {
    const ref = db.collection("estoques").doc(stockDocId(item.idLoja, item.idProduto));
    batch.set(ref, {
      idLoja: item.idLoja,
      idProduto: item.idProduto,
      quantidade: Math.max(0, item.quantidade)
    }, { merge: true });
  });
  await batch.commit();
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

function resolveLojaIdByNomeOuId(loja, lojaMap) {
  const filtro = normalizeFiltroId(loja);
  if (!filtro) return "";
  if (lojaMap[filtro]) return filtro;

  const filtroLower = filtro.toLowerCase();
  return Object.keys(lojaMap).find(id => String(lojaMap[id] || "").toLowerCase() === filtroLower) || "";
}

function aplicarFiltroLojasPermitidas(query, fieldName, userLojas) {
  if (!userLojas || userLojas.length === 0 || userLojas.length > 30) {
    return { query, applied: false };
  }
  return {
    query: query.where(fieldName, "in", userLojas),
    applied: true
  };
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

let cacheMapeamentosPromise = null;
let cacheMapeamentosTime = 0;

async function buscarEstoquesPorProdutos(produtoIds) {
  if (produtoIds.length === 0) return [];

  const promises = [];
  for (let i = 0; i < produtoIds.length; i += 30) {
    const chunk = produtoIds.slice(i, i + 30);
    promises.push(
      db.collection("estoques")
        .where("idProduto", "in", chunk)
        .get()
    );
  }
  const snapshots = await Promise.all(promises);
  const docs = [];
  snapshots.forEach(snap => {
    docs.push(...snap.docs);
  });
  return docs;
}

async function buscarProdutosPorIds(produtoIds) {
  const ids = [...new Set(produtoIds.filter(Boolean))];
  if (ids.length === 0) return [];

  const refs = ids.map(id => db.collection("produto").doc(id));
  const snapshots = await db.getAll(...refs);
  return snapshots.filter(snap => snap.exists);
}

function getMapeamentosRelatorios() {
  const agora = Date.now();
  if (cacheMapeamentosPromise && (agora - cacheMapeamentosTime < 300000)) { // 5 minutos de cache
    return cacheMapeamentosPromise;
  }

  cacheMapeamentosTime = agora;
  cacheMapeamentosPromise = (async () => {
    try {
      // Carrega coleções estáticas em paralelo
      const [cats, forns, lojas] = await Promise.all([
        db.collection("categoria").get(),
        db.collection("fornecedor").get(),
        db.collection("loja").orderBy("nome").get()
      ]);

      const catMap = {};
      cats.forEach(d => { catMap[d.id] = d.data().nome; });

      const fornMap = {};
      const fornOrdem = {};
      forns.forEach(d => {
        fornMap[d.id] = d.data().nome;
        fornOrdem[d.id] = d.data().ordem || 0;
      });

      const lojasList = [];
      const lojaMap = {};
      lojas.forEach(d => {
        const data = d.data();
        lojasList.push({
          id: d.id,
          nome: data.nome,
          ordem: data.ordem || 0,
          email: data.email || ""
        });
        lojaMap[d.id] = data.nome;
      });
      lojasList.sort((a, b) => {
        if (a.ordem !== b.ordem) return a.ordem - b.ordem;
        return a.nome.localeCompare(b.nome);
      });

      return { catMap, fornMap, fornOrdem, lojasList, lojaMap };
    } catch (error) {
      cacheMapeamentosPromise = null;
      cacheMapeamentosTime = 0;
      throw error;
    }
  })();

  return cacheMapeamentosPromise;
}

function invalidateMapeamentosRelatorios() {
  cacheMapeamentosPromise = null;
  cacheMapeamentosTime = 0;
}

const obterResumoFinanceiro = async (DATA_INICIAL, DATA_FINAL) => {
  const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

  const snap = await db.collection("movimentacoes")
    .where("data", ">=", dataIStr)
    .where("data", "<=", dataFStr)
    .limit(1000)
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
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    const promises = [getMapeamentosRelatorios()];
    if (username) {
      promises.push(db.collection("usuario").where("username", "==", username).limit(1).get());
    }
    const [mapeamentos, uSnap] = await Promise.all(promises);
    const { lojaMap } = mapeamentos;

    let userLojas = null;
    if (username && uSnap && !uSnap.empty) {
      const uData = uSnap.docs[0].data();
      if (uData.perfil !== "ADMINISTRADOR" && uData.perfil !== "SUPERVISOR") {
        userLojas = uData.lojas || [];
      }
    }

    if (userLojas && userLojas.length === 0 && collectionName !== "previsoes") {
      return res.json({ total: 0, results: [] });
    }

    const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
    const lojaFieldFiltro = lojaIdFiltro && collectionName !== "previsoes"
      ? (collectionName === "transferencias" ? "idLojaOrigem" : "idLoja")
      : "";
    let query = db.collection(collectionName)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaFieldFiltro) {
      query = query.where(lojaFieldFiltro, "==", lojaIdFiltro);
    } else if (collectionName !== "previsoes" && userLojas) {
      const lojaField = collectionName === "transferencias" ? "idLojaOrigem" : "idLoja";
      const filtroLojas = aplicarFiltroLojasPermitidas(query, lojaField, userLojas);
      query = filtroLojas.query;
      if (filtroLojas.applied) {
        userLojas = null;
      }
    }

    const snapshot = await query
      .orderBy("data", "desc")
      .limit(200)
      .get();
    const list = [];
    snapshot.forEach(doc => {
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
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
};

module.exports = {
  db,
  applyStockDeltas,
  applyStockAbsoluteValues,
  floatVal,
  normalizeFiltroId,
  textoContem,
  formatDateOnly,
  parseDateFilter,
  resolveDateRange,
  resolveLojaIdByNomeOuId,
  aplicarFiltroLojasPermitidas,
  filtrarProdutoPorCadastro,
  buscarEstoquesPorProdutos,
  buscarProdutosPorIds,
  getMapeamentosRelatorios,
  invalidateMapeamentosRelatorios,
  obterResumoFinanceiro,
  handleCollectionList
};
