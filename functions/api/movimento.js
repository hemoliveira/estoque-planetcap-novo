const express = require("express");
const router = express.Router();
const { sql } = require("../db");

const {
    resolveDateRange,
    resolveLojaIdByNomeOuId,
    getMapeamentosRelatorios,
    floatVal,
    applyStockDeltas,
    salvarHistorico,
    getUserLojaAccess
} = require("./helpers");

const {
    validateAndFormatDate,
    validateStoreByName,
    validateProductsAndQuantities
} = require("./validation");

const hoje = () => new Date().toISOString().split("T")[0];

router.get("/movimentacoes", async (req, res) => {
    try {
        const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
        const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
        const [{ lojaMap }, { lojaIds: userLojas }] = await Promise.all([
            getMapeamentosRelatorios(),
            getUserLojaAccess(username)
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
              movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
              visa_credito, visa_debito, master_credito, master_debito,
              amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
              qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes
       FROM movimento
       WHERE data >= $1::date AND data <= $2::date ${extra}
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
                movimentoTotal: parseFloat(r.movimento_total) || 0,
                planos: parseFloat(r.planos) || 0,
                criacoes: parseFloat(r.criacoes) || 0,
                acessorios: parseFloat(r.acessorios) || 0,
                costuras: parseFloat(r.costuras) || 0,
                modaPraia: parseFloat(r.moda_praia) || 0,
                visaCredito: parseFloat(r.visa_credito) || 0,
                visaDebito: parseFloat(r.visa_debito) || 0,
                masterCredito: parseFloat(r.master_credito) || 0,
                masterDebito: parseFloat(r.master_debito) || 0,
                amexCredito: parseFloat(r.amex_credito) || 0,
                hipercardCredito: parseFloat(r.hipercard_credito) || 0,
                depositoDinheiro: parseFloat(r.deposito_dinheiro) || 0,
                depositoCheque: parseFloat(r.deposito_cheque) || 0,
                qtdeBonesBordados: parseInt(r.qtde_bones_bordados) || 0,
                qtdeBonesLisos: parseInt(r.qtde_bones_lisos) || 0,
                despesas: r.despesas || "",
                observacoes: r.observacoes || ""
            }))
        });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

