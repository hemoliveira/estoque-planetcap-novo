const express = require("express");
const router = express.Router();
const { sql } = require("./db");

const {
    resolveDateRange,
    resolveLojaIdByNomeOuId,
    getMapeamentosRelatorios,
    buildStockDeltaQuery,
    getLojaAccessFromUser,
    podeAcessarLoja,
    parseQtdField,
    parseIdOrRespond
} = require("./helpers");

const {
    validateAndFormatDate,
    validateStoreByName
} = require("./validation");

const { logRouteError } = require("./logger");

async function buscarProdutosTroca(codEntrada, codSaida) {
    const rows = await sql(
        `SELECT id, codigo, ativo FROM produto WHERE codigo = ANY($1)`,
        [[codEntrada, codSaida]]
    );
    const map = new Map(rows.map(row => [row.codigo, row]));
    return { produtoEntrada: map.get(codEntrada), produtoSaida: map.get(codSaida) };
}

router.get("/trocas", async (req, res) => {
    try {
        const { DATA_INICIAL, DATA_FINAL, LOJA } = req.query;
        const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
        const { lojaMap } = await getMapeamentosRelatorios();
        const { lojaIds: userLojas } = getLojaAccessFromUser(req.user);

        if (userLojas && userLojas.length === 0) return res.json({ total: 0, results: [] });

        const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
        if (lojaIdFiltro && !podeAcessarLoja(req.user, lojaIdFiltro)) return res.json({ total: 0, results: [] });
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
       ORDER BY data DESC`,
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
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.get("/trocas/:id", async (req, res) => {
    try {
        const numericId = Number.parseInt(req.params.id, 10);
        if (Number.isNaN(numericId)) return res.status(404).json({ success: false, errors: { reason: "Troca não encontrada!" } });

        const [rows, { lojaMap }] = await Promise.all([
            sql`SELECT *, data::text AS data_str FROM troca WHERE id = ${numericId} LIMIT 1`,
            getMapeamentosRelatorios()
        ]);
        if (rows.length === 0 || !podeAcessarLoja(req.user, rows[0].id_loja)) return res.status(404).json({ success: false, errors: { reason: "Troca não encontrada!" } });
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
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/trocas/nova", async (req, res) => {
    try {
        const { data, loja, codigoOrigem, qtdeOrigem, codigoDestino, qtdeDestino } = req.body;
        const username = req.user?.username || "sistema";

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const codE = String(codigoOrigem || "").toUpperCase().trim();
        const codS = String(codigoDestino || "").toUpperCase().trim();
        if (!codE || !codS) return res.json({ success: false, errors: { reason: "Códigos dos produtos (Entrou e Saiu) são obrigatórios." } });

        const [storeVal, produtos] = await Promise.all([
            validateStoreByName(loja, req.user),
            buscarProdutosTroca(codE, codS)
        ]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        const pe = produtos.produtoEntrada;
        const ps = produtos.produtoSaida;
        if (!pe) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + codigoOrigem } });
        if (!ps) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + codigoDestino } });
        if (!pe.ativo) return res.json({ success: false, errors: { reason: "Produto Entrou inativo: " + codigoOrigem } });
        if (!ps.ativo) return res.json({ success: false, errors: { reason: "Produto Saiu inativo: " + codigoDestino } });

        const idLoja = storeVal.id;
        const qtdE = parseQtdField(qtdeOrigem);
        const qtdS = parseQtdField(qtdeDestino);
        if (qtdE === null || qtdS === null) return res.json({ success: false, errors: { reason: "Quantidade deve ser um número válido." } });
        if (qtdE < 0 || qtdS < 0) return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });

        // Registro + ajuste de estoque em 1 transação atômica.
        const statements = [sql`
      INSERT INTO troca (
        id_loja, data,
        id_produto_entrada, codigo_entrada, quantidade_entrada,
        id_produto_saida,   codigo_saida,   quantidade_saida,
        usuario
      )
      VALUES (
        ${idLoja}, ${dateVal.date},
        ${pe.id}, ${codE}, ${qtdE},
        ${ps.id}, ${codS}, ${qtdS},
        ${username}
      )
      RETURNING id
    `];
        const stockQuery = buildStockDeltaQuery([
            { idLoja, idProduto: pe.id, delta: qtdE },
            { idLoja, idProduto: ps.id, delta: -qtdS }
        ]);
        if (stockQuery) statements.push(stockQuery);

        const results = await sql.transaction(statements);
        res.json({ success: true, id: results[0][0].id });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/trocas/editar", async (req, res) => {
    try {
        const { id, data, loja, codigoOrigem, qtdeOrigem, codigoDestino, qtdeDestino } = req.body;
        const username = req.user?.username || "sistema";

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const codE = String(codigoOrigem || "").toUpperCase().trim();
        const codS = String(codigoDestino || "").toUpperCase().trim();
        if (!codE || !codS) return res.json({ success: false, errors: { reason: "Códigos dos produtos (Entrou e Saiu) são obrigatórios." } });

        const numericId = parseIdOrRespond(res, id);
        if (!numericId) return;

        const [oldRows, storeVal, produtos] = await Promise.all([
            sql`SELECT * FROM troca WHERE id = ${numericId} LIMIT 1`,
            validateStoreByName(loja, req.user),
            buscarProdutosTroca(codE, codS)
        ]);
        if (oldRows.length === 0 || !podeAcessarLoja(req.user, oldRows[0].id_loja)) return res.json({ success: false, errors: { reason: "Troca não encontrada!" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        const pe = produtos.produtoEntrada;
        const ps = produtos.produtoSaida;
        if (!pe) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + codigoOrigem } });
        if (!ps) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + codigoDestino } });

        const old = oldRows[0];
        const idLoja = storeVal.id;
        const qtdE = parseQtdField(qtdeOrigem);
        const qtdS = parseQtdField(qtdeDestino);
        if (qtdE === null || qtdS === null) return res.json({ success: false, errors: { reason: "Quantidade deve ser um número válido." } });
        if (qtdE < 0 || qtdS < 0) return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });

        // UPDATE + ajuste de estoque (reverte o delta antigo e aplica o novo)
        // em 1 transação atômica.
        const statements = [sql`
      UPDATE troca SET
        id_loja = ${idLoja}, data = ${dateVal.date},
        id_produto_entrada = ${pe.id}, codigo_entrada = ${codE}, quantidade_entrada = ${qtdE},
        id_produto_saida   = ${ps.id}, codigo_saida   = ${codS}, quantidade_saida   = ${qtdS},
        usuario = ${username}
      WHERE id = ${numericId}
    `];
        const stockQuery = buildStockDeltaQuery([
            { idLoja: old.id_loja, idProduto: old.id_produto_entrada, delta: -old.quantidade_entrada },
            { idLoja: old.id_loja, idProduto: old.id_produto_saida, delta: old.quantidade_saida },
            { idLoja, idProduto: pe.id, delta: qtdE },
            { idLoja, idProduto: ps.id, delta: -qtdS }
        ]);
        if (stockQuery) statements.push(stockQuery);
        await sql.transaction(statements);

        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/trocas/deletar", async (req, res) => {
    try {
        const numericId = parseIdOrRespond(res, req.body && req.body.id);
        if (!numericId) return;
        const rows = await sql`SELECT * FROM troca WHERE id = ${numericId} LIMIT 1`;
        if (rows.length === 0) return res.json({ success: true });
        if (!podeAcessarLoja(req.user, rows[0].id_loja)) return res.json({ success: false, errors: { reason: "Troca não encontrada!" } });
        const d = rows[0];

        // DELETE + reversão do estoque em 1 transação atômica.
        const statements = [sql`DELETE FROM troca WHERE id = ${numericId}`];
        const stockQuery = buildStockDeltaQuery([
            { idLoja: d.id_loja, idProduto: d.id_produto_saida, delta: d.quantidade_saida },
            { idLoja: d.id_loja, idProduto: d.id_produto_entrada, delta: -d.quantidade_entrada }
        ]);
        if (stockQuery) statements.push(stockQuery);
        await sql.transaction(statements);

        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
