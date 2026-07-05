const express = require("express");
const router = express.Router();
const { getMapeamentosRelatorios } = require("./helpers");
const { logRouteError } = require("./logger");

router.get("/", async (req, res) => {
    try {
        const { lojasList } = await getMapeamentosRelatorios();
        const list = lojasList.map(loja => ({
            id: loja.id,
            nome: loja.nome,
            ordem: loja.ordem,
            email: loja.email
        }));
        res.json({ total: list.length, results: list });
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
