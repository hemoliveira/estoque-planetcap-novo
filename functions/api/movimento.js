const express = require("express");
const router = express.Router();
const { 
  db, 
  resolveDateRange, 
  resolveLojaIdFilter, 
  floatVal, 
  updateStock, 
  setStockAbsolute, 
  buscarProdutosPorIds, 
  handleCollectionList 
} = require("./helpers");

// 1. MOVIMENTAÇÕES
router.get("/movimentacoes", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    const lojasSnapshot = await db.collection("loja").get();
    const lojaMap = {};
    lojasSnapshot.forEach(doc => { lojaMap[doc.id] = doc.data().nome; });
    
    let userLojas = null;
    if (username) {
      const uSnap = await db.collection("usuario").where("username", "==", username).limit(1).get();
      if (!uSnap.empty) {
        const uData = uSnap.docs[0].data();
        if (uData.perfil !== "ADMINISTRADOR" && uData.perfil !== "SUPERVISOR") {
          userLojas = uData.lojas || [];
        }
      }
    }

    const lojaIdFiltro = resolveLojaIdFilter(LOJA, lojaMap);
    let query = db.collection("movimentacoes")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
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
    const doc = await db.collection("movimentacoes").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/movimentacoes/nova", async (req, res) => {
  try {
    const { DATA, LOJA, MOVIMENTO_TOTAL, PLANOS, CRIACOES, ACESSORIOS, COSTURAS, MODA_PRAIA, VISA_CREDITO, VISA_DEBITO, MASTER_CREDITO, MASTER_DEBITO, AMEX_CREDITO, HIPERCARD_CREDITO, DEPOSITO_DINHEIRO, DEPOSITO_CHEQUE, QTDE_BONES_BORDADOS, QTDE_BONES_LISOS, DESPESAS, OBSERVACOES, codigo, quantidade, username } = req.body;
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("movimentacoes").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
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
      qtdeBonesBordados: parseInt(QTDE_BONES_BORDADOS) || 0,
      qtdeBonesLisos: parseInt(QTDE_BONES_LISOS) || 0,
      despesas: DESPESAS || "",
      observacoes: OBSERVACOES || "",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/movimentacoes/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, MOVIMENTO_TOTAL, PLANOS, CRIACOES, ACESSORIOS, COSTURAS, MODA_PRAIA, VISA_CREDITO, VISA_DEBITO, MASTER_CREDITO, MASTER_DEBITO, AMEX_CREDITO, HIPERCARD_CREDITO, DEPOSITO_DINHEIRO, DEPOSITO_CHEQUE, QTDE_BONES_BORDADOS, QTDE_BONES_LISOS, DESPESAS, OBSERVACOES, codigo, quantidade, username } = req.body;
    
    const docRef = db.collection("movimentacoes").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    const oldData = oldSnap.data();
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("movimentacoes").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLoja, item.idProduto, item.quantidade);
      }
    }
    // Deduzir estoque novo
    for (const item of itens) {
      await updateStock(idLoja, item.idProduto, -item.quantidade);
    }
    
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
      qtdeBonesBordados: parseInt(QTDE_BONES_BORDADOS) || 0,
      qtdeBonesLisos: parseInt(QTDE_BONES_LISOS) || 0,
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
    await db.collection("movimentacoes").doc(req.body.id).delete();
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
    let query = db.collection("trocas")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
    }

    const snapshot = await query
      .orderBy("data", "desc")
      .limit(200)
      .get();

    // Coleta apenas os IDs de produtos realmente presentes nos resultados
    const produtoIds = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      const lojaNome = lojaMap[d.idLoja] || "";
      if (userLojas && !userLojas.includes(d.idLoja)) return;
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;
      if (d.idProdutoEntrada) produtoIds.push(d.idProdutoEntrada);
      if (d.idProdutoSaida) produtoIds.push(d.idProdutoSaida);
    });

    // Busca apenas os produtos necessários do lote de resultados
    const prodMap = {};
    if (produtoIds.length > 0) {
      const prodDocs = await buscarProdutosPorIds(produtoIds);
      prodDocs.forEach(doc => {
        prodMap[doc.id] = doc.data().codigo;
      });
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
        CODIGO_ORIGEM: prodMap[d.idProdutoEntrada] || "",
        QTDE_ORIGEM: d.quantidadeEntrada,
        CODIGO_DESTINO: prodMap[d.idProdutoSaida] || "",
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
    
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    const prodEntradaDoc = await db.collection("produto").doc(d.idProdutoEntrada).get();
    const prodSaidaDoc = await db.collection("produto").doc(d.idProdutoSaida).get();
    
    res.json({
      id: doc.id,
      ...d,
      lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "",
      CODIGO_ORIGEM: prodEntradaDoc.exists ? prodEntradaDoc.data().codigo : "",
      CODIGO_DESTINO: prodSaidaDoc.exists ? prodSaidaDoc.data().codigo : ""
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/trocas/nova", async (req, res) => {
  try {
    const { DATA, LOJA, CODIGO_ORIGEM, QTDE_ORIGEM, CODIGO_DESTINO, QTDE_DESTINO, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    const peSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_ORIGEM).toUpperCase().trim()).limit(1).get();
    const psSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_DESTINO).toUpperCase().trim()).limit(1).get();
    if (peSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + CODIGO_ORIGEM } });
    if (psSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + CODIGO_DESTINO } });
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const docRef = await db.collection("trocas").add({
      data: formattedDate,
      idLoja,
      idProdutoEntrada: peSnap.docs[0].id,
      quantidadeEntrada: parseInt(QTDE_ORIGEM) || 0,
      idProdutoSaida: psSnap.docs[0].id,
      quantidadeSaida: parseInt(QTDE_DESTINO) || 0,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema"
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/trocas/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, CODIGO_ORIGEM, QTDE_ORIGEM, CODIGO_DESTINO, QTDE_DESTINO, username } = req.body;
    const docRef = db.collection("trocas").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Troca não encontrada" } });
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    const peSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_ORIGEM).toUpperCase().trim()).limit(1).get();
    const psSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_DESTINO).toUpperCase().trim()).limit(1).get();
    if (peSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + CODIGO_ORIGEM } });
    if (psSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + CODIGO_DESTINO } });
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    await docRef.update({
      data: formattedDate,
      idLoja,
      idProdutoEntrada: peSnap.docs[0].id,
      quantidadeEntrada: parseInt(QTDE_ORIGEM) || 0,
      idProdutoSaida: psSnap.docs[0].id,
      quantidadeSaida: parseInt(QTDE_DESTINO) || 0,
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
    await db.collection("trocas").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 3. DANIFICADOS
router.get("/danificados", (req, res) => handleCollectionList("danificados", req, res));

router.get("/danificados/:id", async (req, res) => {
  try {
    const doc = await db.collection("danificados").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/danificados/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("danificados").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("danificados").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/danificados/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("danificados").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    const oldData = oldSnap.data();
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("danificados").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo (adicionar de volta)
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLoja, item.idProduto, item.quantidade);
      }
    }
    // Deduzir novo
    for (const item of itens) {
      await updateStock(idLoja, item.idProduto, -item.quantidade);
    }
    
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
    await db.collection("danificados").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 4. ENTRADAS
router.get("/entradas", (req, res) => handleCollectionList("entradas", req, res));

router.get("/entradas/:id", async (req, res) => {
  try {
    const doc = await db.collection("entradas").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/entradas/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("entradas").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("entradas").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/entradas/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("entradas").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Entrada não encontrada" } });
    const oldData = oldSnap.data();
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("entradas").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo (remover)
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLoja, item.idProduto, -item.quantidade);
      }
    }
    // Adicionar novo
    for (const item of itens) {
      await updateStock(idLoja, item.idProduto, item.quantidade);
    }
    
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
    await db.collection("entradas").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 5. TRANSFERÊNCIAS
router.get("/transferencias", (req, res) => handleCollectionList("transferencias", req, res));

router.get("/transferencias/:id", async (req, res) => {
  try {
    const doc = await db.collection("transferencias").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaOrig = await db.collection("loja").doc(d.idLojaOrigem).get();
    const lojaDest = await db.collection("loja").doc(d.idLojaDestino).get();
    res.json({
      id: doc.id,
      ...d,
      lojaOrigemNome: lojaOrig.exists ? lojaOrig.data().nome : "",
      lojaDestinoNome: lojaDest.exists ? lojaDest.data().nome : ""
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/transferencias/nova", async (req, res) => {
  try {
    const { DATA, LOJA_ORIGEM, LOJA_DESTINO, codigo, quantidade, username } = req.body;
    const loSnap = await db.collection("loja").where("nome", "==", LOJA_ORIGEM).limit(1).get();
    const ldSnap = await db.collection("loja").where("nome", "==", LOJA_DESTINO).limit(1).get();
    if (loSnap.empty || ldSnap.empty) return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    
    const idLojaOrigem = loSnap.docs[0].id;
    const idLojaDestino = ldSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("transferencias").where("idLojaOrigem", "==", idLojaOrigem).where("idLojaDestino", "==", idLojaDestino).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("transferencias").add({
      data: formattedDate,
      idLojaOrigem,
      idLojaDestino,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/transferencias/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA_ORIGEM, LOJA_DESTINO, codigo, quantidade, username } = req.body;
    const docRef = db.collection("transferencias").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Transferência não encontrada" } });
    const oldData = oldSnap.data();
    
    const loSnap = await db.collection("loja").where("nome", "==", LOJA_ORIGEM).limit(1).get();
    const ldSnap = await db.collection("loja").where("nome", "==", LOJA_DESTINO).limit(1).get();
    if (loSnap.empty || ldSnap.empty) return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    
    const idLojaOrigem = loSnap.docs[0].id;
    const idLojaDestino = ldSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("transferencias").where("idLojaOrigem", "==", idLojaOrigem).where("idLojaDestino", "==", idLojaDestino).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo (adicionar à origem antiga, remover do destino antigo)
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLojaOrigem, item.idProduto, item.quantidade);
        await updateStock(oldData.idLojaDestino, item.idProduto, -item.quantidade);
      }
    }
    // Aplicar novo estoque (remover da origem, adicionar ao destino)
    for (const item of itens) {
      await updateStock(idLojaOrigem, item.idProduto, -item.quantidade);
      await updateStock(idLojaDestino, item.idProduto, item.quantidade);
    }
    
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
    await db.collection("transferencias").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 6. CONTAGENS
router.get("/contagens", (req, res) => handleCollectionList("contagens", req, res));

router.get("/contagens/:id", async (req, res) => {
  try {
    const doc = await db.collection("contagens").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/contagens/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("contagens").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("contagens").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/contagens/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("contagens").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Contagem não encontrada" } });
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("contagens").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    for (const item of itens) {
      await setStockAbsolute(idLoja, item.idProduto, item.quantidade);
    }
    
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
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("previsoes").where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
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
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Previsão não encontrada" } });
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("previsoes").where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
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
