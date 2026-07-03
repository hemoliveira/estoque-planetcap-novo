const express = require("express");
const router = express.Router();
const { sql } = require("../db");

const {
    resolveDateRange,
    resolveLojaIdByNomeOuId,
    getMapeamentosRelatorios,
    applyStockDeltas,
    salvarHistorico,
    getUserLojaAccess,
    parseQtdField
} = require("./helpers");

const {
    validateAndFormatDate,
    validateStoreByName
} = require("./validation");

const hoje = () => new Date().toISOString().split("T")[0];

router.get("/trocas", async (req, res) => {
    try {
        const { DATA_INICIAL, DATA_FINAL, LOJA } = req.query;
        const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
        const [{ lojaMap }, { lojaIds: userLojas }] = await Promise.all([
            getMapeamentosRelatorios(),
            getUserLojaAccess(req.user.username)
        ]);

        if (userLojas && userLojas.length === 0) return res.json({ total: 0, results: [] });

        const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
        const params = [dataIStr, dataFStr];
        let extra = "";
        if (lojaIdFiltro) {
            params.push(lojaIdFiltro); extra = `AND id_loja = $${params.length}`;
        } else if (userLojas) {
            params.push(userLojas); extra = `AND id_loja = ANY($${params.length})`;
        }

        const rows = await sql(
            `SELECT id, data::text AS data, id_loja,
              codigo_entrada, quantidade_entrada, codigo_saida, quantidade_saida
       FROM troca WHERE data >= $1::date AND data <= $2::date ${extra}
       ORDER BY data DESC LIMIT 200`,
            params
        );

        res.json({
            total: rows.length,
            results: rows.map(r => ({
                id: r.id,
                data: r.data,
                loja: lojaMap[r.id_loja] || "",
                idLoja: r.id_loja,
                codigoOrigem: r.codigo_entrada || "",
                qtdeOrigem: r.quantidade_entrada || 0,
                codigoDestino: r.codigo_saida || "",
                qtdeDestino: r.quantidade_saida || 0
            }))
        });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

router.get("/trocas/:id", async (req, res) => {
    try {
        const [rows, { lojaMap }] = await Promise.all([
            sql`SELECT *, data::text AS data_str FROM troca WHERE id = ${req.params.id} LIMIT 1`,
            getMapeamentosRelatorios()
        ]);
        if (rows.length === 0) return res.status(404).send("Não encontrado");
        const r = rows[0];
        res.json({
            id: r.id, idLoja: r.id_loja, data: r.data_str,
            lojaNome: lojaMap[r.id_loja] || "",
            idProdutoEntrada: r.id_produto_entrada, codigoEntrada: r.codigo_entrada,
            quantidadeEntrada: r.quantidade_entrada,
            idProdutoSaida: r.id_produto_saida, codigoSaida: r.codigo_saida,
            quantidadeSaida: r.quantidade_saida,
            codigoOrigem: r.codigo_entrada || "", codigoDestino: r.codigo_saida || "",
            usuario: r.usuario || ""
        });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

router.post("/trocas/nova", async (req, res) => {
    try {
        const { data, loja, codigoOrigem, qtdeOrigem, codigoDestino, qtdeDestino, username } = req.body;

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const codE = String(codigoOrigem).toUpperCase().trim();
        const codS = String(codigoDestino).toUpperCase().trim();

        const [storeVal, peRows, psRows] = await Promise.all([
            validateStoreByName(loja),
            sql`SELECT id, codigo FROM produto WHERE codigo = ${codE} LIMIT 1`,
            sql`SELECT id, codigo FROM produto WHERE codigo = ${codS} LIMIT 1`
        ]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (peRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + codigoOrigem } });
        if (psRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + codigoDestino } });

        const idLoja = storeVal.id;
        const qtdE = parseQtdField(qtdeOrigem);
        const qtdS = parseQtdField(qtdeDestino);
        if (qtdE === null || qtdS === null) return res.json({ success: false, errors: { reason: "Quantidade deve ser um número válido." } });
        if (qtdE < 0 || qtdS < 0) return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });

        const rows = await sql`
      INSERT INTO troca (
        id_loja, data,
        id_produto_entrada, codigo_entrada, quantidade_entrada,
        id_produto_saida,   codigo_saida,   quantidade_saida,
        data_atualizacao, usuario
      )
      VALUES (
        ${idLoja}, ${dateVal.date},
        ${peRows[0].id}, ${codE}, ${qtdE},
        ${psRows[0].id}, ${codS}, ${qtdS},
        ${hoje()}, ${username || "sistema"}
      )
      RETURNING id
    `;

        await applyStockDeltas([
            { idLoja, idProduto: peRows[0].id, delta: qtdE },
            { idLoja, idProduto: psRows[0].id, delta: -qtdS }
        ]);
        res.json({ success: true, id: rows[0].id });
    } catch (error) {
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/trocas/editar", async (req, res) => {
    try {
        const { id, data, loja, codigoOrigem, qtdeOrigem, codigoDestino, qtdeDestino, username } = req.body;

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const codE = String(codigoOrigem).toUpperCase().trim();
        const codS = String(codigoDestino).toUpperCase().trim();

        const [oldRows, storeVal, peRows, psRows] = await Promise.all([
            sql`SELECT * FROM troca WHERE id = ${id} LIMIT 1`,
            validateStoreByName(loja),
            sql`SELECT id FROM produto WHERE codigo = ${codE} LIMIT 1`,
            sql`SELECT id FROM produto WHERE codigo = ${codS} LIMIT 1`
        ]);
        if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Troca não encontrada" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (peRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + codigoOrigem } });
        if (psRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + codigoDestino } });

        const old = oldRows[0];
        const idLoja = storeVal.id;
        const qtdE = parseQtdField(qtdeOrigem);
        const qtdS = parseQtdField(qtdeDestino);
        if (qtdE === null || qtdS === null) return res.json({ success: false, errors: { reason: "Quantidade deve ser um número válido." } });
        if (qtdE < 0 || qtdS < 0) return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });

        await Promise.all([
            salvarHistorico("trocas", id, old, username),
            applyStockDeltas([
                { idLoja: old.id_loja, idProduto: old.id_produto_entrada, delta: -old.quantidade_entrada },
                { idLoja: old.id_loja, idProduto: old.id_produto_saida, delta: old.quantidade_saida },
                { idLoja, idProduto: peRows[0].id, delta: qtdE },
                { idLoja, idProduto: psRows[0].id, delta: -qtdS }
            ])
        ]);

        await sql`
      UPDATE troca SET
        id_loja = ${idLoja}, data = ${dateVal.date},
        id_produto_entrada = ${peRows[0].id}, codigo_entrada = ${codE}, quantidade_entrada = ${qtdE},
        id_produto_saida   = ${psRows[0].id}, codigo_saida   = ${codS}, quantidade_saida   = ${qtdS},
        data_atualizacao = ${hoje()}, usuario = ${username || "sistema"}
      WHERE id = ${id}
    `;
        res.json({ success: true });
    } catch (error) {
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/trocas/deletar", async (req, res) => {
    try {
        const rows = await sql`SELECT * FROM troca WHERE id = ${req.body.id} LIMIT 1`;
        if (rows.length > 0) {
            const d = rows[0];
            await applyStockDeltas([
                { idLoja: d.id_loja, idProduto: d.id_produto_saida, delta: d.quantidade_saida },
                { idLoja: d.id_loja, idProduto: d.id_produto_entrada, delta: -d.quantidade_entrada }
            ]);
        }
        await sql`DELETE FROM troca WHERE id = ${req.body.id}`;
        res.json({ success: true });
    } catch (error) {
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
