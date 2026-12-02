const express = require("express");
const router = express.Router();
const { sql } = require("./db");

const {
    resolveDateRange,
    resolveLojaIdByNomeOuId,
    getMapeamentosRelatorios,
    floatVal,
    buildStockDeltaQuery,
    buildChildrenInsertQuery,
    buildChildRowsInsertByParentIdQuery,
    getLojaAccessFromUser,
    podeAcessarLoja,
    mapMovimentoValores,
    parseQtdField,
    parseIdOrRespond,
    checkDup
} = require("./helpers");

const {
    validateAndFormatDate,
    validateStoreByName,
    validateProductsAndQuantities
} = require("./validation");

const { logRouteError } = require("./logger");

const MONEY_FIELDS = [
    ["movimentoTotal", "Movimento TOTAL"],
    ["planos", "Planos"],
    ["criacoes", "Criações"],
    ["planosEntrada", "Planos Entrada"],
    ["costuras", "Costuras"],
    ["costurasEntrada", "Costuras Entrada"],
    ["modaPraia", "Moda Praia"],
    ["visaCredito", "VISA Crédito"],
    ["visaDebito", "VISA Débito"],
    ["masterCredito", "MASTER Crédito"],
    ["masterDebito", "MASTER Débito"],
    ["depositoDinheiro", "Dinheiro p/Depósito"],
    ["depositoCheque", "Cheque p/Depósito"],
    ["pixTed", "PIX/TED"],
    ["boleto", "Boleto"]
];

// Converte os campos financeiros com floatVal e rejeita valores não numéricos
// em vez de deixar passar NaN, que o Postgres aceita como valor válido de
// NUMERIC e grava silenciosamente (e nunca mais sai de lá).
function parseMoneyFields(body) {
    const values = {};
    for (const [key, label] of MONEY_FIELDS) {
        const parsed = floatVal(body[key]);
        if (Number.isNaN(parsed)) {
            return { success: false, reason: `Valor inválido no campo "${label}".` };
        }
        values[key] = parsed;
    }
    return { success: true, values };
}

