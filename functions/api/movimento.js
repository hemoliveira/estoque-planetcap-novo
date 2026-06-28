const express = require("express");
const router = express.Router();
const { 
  db, 
  resolveDateRange, 
  resolveLojaIdByNomeOuId, 
  aplicarFiltroLojasPermitidas,
  getMapeamentosRelatorios,
  floatVal, 
  applyStockDeltas,
  applyStockAbsoluteValues,
  buscarProdutosPorIds, 
  handleCollectionList 
} = require("./helpers");
const {
  validateAndFormatDate,
  validateStoreByName,
  validateProductsAndQuantities
} = require("./validation");

// 1. MOVIMENTAÇÕES
router.get("/movimentacoes", async (req, res) => {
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

    if (userLojas && userLojas.length === 0) {
      return res.json({ total: 0, results: [] });
    }

    const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
    let query = db.collection("movimentacoes")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
    } else if (userLojas) {
      const filtroLojas = aplicarFiltroLojasPermitidas(query, "idLoja", userLojas);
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
      const lojaNome = lojaMap[d.idLoja] || "";
      
      if (userLojas && !userLojas.includes(d.idLoja)) return;
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;

      list.push({
        ID: doc.id,
        DATA: d.data,
        LOJA: lojaNome,
        idLoja: d.idLoja,
        MOVIMENTO_TOTAL: d.movimentoTotal,
        PLANOS: d.planos,
        CRIACOES: d.criacoes,
        ACESSORIOS: d.acessorios,
        COSTURAS: d.costuras,
        MODA_PRAIA: d.modaPraia,
        VISA_CREDITO: d.visaCredito,
        VISA_DEBITO: d.visaDebito,
        MASTER_CREDITO: d.masterCredito,
        MASTER_DEBITO: d.masterDebito,
        AMEX_CREDITO: d.amexCredito,
        HIPERCARD_CREDITO: d.hipercardCredito,
        DEPOSITO_DINHEIRO: d.depositoDinheiro,
        DEPOSITO_CHEQUE: d.depositoCheque,
        QTDE_BONES_BORDADOS: d.qtdeBonesBordados,
        QTDE_BONES_LISOS: d.qtdeBonesLisos,
        DESPESAS: d.despesas,
        OBSERVACOES: d.observacoes
      });
    });
    
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.get("/movimentacoes/:id", async (req, res) => {
  try {
    const [doc, { lojaMap }] = await Promise.all([
      db.collection("movimentacoes").doc(req.params.id).get(),
      getMapeamentosRelatorios()
    ]);
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    res.json({ id: doc.id, ...d, lojaNome: lojaMap[d.idLoja] || "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/movimentacoes/nova", async (req, res) => {
  try {
    const { DATA, LOJA, MOVIMENTO_TOTAL, PLANOS, CRIACOES, ACESSORIOS, COSTURAS, MODA_PRAIA, VISA_CREDITO, VISA_DEBITO, MASTER_CREDITO, MASTER_DEBITO, AMEX_CREDITO, HIPERCARD_CREDITO, DEPOSITO_DINHEIRO, DEPOSITO_CHEQUE, QTDE_BONES_BORDADOS, QTDE_BONES_LISOS, DESPESAS, OBSERVACOES, codigo, quantidade, username } = req.body;
    
    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [storeVal, itemVal] = await Promise.all([
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("movimentacoes").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });

    const qtdBordados = parseInt(QTDE_BONES_BORDADOS) || 0;
    const qtdLisos = parseInt(QTDE_BONES_LISOS) || 0;
    if (qtdBordados < 0 || qtdLisos < 0) {
      return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
    }

    const docRef = await db.collection("movimentacoes").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      movimentoTotal: floatVal(MOVIMENTO_TOTAL),
      planos: floatVal(PLANOS),
      criacoes: floatVal(CRIACOES),
      acessorios: floatVal(ACESSORIOS),
      costuras: floatVal(COSTURAS),
      modaPraia: floatVal(MODA_PRAIA),
      visaCredito: floatVal(VISA_CREDITO),
      visaDebito: floatVal(VISA_DEBITO),
      masterCredito: floatVal(MASTER_CREDITO),
      masterDebito: floatVal(MASTER_DEBITO),
      amexCredito: floatVal(AMEX_CREDITO),
      hipercardCredito: floatVal(HIPERCARD_CREDITO),
      depositoDinheiro: floatVal(DEPOSITO_DINHEIRO),
      depositoCheque: floatVal(DEPOSITO_CHEQUE),
      qtdeBonesBordados: qtdBordados,
      qtdeBonesLisos: qtdLisos,
      despesas: DESPESAS || "",
      observacoes: OBSERVACOES || "",
      itens
    });
    await applyStockDeltas(itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade })));
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/movimentacoes/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, MOVIMENTO_TOTAL, PLANOS, CRIACOES, ACESSORIOS, COSTURAS, MODA_PRAIA, VISA_CREDITO, VISA_DEBITO, MASTER_CREDITO, MASTER_DEBITO, AMEX_CREDITO, HIPERCARD_CREDITO, DEPOSITO_DINHEIRO, DEPOSITO_CHEQUE, QTDE_BONES_BORDADOS, QTDE_BONES_LISOS, DESPESAS, OBSERVACOES, codigo, quantidade, username } = req.body;
    
    const docRef = db.collection("movimentacoes").doc(id);

    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [oldSnap, storeVal, itemVal] = await Promise.all([
      docRef.get(),
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const oldData = oldSnap.data();
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("movimentacoes").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(2).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });

    const qtdBordados = parseInt(QTDE_BONES_BORDADOS) || 0;
    const qtdLisos = parseInt(QTDE_BONES_LISOS) || 0;
    if (qtdBordados < 0 || qtdLisos < 0) {
      return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
    }

    await Promise.all([
      docRef.collection("historico").add({ ...oldData, _savedAt: new Date().toISOString(), _savedBy: username || "sistema" }),
      applyStockDeltas([
        ...(oldData.itens || []).map(item => ({ idLoja: oldData.idLoja, idProduto: item.idProduto, delta: item.quantidade })),
        ...itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade }))
      ])
    ]);

    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      movimentoTotal: floatVal(MOVIMENTO_TOTAL),
      planos: floatVal(PLANOS),
      criacoes: floatVal(CRIACOES),
      acessorios: floatVal(ACESSORIOS),
      costuras: floatVal(COSTURAS),
      modaPraia: floatVal(MODA_PRAIA),
      visaCredito: floatVal(VISA_CREDITO),
      visaDebito: floatVal(VISA_DEBITO),
      masterCredito: floatVal(MASTER_CREDITO),
      masterDebito: floatVal(MASTER_DEBITO),
      amexCredito: floatVal(AMEX_CREDITO),
      hipercardCredito: floatVal(HIPERCARD_CREDITO),
      depositoDinheiro: floatVal(DEPOSITO_DINHEIRO),
      depositoCheque: floatVal(DEPOSITO_CHEQUE),
      qtdeBonesBordados: qtdBordados,
      qtdeBonesLisos: qtdLisos,
      despesas: DESPESAS || "",
      observacoes: OBSERVACOES || "",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/movimentacoes/deletar", async (req, res) => {
  try {
    const docRef = db.collection("movimentacoes").doc(req.body.id);
    const snap = await docRef.get();
    if (snap.exists) {
      const d = snap.data();
      if (d.itens) await applyStockDeltas(d.itens.map(item => ({ idLoja: d.idLoja, idProduto: item.idProduto, delta: item.quantidade })));
    }
    await docRef.delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 2. TROCAS
router.get("/trocas", async (req, res) => {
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

    if (userLojas && userLojas.length === 0) {
      return res.json({ total: 0, results: [] });
    }

    const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
    let query = db.collection("trocas")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
    } else if (userLojas) {
      const filtroLojas = aplicarFiltroLojasPermitidas(query, "idLoja", userLojas);
      query = filtroLojas.query;
      if (filtroLojas.applied) {
        userLojas = null;
      }
    }

    const snapshot = await query
      .orderBy("data", "desc")
      .limit(200)
      .get();

    const semCodigo = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      if (userLojas && !userLojas.includes(d.idLoja)) return;
      if (!d.codigoEntrada && d.idProdutoEntrada) semCodigo.push(d.idProdutoEntrada);
      if (!d.codigoSaida && d.idProdutoSaida) semCodigo.push(d.idProdutoSaida);
    });

    const prodMap = {};
    if (semCodigo.length > 0) {
      const prodDocs = await buscarProdutosPorIds(semCodigo);
      prodDocs.forEach(doc => { prodMap[doc.id] = doc.data().codigo; });
    }

    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      const lojaNome = lojaMap[d.idLoja] || "";
      if (userLojas && !userLojas.includes(d.idLoja)) return;
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;

      list.push({
        ID: doc.id,
        DATA: d.data,
        LOJA: lojaNome,
        idLoja: d.idLoja,
        CODIGO_ORIGEM: d.codigoEntrada || prodMap[d.idProdutoEntrada] || "",
        QTDE_ORIGEM: d.quantidadeEntrada,
        CODIGO_DESTINO: d.codigoSaida || prodMap[d.idProdutoSaida] || "",
        QTDE_DESTINO: d.quantidadeSaida
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.get("/trocas/:id", async (req, res) => {
  try {
    const doc = await db.collection("trocas").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();

    const needsLookup = !d.codigoEntrada || !d.codigoSaida;
    const promises = [getMapeamentosRelatorios()];
    if (needsLookup) {
      promises.push(
        db.collection("produto").doc(d.idProdutoEntrada).get(),
        db.collection("produto").doc(d.idProdutoSaida).get()
      );
    }
    const [{ lojaMap }, prodEntradaDoc, prodSaidaDoc] = await Promise.all(promises);

    res.json({
      id: doc.id,
      ...d,
      lojaNome: lojaMap[d.idLoja] || "",
      CODIGO_ORIGEM: d.codigoEntrada || (prodEntradaDoc && prodEntradaDoc.exists ? prodEntradaDoc.data().codigo : ""),
      CODIGO_DESTINO: d.codigoSaida || (prodSaidaDoc && prodSaidaDoc.exists ? prodSaidaDoc.data().codigo : "")
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/trocas/nova", async (req, res) => {
  try {
    const { DATA, LOJA, CODIGO_ORIGEM, QTDE_ORIGEM, CODIGO_DESTINO, QTDE_DESTINO, username } = req.body;
    
    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [storeVal, peSnap, psSnap] = await Promise.all([
      validateStoreByName(LOJA),
      db.collection("produto").where("codigo", "==", String(CODIGO_ORIGEM).toUpperCase().trim()).limit(1).get(),
      db.collection("produto").where("codigo", "==", String(CODIGO_DESTINO).toUpperCase().trim()).limit(1).get()
    ]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (peSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + CODIGO_ORIGEM } });
    if (psSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + CODIGO_DESTINO } });
    const idLoja = storeVal.id;

    const qtdOrigem = parseInt(QTDE_ORIGEM) || 0;
    const qtdDestino = parseInt(QTDE_DESTINO) || 0;
    if (qtdOrigem < 0 || qtdDestino < 0) {
      return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });
    }

    const docRef = await db.collection("trocas").add({
      data: formattedDate,
      idLoja,
      idProdutoEntrada: peSnap.docs[0].id,
      codigoEntrada: String(CODIGO_ORIGEM).toUpperCase().trim(),
      quantidadeEntrada: qtdOrigem,
      idProdutoSaida: psSnap.docs[0].id,
      codigoSaida: String(CODIGO_DESTINO).toUpperCase().trim(),
      quantidadeSaida: qtdDestino,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema"
    });
    await applyStockDeltas([
      { idLoja, idProduto: peSnap.docs[0].id, delta: qtdOrigem },
      { idLoja, idProduto: psSnap.docs[0].id, delta: -qtdDestino }
    ]);
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/trocas/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, CODIGO_ORIGEM, QTDE_ORIGEM, CODIGO_DESTINO, QTDE_DESTINO, username } = req.body;
    const docRef = db.collection("trocas").doc(id);

    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [oldSnap, storeVal, peSnap, psSnap] = await Promise.all([
      docRef.get(),
      validateStoreByName(LOJA),
      db.collection("produto").where("codigo", "==", String(CODIGO_ORIGEM).toUpperCase().trim()).limit(1).get(),
      db.collection("produto").where("codigo", "==", String(CODIGO_DESTINO).toUpperCase().trim()).limit(1).get()
    ]);
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Troca não encontrada" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (peSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + CODIGO_ORIGEM } });
    if (psSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + CODIGO_DESTINO } });
    const idLoja = storeVal.id;
    const oldData = oldSnap.data();

    const qtdOrigem = parseInt(QTDE_ORIGEM) || 0;
    const qtdDestino = parseInt(QTDE_DESTINO) || 0;
    if (qtdOrigem < 0 || qtdDestino < 0) {
      return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });
    }

    await Promise.all([
      docRef.collection("historico").add({ ...oldData, _savedAt: new Date().toISOString(), _savedBy: username || "sistema" }),
      applyStockDeltas([
        { idLoja: oldData.idLoja, idProduto: oldData.idProdutoEntrada, delta: -oldData.quantidadeEntrada },
        { idLoja: oldData.idLoja, idProduto: oldData.idProdutoSaida, delta: oldData.quantidadeSaida },
        { idLoja, idProduto: peSnap.docs[0].id, delta: qtdOrigem },
        { idLoja, idProduto: psSnap.docs[0].id, delta: -qtdDestino }
      ])
    ]);
    await docRef.update({
      data: formattedDate,
      idLoja,
      idProdutoEntrada: peSnap.docs[0].id,
      codigoEntrada: String(CODIGO_ORIGEM).toUpperCase().trim(),
      quantidadeEntrada: qtdOrigem,
      idProdutoSaida: psSnap.docs[0].id,
      codigoSaida: String(CODIGO_DESTINO).toUpperCase().trim(),
      quantidadeSaida: qtdDestino,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema"
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/trocas/deletar", async (req, res) => {
  try {
    const docRef = db.collection("trocas").doc(req.body.id);
    const snap = await docRef.get();
    if (snap.exists) {
      const d = snap.data();
      await applyStockDeltas([
        { idLoja: d.idLoja, idProduto: d.idProdutoSaida, delta: d.quantidadeSaida },
        { idLoja: d.idLoja, idProduto: d.idProdutoEntrada, delta: -d.quantidadeEntrada }
      ]);
    }
    await docRef.delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 3. DANIFICADOS
router.get("/danificados", (req, res) => handleCollectionList("danificados", req, res));

router.get("/danificados/:id", async (req, res) => {
  try {
    const [doc, { lojaMap }] = await Promise.all([
      db.collection("danificados").doc(req.params.id).get(),
      getMapeamentosRelatorios()
    ]);
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    res.json({ id: doc.id, ...d, lojaNome: lojaMap[d.idLoja] || "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/danificados/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    
    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [storeVal, itemVal] = await Promise.all([
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("danificados").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    
    const docRef = await db.collection("danificados").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    await applyStockDeltas(itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade })));
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/danificados/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("danificados").doc(id);

    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [oldSnap, storeVal, itemVal] = await Promise.all([
      docRef.get(),
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const oldData = oldSnap.data();
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("danificados").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(2).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    
    await Promise.all([
      docRef.collection("historico").add({ ...oldData, _savedAt: new Date().toISOString(), _savedBy: username || "sistema" }),
      applyStockDeltas([
        ...(oldData.itens || []).map(item => ({ idLoja: oldData.idLoja, idProduto: item.idProduto, delta: item.quantidade })),
        ...itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade }))
      ])
    ]);

    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/danificados/deletar", async (req, res) => {
  try {
    const docRef = db.collection("danificados").doc(req.body.id);
    const snap = await docRef.get();
    if (snap.exists) {
      const d = snap.data();
      if (d.itens) await applyStockDeltas(d.itens.map(item => ({ idLoja: d.idLoja, idProduto: item.idProduto, delta: item.quantidade })));
    }
    await docRef.delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 4. ENTRADAS
router.get("/entradas", (req, res) => handleCollectionList("entradas", req, res));

router.get("/entradas/:id", async (req, res) => {
  try {
    const [doc, { lojaMap }] = await Promise.all([
      db.collection("entradas").doc(req.params.id).get(),
      getMapeamentosRelatorios()
    ]);
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    res.json({ id: doc.id, ...d, lojaNome: lojaMap[d.idLoja] || "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/entradas/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    
    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [storeVal, itemVal] = await Promise.all([
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("entradas").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    
    const docRef = await db.collection("entradas").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    await applyStockDeltas(itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: item.quantidade })));
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/entradas/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("entradas").doc(id);

    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [oldSnap, storeVal, itemVal] = await Promise.all([
      docRef.get(),
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Entrada não encontrada" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const oldData = oldSnap.data();
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("entradas").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(2).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    
    await Promise.all([
      docRef.collection("historico").add({ ...oldData, _savedAt: new Date().toISOString(), _savedBy: username || "sistema" }),
      applyStockDeltas([
        ...(oldData.itens || []).map(item => ({ idLoja: oldData.idLoja, idProduto: item.idProduto, delta: -item.quantidade })),
        ...itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: item.quantidade }))
      ])
    ]);

    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/entradas/deletar", async (req, res) => {
  try {
    const docRef = db.collection("entradas").doc(req.body.id);
    const snap = await docRef.get();
    if (snap.exists) {
      const d = snap.data();
      if (d.itens) await applyStockDeltas(d.itens.map(item => ({ idLoja: d.idLoja, idProduto: item.idProduto, delta: -item.quantidade })));
    }
    await docRef.delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 5. TRANSFERÊNCIAS
router.get("/transferencias", (req, res) => handleCollectionList("transferencias", req, res));

router.get("/transferencias/:id", async (req, res) => {
  try {
    const [doc, { lojaMap }] = await Promise.all([
      db.collection("transferencias").doc(req.params.id).get(),
      getMapeamentosRelatorios()
    ]);
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    res.json({
      id: doc.id,
      ...d,
      lojaOrigemNome: lojaMap[d.idLojaOrigem] || "",
      lojaDestinoNome: lojaMap[d.idLojaDestino] || ""
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/transferencias/nova", async (req, res) => {
  try {
    const { DATA, LOJA_ORIGEM, LOJA_DESTINO, codigo, quantidade, username } = req.body;
    
    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [storeOrigVal, storeDestVal, itemVal] = await Promise.all([
      validateStoreByName(LOJA_ORIGEM),
      validateStoreByName(LOJA_DESTINO),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!storeOrigVal.success || !storeDestVal.success) {
      return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    }
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const idLojaOrigem = storeOrigVal.id;
    const idLojaDestino = storeDestVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("transferencias").where("idLojaOrigem", "==", idLojaOrigem).where("idLojaDestino", "==", idLojaDestino).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    
    const docRef = await db.collection("transferencias").add({
      data: formattedDate,
      idLojaOrigem,
      idLojaDestino,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    await applyStockDeltas(itens.flatMap(item => ([
      { idLoja: idLojaOrigem, idProduto: item.idProduto, delta: -item.quantidade },
      { idLoja: idLojaDestino, idProduto: item.idProduto, delta: item.quantidade }
    ])));
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/transferencias/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA_ORIGEM, LOJA_DESTINO, codigo, quantidade, username } = req.body;
    const docRef = db.collection("transferencias").doc(id);

    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [oldSnap, storeOrigVal, storeDestVal, itemVal] = await Promise.all([
      docRef.get(),
      validateStoreByName(LOJA_ORIGEM),
      validateStoreByName(LOJA_DESTINO),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Transferência não encontrada" } });
    if (!storeOrigVal.success || !storeDestVal.success) {
      return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    }
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const oldData = oldSnap.data();
    const idLojaOrigem = storeOrigVal.id;
    const idLojaDestino = storeDestVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("transferencias").where("idLojaOrigem", "==", idLojaOrigem).where("idLojaDestino", "==", idLojaDestino).where("data", "==", formattedDate).limit(2).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    
    await Promise.all([
      docRef.collection("historico").add({ ...oldData, _savedAt: new Date().toISOString(), _savedBy: username || "sistema" }),
      applyStockDeltas([
        ...(oldData.itens || []).flatMap(item => ([
          { idLoja: oldData.idLojaOrigem, idProduto: item.idProduto, delta: item.quantidade },
          { idLoja: oldData.idLojaDestino, idProduto: item.idProduto, delta: -item.quantidade }
        ])),
        ...itens.flatMap(item => ([
          { idLoja: idLojaOrigem, idProduto: item.idProduto, delta: -item.quantidade },
          { idLoja: idLojaDestino, idProduto: item.idProduto, delta: item.quantidade }
        ]))
      ])
    ]);

    await docRef.update({
      data: formattedDate,
      idLojaOrigem,
      idLojaDestino,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/transferencias/deletar", async (req, res) => {
  try {
    const docRef = db.collection("transferencias").doc(req.body.id);
    const snap = await docRef.get();
    if (snap.exists) {
      const d = snap.data();
      if (d.itens) await applyStockDeltas(d.itens.flatMap(item => ([
        { idLoja: d.idLojaOrigem, idProduto: item.idProduto, delta: item.quantidade },
        { idLoja: d.idLojaDestino, idProduto: item.idProduto, delta: -item.quantidade }
      ])));
    }
    await docRef.delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 6. CONTAGENS
router.get("/contagens", (req, res) => handleCollectionList("contagens", req, res));

router.get("/contagens/:id", async (req, res) => {
  try {
    const [doc, { lojaMap }] = await Promise.all([
      db.collection("contagens").doc(req.params.id).get(),
      getMapeamentosRelatorios()
    ]);
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    res.json({ id: doc.id, ...d, lojaNome: lojaMap[d.idLoja] || "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/contagens/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    
    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [storeVal, itemVal] = await Promise.all([
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("contagens").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    
    const docRef = await db.collection("contagens").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    await applyStockAbsoluteValues(itens.map(item => ({ idLoja, idProduto: item.idProduto, quantidade: item.quantidade })));
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/contagens/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("contagens").doc(id);

    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [oldSnap, storeVal, itemVal] = await Promise.all([
      docRef.get(),
      validateStoreByName(LOJA),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Contagem não encontrada" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const idLoja = storeVal.id;
    const itens = itemVal.items;

    const dupCheck = await db.collection("contagens").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(2).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    
    await Promise.all([
      docRef.collection("historico").add({ ...oldSnap.data(), _savedAt: new Date().toISOString(), _savedBy: username || "sistema" }),
      applyStockAbsoluteValues(itens.map(item => ({ idLoja, idProduto: item.idProduto, quantidade: item.quantidade })))
    ]);

    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/contagens/deletar", async (req, res) => {
  try {
    await db.collection("contagens").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 7. PREVISÕES
router.get("/previsoes", (req, res) => handleCollectionList("previsoes", req, res));

router.get("/previsoes/:id", async (req, res) => {
  try {
    const doc = await db.collection("previsoes").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    res.json({ id: doc.id, ...doc.data() });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/previsoes/nova", async (req, res) => {
  try {
    const { DATA, codigo, quantidade, username } = req.body;
    
    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;
    
    const [dupCheck, itemVal] = await Promise.all([
      db.collection("previsoes").where("data", "==", formattedDate).limit(1).get(),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const itens = itemVal.items;
    
    const docRef = await db.collection("previsoes").add({
      data: formattedDate,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/previsoes/editar", async (req, res) => {
  try {
    const { id, DATA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("previsoes").doc(id);

    const dateVal = validateAndFormatDate(DATA);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const formattedDate = dateVal.date;

    const [oldSnap, dupCheck, itemVal] = await Promise.all([
      docRef.get(),
      db.collection("previsoes").where("data", "==", formattedDate).limit(2).get(),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Previsão não encontrada" } });
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const itens = itemVal.items;
    
    await docRef.collection("historico").add({ ...oldSnap.data(), _savedAt: new Date().toISOString(), _savedBy: username || "sistema" });
    await docRef.update({
      data: formattedDate,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/previsoes/deletar", async (req, res) => {
  try {
    await db.collection("previsoes").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

module.exports = router;
