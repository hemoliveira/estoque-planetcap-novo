const express = require("express");
const router = express.Router();
const { db, invalidateMapeamentosRelatorios, syncNomeProdutos } = require("./helpers");

// Endpoints de Categorias
router.get("/", async (req, res) => {
  try {
    const snapshot = await db.collection("categoria").orderBy("nome").get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        NOME: d.nome,
        CONTATO: d.contato || '',
        TELEFONE: d.telefone || ''
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/nova", async (req, res) => {
  const { nome } = req.body;
  if (!nome) return res.json({ success: false, errors: { reason: "Nome é obrigatório" } });
  try {
    const snapshot = await db.collection("categoria").where("nome", "==", nome.toUpperCase()).limit(1).get();
    if (!snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Categoria já existe!" } });
    }

    const docRef = await db.collection("categoria").add({ nome: nome.toUpperCase() });
    invalidateMapeamentosRelatorios();
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/editar", async (req, res) => {
  const { id, nome } = req.body;
  if (!id || !nome) return res.json({ success: false, errors: { reason: "ID e Nome são obrigatórios" } });
  try {
    const snapshot = await db.collection("categoria").where("nome", "==", nome.toUpperCase()).limit(2).get();
    let duplicado = false;
    snapshot.forEach(doc => {
      if (doc.id !== id) {
        duplicado = true;
      }
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Categoria já existe com este nome!" } });
    }

    const novoNome = nome.toUpperCase();
    await Promise.all([
      db.collection("categoria").doc(id).update({ nome: novoNome }),
      syncNomeProdutos("idCategoria", id, novoNome)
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
    const prodSnapshot = await db.collection("produto").where("idCategoria", "==", id).limit(1).get();
    if (!prodSnapshot.empty) {
      return res.json({ success: false, errors: { reason: "Categoria não pôde ser removida, está sendo referenciada em um produto!" } });
    }

    await db.collection("categoria").doc(id).delete();
    invalidateMapeamentosRelatorios();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

module.exports = router;