router.get("/movimentacoes/:id", async (req, res) => {
    try {
        const [rows, { lojaMap }] = await Promise.all([
            sql`SELECT *, data::text AS data_str FROM movimento WHERE id = ${req.params.id} LIMIT 1`,
            getMapeamentosRelatorios()
        ]);
        if (rows.length === 0) return res.status(404).send("Não encontrado");
        const r = rows[0];
        res.json({
            id: r.id, idLoja: r.id_loja, data: r.data_str,
            lojaNome: lojaMap[r.id_loja] || "",
            movimentoTotal: parseFloat(r.movimento_total) || 0,
            planos: parseFloat(r.planos) || 0, criacoes: parseFloat(r.criacoes) || 0,
            acessorios: parseFloat(r.acessorios) || 0, costuras: parseFloat(r.costuras) || 0,
            modaPraia: parseFloat(r.moda_praia) || 0,
            visaCredito: parseFloat(r.visa_credito) || 0, visaDebito: parseFloat(r.visa_debito) || 0,
            masterCredito: parseFloat(r.master_credito) || 0, masterDebito: parseFloat(r.master_debito) || 0,
            amexCredito: parseFloat(r.amex_credito) || 0, hipercardCredito: parseFloat(r.hipercard_credito) || 0,
            depositoDinheiro: parseFloat(r.deposito_dinheiro) || 0, depositoCheque: parseFloat(r.deposito_cheque) || 0,
            qtdeBonesBordados: parseInt(r.qtde_bones_bordados) || 0, qtdeBonesLisos: parseInt(r.qtde_bones_lisos) || 0,
            despesas: r.despesas || "", observacoes: r.observacoes || "",
            itens: r.itens || [], usuario: r.usuario || ""
        });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

router.post("/movimentacoes/nova", async (req, res) => {
    try {
        const { data, loja, movimentoTotal, planos, criacoes, acessorios, costuras, modaPraia,
            visaCredito, visaDebito, masterCredito, masterDebito, amexCredito, hipercardCredito,
            depositoDinheiro, depositoCheque, qtdeBonesBordados, qtdeBonesLisos,
            despesas, observacoes, codigo, quantidade, username } = req.body;

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const [storeVal, itemVal] = await Promise.all([
            validateStoreByName(loja),
            validateProductsAndQuantities(codigo, quantidade)
        ]);
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });

        const idLoja = storeVal.id;
        const itens = itemVal.items;
        const formattedDate = dateVal.date;

        const qtdBordados = parseInt(qtdeBonesBordados) || 0;
        const qtdLisos = parseInt(qtdeBonesLisos) || 0;
        if (qtdBordados < 0 || qtdLisos < 0) {
            return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
        }

        const rows = await sql`
      INSERT INTO movimento (
        id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes, itens
      )
      VALUES (
        ${idLoja}, ${formattedDate}, ${username || "sistema"}, ${hoje()},
        ${floatVal(movimentoTotal)}, ${floatVal(planos)}, ${floatVal(criacoes)},
        ${floatVal(acessorios)}, ${floatVal(costuras)}, ${floatVal(modaPraia)},
        ${floatVal(visaCredito)}, ${floatVal(visaDebito)},
        ${floatVal(masterCredito)}, ${floatVal(masterDebito)},
        ${floatVal(amexCredito)}, ${floatVal(hipercardCredito)},
        ${floatVal(depositoDinheiro)}, ${floatVal(depositoCheque)},
        ${qtdBordados}, ${qtdLisos},
        ${despesas || ""}, ${observacoes || ""},
        ${JSON.stringify(itens)}::jsonb
      )
      ON CONFLICT (id_loja, data) DO NOTHING
      RETURNING id
    `;

        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
        }

        await applyStockDeltas(itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade })));
        res.json({ success: true, id: rows[0].id });
    } catch (error) {
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/movimentacoes/editar", async (req, res) => {
    try {
        const { id, data, loja, movimentoTotal, planos, criacoes, acessorios, costuras, modaPraia,
            visaCredito, visaDebito, masterCredito, masterDebito, amexCredito, hipercardCredito,
            depositoDinheiro, depositoCheque, qtdeBonesBordados, qtdeBonesLisos,
            despesas, observacoes, codigo, quantidade, username } = req.body;

        const dateVal = validateAndFormatDate(data);
        if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });

        const [oldRows, storeVal, itemVal] = await Promise.all([
            sql`SELECT *, data::text AS data_str FROM movimento WHERE id = ${id} LIMIT 1`,
            validateStoreByName(loja),
            validateProductsAndQuantities(codigo, quantidade)
        ]);
        if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
        if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
        if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });

        const old = oldRows[0];
        const idLoja = storeVal.id;
        const itens = itemVal.items;
        const formattedDate = dateVal.date;

        const qtdBordados = parseInt(qtdeBonesBordados) || 0;
        const qtdLisos = parseInt(qtdeBonesLisos) || 0;
        if (qtdBordados < 0 || qtdLisos < 0) {
            return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
        }

        const dup = await sql`
      SELECT id FROM movimento WHERE id_loja = ${idLoja} AND data = ${formattedDate}::date AND id != ${id} LIMIT 1
    `;
        if (dup.length > 0) {
            return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
        }

        await Promise.all([
            salvarHistorico("movimentacoes", id, old, username),
            applyStockDeltas([
                ...(old.itens || []).map(item => ({ idLoja: old.id_loja, idProduto: item.idProduto, delta: item.quantidade })),
                ...itens.map(item => ({ idLoja, idProduto: item.idProduto, delta: -item.quantidade }))
            ])
        ]);

        await sql`
      UPDATE movimento SET
        id_loja = ${idLoja}, data = ${formattedDate}, usuario = ${username || "sistema"},
        data_atualizacao = ${hoje()},
        movimento_total = ${floatVal(movimentoTotal)}, planos = ${floatVal(planos)},
        criacoes = ${floatVal(criacoes)}, acessorios = ${floatVal(acessorios)},
        costuras = ${floatVal(costuras)}, moda_praia = ${floatVal(modaPraia)},
        visa_credito = ${floatVal(visaCredito)}, visa_debito = ${floatVal(visaDebito)},
        master_credito = ${floatVal(masterCredito)}, master_debito = ${floatVal(masterDebito)},
        amex_credito = ${floatVal(amexCredito)}, hipercard_credito = ${floatVal(hipercardCredito)},
        deposito_dinheiro = ${floatVal(depositoDinheiro)}, deposito_cheque = ${floatVal(depositoCheque)},
        qtde_bones_bordados = ${qtdBordados}, qtde_bones_lisos = ${qtdLisos},
        despesas = ${despesas || ""}, observacoes = ${observacoes || ""},
        itens = ${JSON.stringify(itens)}::jsonb
      WHERE id = ${id}
    `;
        res.json({ success: true });
    } catch (error) {
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/movimentacoes/deletar", async (req, res) => {
    try {
        const rows = await sql`SELECT *, data::text AS data_str FROM movimento WHERE id = ${req.body.id} LIMIT 1`;
        if (rows.length > 0) {
            const d = rows[0];
            if (d.itens) {
                await applyStockDeltas(d.itens.map(item => ({ idLoja: d.id_loja, idProduto: item.idProduto, delta: item.quantidade })));
            }
        }
        await sql`DELETE FROM movimento WHERE id = ${req.body.id}`;
        res.json({ success: true });
    } catch (error) {
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
