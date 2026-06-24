const express = require("express");
const router = express.Router();
const { db } = require("./helpers");

// Endpoints de Lojas
router.get("/", async (req, res) => {
  try {
    const snapshot = await db.collection("loja").orderBy("nome").get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        NOME: d.nome
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

module.exports = router;
