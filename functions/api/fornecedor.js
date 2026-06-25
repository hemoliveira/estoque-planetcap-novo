const express = require("express");
const router = express.Router();
const { db, getMapeamentosRelatorios, invalidateMapeamentosRelatorios, syncNomeProdutos } = require("./helpers");

// Endpoints de Fornecedores
router.get("/", async (req, res) => {
  try {
    const { fornMap, fornOrdem } = await getMapeamentosRelatorios();
    const list = Object.keys(fornMap)
      .map(id => ({
        ID: id,
        NOME: fornMap[id],
        ORDEM: fornOrdem[id] || 0
      }))
      .sort((a, b) => {
        if (a.ORDEM !== b.ORDEM) return a.ORDEM - b.ORDEM;
        return String(a.NOME || "").localeCompare(String(b.NOME || ""));
      });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/novo", async (req, res) => {
  const { nome, ordem } = req.body;
  if (!nome || ordem === undefined) return res.json({ success: false, errors: { reason: "Nome e Ordem são obrigatórios" } });
  try {
    const snapshot = await db.collection("fornecedor").where("nome", "==", nome.toUpperCase()).limit(1).get();
    if (!snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Fornecedor já existe!" } });
    }

    const docRef = await db.collection("fornecedor").add({ 
      nome: nome.toUpperCase(), 
      ordem: isNaN(parseInt(ordem)) ? 0 : parseInt(ordem) 
    });
    invalidateMapeamentosRelatorios();
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/editar", async (req, res) => {
  const { id, nome, ordem } = req.body;
  if (!id || !nome || ordem === undefined) return res.json({ success: false, errors: { reason: "ID, Nome e Ordem são obrigatórios" } });
  try {
    const snapshot = await db.collection("fornecedor").where("nome", "==", nome.toUpperCase()).limit(2).get();
    let duplicado = false;
    snapshot.forEach(doc => {
      if (doc.id !== id) {
        duplicado = true;
      }
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Fornecedor já existe com este nome!" } });
    }

    const novoNome = nome.toUpperCase();
    await Promise.all([
      db.collection("fornecedor").doc(id).update({ nome: novoNome, ordem: isNaN(parseInt(ordem)) ? 0 : parseInt(ordem) }),
      syncNomeProdutos("idFornecedor", id, novoNome)
    ]);
    invalidateMapeamentosRelatorios();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    const prodSnapshot = await db.collection("produto").where("idFornecedor", "==", id).limit(1).get();
    if (!prodSnapshot.empty) {
      return res.json({ success: false, errors: { reason: "Fornecedor não pôde ser removido, está sendo referenciado em um produto!" } });
    }

    await db.collection("fornecedor").doc(id).delete();
    invalidateMapeamentosRelatorios();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

module.exports = router;
