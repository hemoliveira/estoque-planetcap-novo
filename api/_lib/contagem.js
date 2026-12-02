const express = require("express");
const router = express.Router();
const { sql } = require("./db");

const {
    getMapeamentosRelatorios,
    buildStockDeltaQuery,
    buildChildrenInsertQuery,
    buildChildRowsInsertByParentIdQuery,
    parseIdOrRespond,
    handleCollectionList,
    getOne,
    checkDup
} = require("./helpers");

const {
    validateAndFormatDate,
    validateStoreByName,
    validateProductsAndQuantities
} = require("./validation");

const { logRouteError } = require("./logger");

router.get("/contagens", (req, res) => handleCollectionList("contagens", req, res));

router.get("/contagens/:id", async (req, res) => {
    try {
        const { lojaMap } = await getMapeamentosRelatorios();
        const r = await getOne("contagens", req.params.id, lojaMap);
        if (!r) return res.status(404).json({ success: false, errors: { reason: "Contagem não encontrada!" } });
        res.json(r);
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/contagens/nova", async (req, res) => {
    try {
        const { data, loja, codigo, quantidade } = req.body;
        const username = req.user?.username || "sistema";
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [storeVal, itemVal] = await Promise.all([validateStoreByName(loja, req.user), validateProductsAndQuantities(codigo, quantidade, { allowNegative: true, exigirAtivo: true })]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const { id: idLoja } = storeVal; const itens = itemVal.items;

        // Registro pai + itens filhos + ajuste de estoque em 1 transação
        // atômica: tudo aplica ou nada aplica. A duplicata (mesma loja+data)
        // é detectada pela própria UNIQUE constraint da tabela, sem precisar
        // de uma query de checagem separada antes.
        const statements = [
            sql(`INSERT INTO contagem (id_loja, data, usuario) VALUES ($1::bigint, $2::date, $3) RETURNING id`,
                [idLoja, dateVal.date, username])
        ];
        const childrenQuery = buildChildrenInsertQuery("contagem", "contagem_produto", "id_contagem", idLoja, dateVal.date, itens);
        if (childrenQuery) statements.push(childrenQuery);
        const stockQuery = buildStockDeltaQuery(itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: i.quantidade })));
        if (stockQuery) statements.push(stockQuery);

        let results;
        try {
            results = await sql.transaction(statements);
        } catch (e) {
            if (e.code === "23505" && e.constraint === "contagem_id_loja_data_key") {
                return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
            }
            throw e;
        }

        res.json({ success: true, id: results[0][0].id });
    } catch (e) { await logRouteError(req, e); res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/contagens/editar", async (req, res) => {
    try {
        const { id, data, loja, codigo, quantidade } = req.body;
        const numericId = parseIdOrRespond(res, id);
        if (!numericId) return;
        const username = req.user?.username || "sistema";
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [oldRows, oldItensRows, storeVal, itemVal] = await Promise.all([
            sql("SELECT * FROM contagem WHERE id = $1 LIMIT 1", [numericId]),
            sql(`SELECT id_produto AS "idProduto", quantidade FROM contagem_produto WHERE id_contagem = $1`, [numericId]),
            validateStoreByName(loja, req.user), validateProductsAndQuantities(codigo, quantidade, { allowNegative: true })
        ]);
        if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Contagem não encontrada!" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const old = oldRows[0]; const { id: idLoja } = storeVal; const itens = itemVal.items;
        if (await checkDup("contagens", "id_loja", idLoja, dateVal.date, numericId))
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

        // DELETE + INSERT dos itens filhos, UPDATE do registro pai e ajuste
        // de estoque em 1 única transação atômica (tudo aplica ou nada aplica).
        const statements = [sql(`DELETE FROM contagem_produto WHERE id_contagem = $1`, [numericId])];
        const insertItensQuery = buildChildRowsInsertByParentIdQuery("contagem_produto", "id_contagem", numericId, itens);
        if (insertItensQuery) statements.push(insertItensQuery);
        statements.push(sql(`UPDATE contagem SET id_loja=$1,data=$2::date,usuario=$3 WHERE id=$4`,
            [idLoja, dateVal.date, username, numericId]));
        const stockQuery = buildStockDeltaQuery(deltas);
        if (stockQuery) statements.push(stockQuery);
        try {
            await sql.transaction(statements);
        } catch (e) {
            if (e.code === "23505" && e.constraint === "contagem_id_loja_data_key") {
                return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
            }
            throw e;
        }
        res.json({ success: true });
    } catch (e) { await logRouteError(req, e); res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/contagens/deletar", async (req, res) => {
    try {
        const numericId = parseIdOrRespond(res, req.body && req.body.id);
        if (!numericId) return;
        const [rows, itemRows] = await Promise.all([
            sql`SELECT * FROM contagem WHERE id = ${numericId} LIMIT 1`,
            sql`SELECT id_produto AS "idProduto", quantidade FROM contagem_produto WHERE id_contagem = ${numericId}`
        ]);
        if (rows.length === 0) return res.json({ success: true });

        // DELETE (que já faz CASCADE nos itens filhos via FK) + reversão do
        // estoque em 1 transação atômica.
        const statements = [sql`DELETE FROM contagem WHERE id = ${numericId}`];
        const stockQuery = buildStockDeltaQuery(itemRows.map(i => ({ idLoja: rows[0].id_loja, idProduto: i.idProduto, delta: -i.quantidade })));
        if (stockQuery) statements.push(stockQuery);
        await sql.transaction(statements);

        res.json({ success: true });
    } catch (e) { await logRouteError(req, e); res.json({ success: false, errors: { reason: e.toString() } }); }
});

module.exports = router;
