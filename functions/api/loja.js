const express = require("express");
const router = express.Router();
const { getMapeamentosRelatorios } = require("./helpers");

// Endpoints de Lojas
router.get("/", async (req, res) => {
  try {
    const { lojasList } = await getMapeamentosRelatorios();
    const list = lojasList.map(loja => ({
      ID: loja.id,
      NOME: loja.nome,
      ORDEM: loja.ordem,
      EMAIL: loja.email
    }));
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

module.exports = router;
