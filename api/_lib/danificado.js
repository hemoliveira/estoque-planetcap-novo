const express = require("express");
const router = express.Router();
const { sql } = require("./db");

const {
    getMapeamentosRelatorios,
    buildStockDeltaQuery,
    buildChildrenInsertQuery,
    editarLancamento,
    excluirLancamento,
    parseIdOrRespond,
    podeAcessarLoja,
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

router.get("/danificados", (req, res) => handleCollectionList("danificados", req, res));

router.get("/danificados/:id", async (req, res) => {
    try {
        const { lojaMap } = await getMapeamentosRelatorios();
        const r = await getOne("danificados", req.params.id, lojaMap);
        if (!r || !podeAcessarLoja(req.user, r.idLoja)) return res.status(404).json({ success: false, errors: { reason: "Danificado não encontrado!" } });
        res.json(r);
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/danificados/nova", async (req, res) => {
    try {
        const { data, loja, codigo, quantidade } = req.body;
        const username = req.user?.username || "sistema";
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [storeVal, itemVal] = await Promise.all([validateStoreByName(loja, req.user), validateProductsAndQuantities(codigo, quantidade, { exigirAtivo: true })]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const { id: idLoja } = storeVal; const itens = itemVal.items;

        // Registro pai + itens filhos + ajuste de estoque em 1 transação
        // atômica: tudo aplica ou nada aplica. A duplicata (mesma loja+data)
        // é detectada pela própria UNIQUE constraint da tabela, sem precisar
        // de uma query de checagem separada antes.
        const statements = [
            sql(`INSERT INTO danificado (id_loja, data, usuario) VALUES ($1::bigint, $2::date, $3) RETURNING id`,
                [idLoja, dateVal.date, username])
        ];
        const childrenQuery = buildChildrenInsertQuery("danificado", "danificado_produto", "id_danificado", idLoja, dateVal.date, itens);
        if (childrenQuery) statements.push(childrenQuery);
        const stockQuery = buildStockDeltaQuery(itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: -i.quantidade })));
        if (stockQuery) statements.push(stockQuery);

        let results;
        try {
            results = await sql.transaction(statements);
        } catch (e) {
            if (e.code === "23505" && e.constraint === "danificado_id_loja_data_key") {
                return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
            }
            throw e;
        }

        res.json({ success: true, id: results[0][0].id });
    } catch (e) { await logRouteError(req, e); res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/danificados/editar", async (req, res) => {
    try {
        const { id, data, loja, codigo, quantidade } = req.body;
        const numericId = parseIdOrRespond(res, id);
        if (!numericId) return;
        const username = req.user?.username || "sistema";
        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
        const [oldRows, storeVal, itemVal] = await Promise.all([
            sql(`SELECT id_loja FROM danificado WHERE id = $1 LIMIT 1`, [numericId]),
            validateStoreByName(loja, req.user), validateProductsAndQuantities(codigo, quantidade)
        ]);
        if (oldRows.length === 0 || !podeAcessarLoja(req.user, oldRows[0].id_loja)) return res.json({ success: false, errors: { reason: "Danificado não encontrado!" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
        const { id: idLoja } = storeVal; const itens = itemVal.items;
        if (await checkDup("danificados", "id_loja", idLoja, dateVal.date, numericId))
            return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });

        // O estoque muda só pela diferença entre os itens gravados e os novos,
        // preservando o que outros lançamentos alteraram nesse meio-tempo.
        const updateQuery = sql(`UPDATE danificado SET id_loja=$1,data=$2::date,usuario=$3 WHERE id=$4`,
            [idLoja, dateVal.date, username, numericId]);
        try {
            const editado = await editarLancamento("danificado", numericId, updateQuery, itens);
            if (!editado) return res.json({ success: false, errors: { reason: "Danificado não encontrado!" } });
        } catch (e) {
            if (e.code === "23505" && e.constraint === "danificado_id_loja_data_key") {
                return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
            }
            throw e;
        }
        res.json({ success: true });
    } catch (e) { await logRouteError(req, e); res.json({ success: false, errors: { reason: e.toString() } }); }
});

router.post("/danificados/deletar", async (req, res) => {
    try {
        const numericId = parseIdOrRespond(res, req.body && req.body.id);
        if (!numericId) return;
        const rows = await sql`SELECT id_loja FROM danificado WHERE id = ${numericId} LIMIT 1`;
        if (rows.length === 0) return res.json({ success: true });
        if (!podeAcessarLoja(req.user, rows[0].id_loja)) return res.json({ success: false, errors: { reason: "Danificado não encontrado!" } });

        await excluirLancamento("danificado", numericId);
        res.json({ success: true });
    } catch (e) { await logRouteError(req, e); res.json({ success: false, errors: { reason: e.toString() } }); }
});

module.exports = router;
