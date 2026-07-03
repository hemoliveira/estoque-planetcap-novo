const express = require("express");
const router = express.Router();
const { sql } = require("../db");

const {
    getMapeamentosRelatorios,
    applyStockAbsoluteValues,
    handleCollectionList,
    salvarHistorico,
    getOne,
    checkDup,
    crudNova
} = require("./helpers");

const {
    validateAndFormatDate,
    validateStoreByName,
    validateProductsAndQuantities
} = require("./validation");

router.get("/contagens", (req, res) => handleCollectionList("contagens", req, res));

router.get("/contagens/:id", async (req, res) => {
    const { lojaMap } = await getMapeamentosRelatorios();
    const r = await getOne("contagens", req.params.id, lojaMap);
    if (!r) return res.status(404).send("Não encontrado");
    res.json(r);
});

router.post("/contagens/nova", async (req, res) => {
    try {
        const { data, loja, codigo, quantidade, username } = req.body;
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [storeVal, itemVal] = await Promise.all([validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade, { allowNegative: true })]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const { id: idLoja } = storeVal; const itens = itemVal.items;
        const id = await crudNova("contagens", idLoja, dateVal.date, username, itens);
        if (!id) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });

        if (itens.length > 0) {
            const valueStrings = [];
            const params = [];
            let paramIndex = 1;
            for (const item of itens) {
                valueStrings.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2})`);
                params.push(id, item.idProduto, item.quantidade);
                paramIndex += 3;
            }
            await sql(`INSERT INTO contagem_produto (id_contagem, id_produto, quantidade) VALUES ${valueStrings.join(", ")}`, params);
        }

        await applyStockAbsoluteValues(itens.map(i => ({ idLoja, idProduto: i.idProduto, quantidade: i.quantidade })));
        res.json({ success: true, id });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/contagens/editar", async (req, res) => {
    try {
        const { id, data, loja, codigo, quantidade, username } = req.body;
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [oldRows, storeVal, itemVal] = await Promise.all([
            sql`SELECT * FROM contagem WHERE id=$1 LIMIT 1`,
            validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade, { allowNegative: true })
        ]);
        if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Contagem não encontrada" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const old = oldRows[0]; const { id: idLoja } = storeVal; const itens = itemVal.items;
        if (await checkDup("contagens", "id_loja", idLoja, dateVal.date, id))
            return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
        await Promise.all([
            salvarHistorico("contagens", id, old, username),
            applyStockAbsoluteValues(itens.map(i => ({ idLoja, idProduto: i.idProduto, quantidade: i.quantidade })))
        ]);

        await sql(`DELETE FROM contagem_produto WHERE id_contagem = $1`, [id]);
        if (itens.length > 0) {
            const valueStrings = [];
            const params = [];
            let paramIndex = 1;
            for (const item of itens) {
                valueStrings.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2})`);
                params.push(id, item.idProduto, item.quantidade);
                paramIndex += 3;
            }
            await sql(`INSERT INTO contagem_produto (id_contagem, id_produto, quantidade) VALUES ${valueStrings.join(", ")}`, params);
        }

        await sql(`UPDATE contagem SET id_loja=$1,data=$2::date,usuario=$3 WHERE id=$4`,
            [idLoja, dateVal.date, username || "sistema", id]);
        res.json({ success: true });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/contagens/deletar", async (req, res) => {
    try {
        await sql`DELETE FROM contagem WHERE id = ${req.body.id}`;
        res.json({ success: true });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

module.exports = router;
