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

        await applyStockDeltas(itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: i.quantidade })));
        res.json({ success: true, id });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/contagens/editar", async (req, res) => {
    try {
        const { id, data, loja, codigo, quantidade, username } = req.body;
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [oldRows, oldItensRows, storeVal, itemVal] = await Promise.all([
            sql("SELECT * FROM contagem WHERE id = $1 LIMIT 1", [id]),
            sql(`SELECT id_produto AS "idProduto", quantidade FROM contagem_produto WHERE id_contagem = $1`, [id]),
            validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade, { allowNegative: true })
        ]);
        if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Contagem não encontrada" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const old = oldRows[0]; const { id: idLoja } = storeVal; const itens = itemVal.items;
        if (await checkDup("contagens", "id_loja", idLoja, dateVal.date, id))
            return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });

        // Ajusta o estoque só pela diferença entre a contagem antiga e a nova,
        // em vez de sobrescrever com o valor absoluto — isso preserva qualquer
        // entrada/venda/etc que tenha alterado o estoque entre o registro
        // original desta contagem e esta edição.
        const oldQtdPorChave = new Map((oldItensRows || []).map(i => [`${old.id_loja}::${i.idProduto}`, i.quantidade || 0]));
        const novaQtdPorChave = new Map(itens.map(i => [`${idLoja}::${i.idProduto}`, i.quantidade || 0]));
        const chaves = new Set([...oldQtdPorChave.keys(), ...novaQtdPorChave.keys()]);
        const deltas = [...chaves].map(chave => {
            const [chaveLoja, chaveProduto] = chave.split("::");
            return {
                idLoja: chaveLoja,
                idProduto: chaveProduto,
                delta: (novaQtdPorChave.get(chave) || 0) - (oldQtdPorChave.get(chave) || 0)
            };
        });

        await Promise.all([
            salvarHistorico("contagens", id, old, username),
            applyStockDeltas(deltas)
        ]);

        const itensUpdate = (async () => {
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
        })();

        // Independente dos itens filhos: roda em paralelo em vez de esperar
        // o DELETE+INSERT acima terminar.
        const registroUpdate = sql(`UPDATE contagem SET id_loja=$1,data=$2::date,usuario=$3 WHERE id=$4`,
            [idLoja, dateVal.date, username || "sistema", id]);

        await Promise.all([itensUpdate, registroUpdate]);
        res.json({ success: true });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/contagens/deletar", async (req, res) => {
    try {
        const [rows, itemRows] = await Promise.all([
            sql`SELECT * FROM contagem WHERE id = ${req.body.id} LIMIT 1`,
            sql`SELECT id_produto AS "idProduto", quantidade FROM contagem_produto WHERE id_contagem = ${req.body.id}`
        ]);
        if (rows.length > 0 && itemRows.length > 0) {
            await applyStockDeltas(itemRows.map(i => ({ idLoja: rows[0].id_loja, idProduto: i.idProduto, delta: -i.quantidade })));
        }
        await sql`DELETE FROM contagem WHERE id = ${req.body.id}`;
        res.json({ success: true });
    } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

module.exports = router;
