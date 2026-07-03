const express = require("express");
const router = express.Router();
const { sql } = require("./db");

const {
    getMapeamentosRelatorios,
    applyStockDeltas,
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

router.get("/entradas", (req, res) => handleCollectionList("entradas", req, res));

router.get("/entradas/:id", async (req, res) => {
    const { lojaMap } = await getMapeamentosRelatorios();
    const r = await getOne("entradas", req.params.id, lojaMap);
    if (!r) return res.status(404).send("Não encontrado");
    res.json(r);
});

router.post("/entradas/nova", async (req, res) => {
    try {
        const { data, loja, codigo, quantidade, username } = req.body;
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [storeVal, itemVal] = await Promise.all([validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade)]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const { id: idLoja } = storeVal; const itens = itemVal.items;
        const id = await crudNova("entradas", idLoja, dateVal.date, username, itens);
        if (!id) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });

        if (itens.length > 0) {
            const valueStrings = [];
            const params = [];
            let paramIndex = 1;
            for (const item of itens) {
                valueStrings.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2})`);
                params.push(id, item.idProduto, item.quantidade);
                paramIndex += 3;
            }
            await sql(`INSERT INTO entrada_produto (id_entrada, id_produto, quantidade) VALUES ${valueStrings.join(", ")}`, params);
        }

        await applyStockDeltas(itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: i.quantidade })));
        res.json({ success: true, id });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/entradas/editar", async (req, res) => {
    try {
        const { id, data, loja, codigo, quantidade, username } = req.body;
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [oldRows, oldItensRows, storeVal, itemVal] = await Promise.all([
            sql(`SELECT * FROM entrada WHERE id = $1 LIMIT 1`, [id]),
            sql(`SELECT id_produto AS "idProduto", quantidade FROM entrada_produto WHERE id_entrada = $1`, [id]),
            validateStoreByName(loja),
            validateProductsAndQuantities(codigo, quantidade)
        ]);
        if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Entrada não encontrada" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const old = oldRows[0]; const { id: idLoja } = storeVal; const itens = itemVal.items;
        if (await checkDup("entradas", "id_loja", idLoja, dateVal.date, id))
            return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
        await Promise.all([
            salvarHistorico("entradas", id, old, username),
            applyStockDeltas([
                ...(oldItensRows || []).map(i => ({ idLoja: old.id_loja, idProduto: i.idProduto, delta: -i.quantidade })),
                ...itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: i.quantidade }))
            ])
        ]);
        const itensUpdate = (async () => {
            await sql(`DELETE FROM entrada_produto WHERE id_entrada = $1`, [id]);
            if (itens.length > 0) {
                const valueStrings = [];
                const params = [];
                let paramIndex = 1;
                for (const item of itens) {
                    valueStrings.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2})`);
                    params.push(id, item.idProduto, item.quantidade);
                    paramIndex += 3;
                }
                await sql(`INSERT INTO entrada_produto (id_entrada, id_produto, quantidade) VALUES ${valueStrings.join(", ")}`, params);
            }
        })();

        // Independente dos itens filhos: roda em paralelo em vez de esperar
        // o DELETE+INSERT acima terminar.
        const registroUpdate = sql(`UPDATE entrada SET id_loja=$1,data=$2::date,usuario=$3 WHERE id=$4`,
            [idLoja, dateVal.date, username || "sistema", id]);

        await Promise.all([itensUpdate, registroUpdate]);
        res.json({ success: true });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/entradas/deletar", async (req, res) => {
    try {
        const [rows, itemRows] = await Promise.all([
            sql(`SELECT * FROM entrada WHERE id = $1 LIMIT 1`, [req.body.id]),
            sql(`SELECT id_produto AS "idProduto", quantidade FROM entrada_produto WHERE id_entrada = $1`, [req.body.id])
        ]);
        if (rows.length > 0 && itemRows.length > 0)
            await applyStockDeltas(itemRows.map(i => ({ idLoja: rows[0].id_loja, idProduto: i.idProduto, delta: -i.quantidade })));
        await sql`DELETE FROM entrada WHERE id = ${req.body.id}`;
        res.json({ success: true });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

module.exports = router;