router.get("/movimentacoes", async (req, res) => {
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
              movimento_total, planos, criacoes, planos_entrada, costuras, costuras_entrada, moda_praia,
              visa_credito, visa_debito, master_credito, master_debito,
              deposito_dinheiro, deposito_cheque,
              pix_ted, boleto,
              qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes
       FROM movimento
       WHERE data >= $1::date AND data <= $2::date ${extra}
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
                ...mapMovimentoValores(r),
                despesas: r.despesas || "",
                observacoes: r.observacoes || ""
            }))
        });
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.get("/movimentacoes/:id", async (req, res) => {
    try {
        const numericId = Number.parseInt(req.params.id, 10);
        if (Number.isNaN(numericId)) return res.status(404).json({ success: false, errors: { reason: "Movimento não encontrado!" } });

        const [rows, { lojaMap }] = await Promise.all([
            sql`SELECT *, data::text AS data_str FROM movimento WHERE id = ${numericId} LIMIT 1`,
            getMapeamentosRelatorios()
        ]);
        if (rows.length === 0 || !podeAcessarLoja(req.user, rows[0].id_loja)) return res.status(404).json({ success: false, errors: { reason: "Movimento não encontrado!" } });
        const r = rows[0];

        const itensRows = await sql`
            SELECT mp.id_produto AS "idProduto", p.codigo, mp.quantidade, p.descricao
            FROM movimento_produto mp
            JOIN produto p ON mp.id_produto = p.id
            WHERE mp.id_movimento = ${numericId}
        `;

        res.json({
            id: r.id, idLoja: r.id_loja, data: r.data_str,
            lojaNome: lojaMap[r.id_loja] || "",
            ...mapMovimentoValores(r),
            despesas: r.despesas || "", observacoes: r.observacoes || "",
            itens: itensRows, usuario: r.usuario || ""
        });
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/movimentacoes/nova", async (req, res) => {
    try {
        const { data, loja, qtdeBonesBordados, qtdeBonesLisos,
            despesas, observacoes, codigo, quantidade } = req.body;
        const username = req.user?.username || "sistema";

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const [storeVal, itemVal] = await Promise.all([
            validateStoreByName(loja, req.user),
            validateProductsAndQuantities(codigo, quantidade, { exigirAtivo: true })
        ]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });

        const moneyVal = parseMoneyFields(req.body);
        if (!moneyVal.success) return res.json({ success: false, errors: { reason: moneyVal.reason } });
        const m = moneyVal.values;

        const idLoja = storeVal.id;
        const itens = itemVal.items;
        const formattedDate = dateVal.date;

        const qtdBordados = parseQtdField(qtdeBonesBordados);
        const qtdLisos = parseQtdField(qtdeBonesLisos);
        if (qtdBordados === null || qtdLisos === null) {
            return res.json({ success: false, errors: { reason: "Quantidade de bonés deve ser um número válido." } });
        }
        if (qtdBordados < 0 || qtdLisos < 0) {
            return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
        }

        // Registro pai + itens filhos + ajuste de estoque em 1 transação
        // atômica: tudo aplica ou nada aplica. A duplicata (mesma loja+data)
        // é detectada pela própria UNIQUE constraint da tabela, sem precisar
        // de uma query de checagem separada antes.
        const statements = [sql`
      INSERT INTO movimento (
        id_loja, data, usuario,
        movimento_total, planos, criacoes, planos_entrada, costuras, costuras_entrada, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        deposito_dinheiro, deposito_cheque,
        pix_ted, boleto,
        qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes
      )
      VALUES (
        ${idLoja}, ${formattedDate}, ${username || "sistema"},
        ${m.movimentoTotal}, ${m.planos}, ${m.criacoes},
        ${m.planosEntrada}, ${m.costuras}, ${m.costurasEntrada}, ${m.modaPraia},
        ${m.visaCredito}, ${m.visaDebito},
        ${m.masterCredito}, ${m.masterDebito},
        ${m.depositoDinheiro}, ${m.depositoCheque},
        ${m.pixTed}, ${m.boleto},
        ${qtdBordados}, ${qtdLisos},
        ${despesas || ""}, ${observacoes || ""}
      )
      RETURNING id
    `];
        const childrenQuery = buildChildrenInsertQuery("movimento", "movimento_produto", "id_movimento", idLoja, formattedDate, itens);
        if (childrenQuery) statements.push(childrenQuery);
        const stockQuery = buildStockDeltaQuery(itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade })));
        if (stockQuery) statements.push(stockQuery);

        let results;
        try {
            results = await sql.transaction(statements);
        } catch (e) {
            if (e.code === "23505" && e.constraint === "movimento_id_loja_data_key") {
                return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
            }
            throw e;
        }

        res.json({ success: true, id: results[0][0].id });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/movimentacoes/editar", async (req, res) => {
    try {
        const { id, data, loja, qtdeBonesBordados, qtdeBonesLisos,
            despesas, observacoes, codigo, quantidade } = req.body;
        const username = req.user?.username || "sistema";

        const numericId = parseIdOrRespond(res, id);
        if (!numericId) return;

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const [oldRows, oldItensRows, storeVal, itemVal] = await Promise.all([
            sql`SELECT *, data::text AS data_str FROM movimento WHERE id = ${numericId} LIMIT 1`,
            sql`SELECT id_produto AS "idProduto", quantidade FROM movimento_produto WHERE id_movimento = ${numericId}`,
            validateStoreByName(loja, req.user),
            validateProductsAndQuantities(codigo, quantidade)
        ]);
        if (oldRows.length === 0 || !podeAcessarLoja(req.user, oldRows[0].id_loja)) return res.json({ success: false, errors: { reason: "Movimento não encontrado!" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });

        const moneyVal = parseMoneyFields(req.body);
        if (!moneyVal.success) return res.json({ success: false, errors: { reason: moneyVal.reason } });
        const m = moneyVal.values;

        const old = oldRows[0];
        const idLoja = storeVal.id;
        const itens = itemVal.items;
        const formattedDate = dateVal.date;

        const qtdBordados = parseQtdField(qtdeBonesBordados);
        const qtdLisos = parseQtdField(qtdeBonesLisos);
        if (qtdBordados === null || qtdLisos === null) {
            return res.json({ success: false, errors: { reason: "Quantidade de bonés deve ser um número válido." } });
        }
        if (qtdBordados < 0 || qtdLisos < 0) {
            return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
        }

        if (await checkDup("movimentacoes", "id_loja", idLoja, formattedDate, numericId)) {
            return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
        }

        // DELETE + INSERT dos itens filhos, UPDATE do registro pai e ajuste
        // de estoque em 1 única transação atômica (tudo aplica ou nada aplica).
        const statements = [sql`DELETE FROM movimento_produto WHERE id_movimento = ${numericId}`];
        const insertItensQuery = buildChildRowsInsertByParentIdQuery("movimento_produto", "id_movimento", numericId, itens);
        if (insertItensQuery) statements.push(insertItensQuery);
        statements.push(sql`
      UPDATE movimento SET
        id_loja = ${idLoja}, data = ${formattedDate}, usuario = ${username || "sistema"},
        movimento_total = ${m.movimentoTotal}, planos = ${m.planos},
        criacoes = ${m.criacoes}, planos_entrada = ${m.planosEntrada},
        costuras = ${m.costuras}, costuras_entrada = ${m.costurasEntrada}, moda_praia = ${m.modaPraia},
        visa_credito = ${m.visaCredito}, visa_debito = ${m.visaDebito},
        master_credito = ${m.masterCredito}, master_debito = ${m.masterDebito},
        deposito_dinheiro = ${m.depositoDinheiro}, deposito_cheque = ${m.depositoCheque},
        pix_ted = ${m.pixTed}, boleto = ${m.boleto},
        qtde_bones_bordados = ${qtdBordados}, qtde_bones_lisos = ${qtdLisos},
        despesas = ${despesas || ""}, observacoes = ${observacoes || ""}
      WHERE id = ${numericId}
    `);
        const stockQuery = buildStockDeltaQuery([
            ...(oldItensRows || []).map(item => ({ idLoja: old.id_loja, idProduto: item.idProduto, delta: item.quantidade })),
            ...itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade }))
        ]);
        if (stockQuery) statements.push(stockQuery);
        try {
            await sql.transaction(statements);
        } catch (e) {
            if (e.code === "23505" && e.constraint === "movimento_id_loja_data_key") {
                return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
            }
            throw e;
        }
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/movimentacoes/deletar", async (req, res) => {
    try {
        const numericId = parseIdOrRespond(res, req.body && req.body.id);
        if (!numericId) return;
        const [rows, itemRows] = await Promise.all([
            sql`SELECT *, data::text AS data_str FROM movimento WHERE id = ${numericId} LIMIT 1`,
            sql`SELECT id_produto AS "idProduto", quantidade FROM movimento_produto WHERE id_movimento = ${numericId}`
        ]);
        if (rows.length === 0) return res.json({ success: true });
        if (!podeAcessarLoja(req.user, rows[0].id_loja)) return res.json({ success: false, errors: { reason: "Movimento não encontrado!" } });

        // DELETE (que já faz CASCADE nos itens filhos via FK) + reversão do
        // estoque em 1 transação atômica.
        const statements = [sql`DELETE FROM movimento WHERE id = ${numericId}`];
        const stockQuery = buildStockDeltaQuery(itemRows.map(item => ({ idLoja: rows[0].id_loja, idProduto: item.idProduto, delta: item.quantidade })));
        if (stockQuery) statements.push(stockQuery);
        await sql.transaction(statements);

        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
