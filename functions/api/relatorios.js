const express = require("express");
const router = express.Router();
const { sql } = require("../db");
const {
    getMapeamentosRelatorios,
    normalizeFiltroId,
    textoContem,
    buscarEstoquesPorProdutos,
    buscarProdutosPorIds,
    resolveDateRange,
    resolveLojaIdByNomeOuId,
    obterResumoFinanceiro,
    getUserLojaAccess,
    COLLECTION_TABLE_MAP
} = require("./helpers");

// ── Permissões por usuário ────────────────────────────────────────────────────

async function resolveUserLojas(username, lojasList) {
    const { lojaIds } = await getUserLojaAccess(username);
    if (lojaIds === null) return { lojasPermitidas: lojasList, isRestricted: false };
    const permitidos = new Set(lojaIds.map(String));
    return {
        lojasPermitidas: lojasList.filter(l => permitidos.has(String(l.id))),
        isRestricted: true
    };
}

function getLojaIds(lojasList) {
    return new Set(lojasList.map(l => String(l.id)));
}

function selectedLojaIsAllowed(lojaId, lojaIdsPermitidas) {
    return !lojaId || lojaIdsPermitidas.has(String(lojaId));
}

function compareByFornecedorECodigo(a, b) {
    if (a.ordemFornecedor !== b.ordemFornecedor) return a.ordemFornecedor - b.ordemFornecedor;
    return a.codigo.localeCompare(b.codigo);
}

// Compara um id vindo do banco (pode ser number, ex: INT, ou string, ex: BIGINT)
// com um id de filtro (sempre string, via normalizeFiltroId) sem depender do
// tipo que o driver decidiu usar para a coluna.
function matchesId(value, filterId) {
    return String(value) === filterId;
}

// ── Helper: acumulado por produto (movimentacoes/entradas/danificados/contagens)

const processAcumuladoPorProduto = async (tabelaSql, req, res) => {
    try {
        const { codigo, fornecedor, fornecedorId, categoria, categoriaId, dataInicial, dataFinal, loja } = req.body;
        const { catMap, fornMap, fornOrdem, lojasList, lojaMap } = await getMapeamentosRelatorios();
        const { lojasPermitidas, isRestricted } = await resolveUserLojas(req.user.username, lojasList);
        const lojaIdsPermitidas = getLojaIds(lojasPermitidas);

        const catId = normalizeFiltroId(categoriaId);
        const fornId = normalizeFiltroId(fornecedorId);
        const lojaIdFiltro = resolveLojaIdByNomeOuId(loja, lojaMap);

        if (!selectedLojaIsAllowed(lojaIdFiltro, lojaIdsPermitidas)) return res.json({ lojas: [], results: [] });

        const lojasRelatorio = lojaIdFiltro
            ? lojasPermitidas.filter(l => String(l.id) === String(lojaIdFiltro))
            : lojasPermitidas;

        const { dataIStr, dataFStr } = resolveDateRange(dataInicial, dataFinal);

        const params = [dataIStr, dataFStr];
        let extra = "";
        if (lojaIdFiltro) {
            params.push(lojaIdFiltro); extra = `AND id_loja = $${params.length}`;
        } else if (isRestricted) {
            params.push(lojasPermitidas.map(l => l.id)); extra = `AND id_loja = ANY($${params.length})`;
        }

        const acumulado = {};

        if (tabelaSql === "entradas") {
            const rows = await sql(
                `SELECT e.id_loja, ep.id_produto, ep.quantidade
         FROM entrada e
         JOIN entrada_produto ep ON e.id = ep.id_entrada
         WHERE e.data >= $1::date AND e.data <= $2::date ${extra}`,
                params
            );
            rows.forEach(r => {
                const idProd = r.id_produto;
                if (!acumulado[idProd]) acumulado[idProd] = {};
                acumulado[idProd][r.id_loja] = (acumulado[idProd][r.id_loja] || 0) + (r.quantidade || 0);
            });
        } else {
            const singularTable = COLLECTION_TABLE_MAP[tabelaSql] || tabelaSql;
            const rows = await sql(
                `SELECT id_loja, itens FROM ${singularTable} WHERE data >= $1::date AND data <= $2::date ${extra}`,
                params
            );
            rows.forEach(r => {
                if (!r.itens) return;
                r.itens.forEach(it => {
                    if (!acumulado[it.idProduto]) acumulado[it.idProduto] = {};
                    acumulado[it.idProduto][r.id_loja] = (acumulado[it.idProduto][r.id_loja] || 0) + (it.quantidade || 0);
                });
            });
        }

        const prodDocs = await buscarProdutosPorIds(Object.keys(acumulado));
        const results = [];

        prodDocs.forEach(p => {
            if (!acumulado[p.id]) return;
            const catNome = catMap[p.idCategoria] || "";
            const fornNome = fornMap[p.idFornecedor] || "";

            if (catId && !matchesId(p.idCategoria, catId)) return;
            if (fornId && !matchesId(p.idFornecedor, fornId)) return;
            if (!textoContem(p.codigo, codigo)) return;
            if (!fornId && !textoContem(fornNome, fornecedor)) return;
            if (!catId && !textoContem(catNome, categoria)) return;

            const lojaValores = {};
            let total = 0;
            lojasRelatorio.forEach(l => {
                const val = acumulado[p.id][l.id] || 0;
                lojaValores[l.nome] = val;
                total += val;
            });
            if (total === 0) return;

            results.push({
                id: p.id,
                codigo: p.codigo,
                descricao: p.descricao,
                fornecedor: fornNome,
                ordemFornecedor: fornOrdem[p.idFornecedor] || 999,
                valorCusto: parseFloat(p.valorCusto) || 0,
                valorVenda: parseFloat(p.valorVenda) || 0,
                lojas: lojaValores,
                total
            });
        });

        results.sort(compareByFornecedorECodigo);

        res.json({ lojas: lojasRelatorio, results });
    } catch (error) {
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
};

// ── 8.1. Estoque Geral ────────────────────────────────────────────────────────

router.post("/estoque-geral", async (req, res) => {
    try {
        const { codigo, descricao, categoria, categoriaId, fornecedor, fornecedorId, periodo, lojaId } = req.body;
        const catId = normalizeFiltroId(categoriaId);
        const fornId = normalizeFiltroId(fornecedorId);

        const { catMap, fornMap, fornOrdem, lojasList, lojaMap } = await getMapeamentosRelatorios();
        const { lojasPermitidas, isRestricted } = await resolveUserLojas(req.user.username, lojasList);
        const lojaIdsPermitidas = getLojaIds(lojasPermitidas);
        const lojaIdVal = resolveLojaIdByNomeOuId(lojaId, lojaMap);

        if (!selectedLojaIsAllowed(lojaIdVal, lojaIdsPermitidas)) return res.json({ lojas: [], results: [] });
        const lojasFiltered = lojaIdVal ? lojasPermitidas.filter(l => l.id === lojaIdVal) : lojasPermitidas;

        // Buscar produtos com filtros de cadastro em SQL
        const pParams = [];
        const pCond = [];
        let pp = 1;
        if (catId) { pCond.push(`id_categoria = $${pp++}`); pParams.push(catId); }
        if (fornId) { pCond.push(`id_fornecedor = $${pp++}`); pParams.push(fornId); }
        const prodRows = await sql(
            `SELECT id, codigo, descricao, valor_custo, valor_venda, id_categoria, id_fornecedor
       FROM produto WHERE ${pCond.length ? pCond.join(" AND ") : "1=1"}`,
            pParams
        );

        // Filtros de texto em JS
        const produtos = prodRows.reduce((acc, p) => {
            const catNome = catMap[p.id_categoria] || "";
            const fornNome = fornMap[p.id_fornecedor] || "";
            if (!textoContem(p.codigo, codigo)) return acc;
            if (!textoContem(p.descricao, descricao)) return acc;
            if (!catId && !textoContem(catNome, categoria)) return acc;
            if (!fornId && !textoContem(fornNome, fornecedor)) return acc;
            acc.push({
                id: p.id, codigo: p.codigo, descricao: p.descricao,
                valorCusto: parseFloat(p.valor_custo) || 0,
                valorVenda: parseFloat(p.valor_venda) || 0,
                categoria: catNome, fornecedor: fornNome,
                ordemFornecedor: fornOrdem[p.id_fornecedor] || 999
            });
            return acc;
        }, []);

        // Buscar estoques + vendas no período em paralelo
        const promises = [buscarEstoquesPorProdutos(produtos.map(p => p.id))];
        if (periodo) {
            const meses = parseInt(periodo) || 3;
            const dataF = new Date();
            const dataI = new Date();
            dataI.setMonth(dataI.getMonth() - meses);
            const dataIStr = dataI.toISOString().split("T")[0];
            const dataFStr = dataF.toISOString().split("T")[0];
            const mParams = [dataIStr, dataFStr];
            let mExtra = "";
            if (lojaIdVal) { mParams.push(lojaIdVal); mExtra = `AND id_loja = $${mParams.length}`; }
            else if (isRestricted) { mParams.push(lojasPermitidas.map(l => l.id)); mExtra = `AND id_loja = ANY($${mParams.length})`; }
            promises.push(sql(`SELECT id_loja, itens FROM movimento WHERE data >= $1::date AND data <= $2::date ${mExtra}`, mParams));
        }

        const [estoqueDocs, movsRows] = await Promise.all(promises);

        const estoqueMap = {};
        estoqueDocs.forEach(e => {
            if (!estoqueMap[e.idProduto]) estoqueMap[e.idProduto] = {};
            estoqueMap[e.idProduto][e.idLoja] = e.quantidade || 0;
        });

        const vendasPeriodoMap = {};
        if (periodo && movsRows) {
            movsRows.forEach(r => {
                if (!lojaIdsPermitidas.has(String(r.id_loja))) return;
                (r.itens || []).forEach(it => {
                    vendasPeriodoMap[it.idProduto] = (vendasPeriodoMap[it.idProduto] || 0) + (it.quantidade || 0);
                });
            });
        }

        const results = produtos.reduce((acc, p) => {
            const lojaEstoque = {};
            let totalEstoque = 0;
            lojasFiltered.forEach(l => {
                const qtd = (estoqueMap[p.id] && estoqueMap[p.id][l.id]) || 0;
                lojaEstoque[l.nome] = qtd;
                totalEstoque += qtd;
            });
            const temRegistro = lojasFiltered.some(l => estoqueMap[p.id] && estoqueMap[p.id][l.id] !== undefined);
            if (totalEstoque === 0 && !temRegistro) return acc;
            acc.push({ ...p, lojas: lojaEstoque, total: totalEstoque, vendasPeriodo: vendasPeriodoMap[p.id] || 0 });
            return acc;
        }, []);

        results.sort(compareByFornecedorECodigo);

        res.json({ lojas: lojasFiltered, results });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

// ── 8.2–8.5. Acumulados por produto ──────────────────────────────────────────
router.post("/movimentos", (req, res) => processAcumuladoPorProduto("movimentacoes", req, res));
router.post("/entradas", (req, res) => processAcumuladoPorProduto("entradas", req, res));
router.post("/danificados", (req, res) => processAcumuladoPorProduto("danificados", req, res));
router.post("/contagens", (req, res) => processAcumuladoPorProduto("contagens", req, res));

// ── 8.6. Transferências ───────────────────────────────────────────────────────
router.post("/transferencias", async (req, res) => {
    try {
        const { codigo, fornecedor, fornecedorId, categoria, categoriaId, dataInicial, dataFinal, lojaOrigem, lojaDestino } = req.body;
        const { catMap, fornMap, fornOrdem, lojaMap, lojasList } = await getMapeamentosRelatorios();
        const { lojasPermitidas, isRestricted } = await resolveUserLojas(req.user.username, lojasList);
        const lojaIdsPermitidas = getLojaIds(lojasPermitidas);

        const catId = normalizeFiltroId(categoriaId);
        const fornId = normalizeFiltroId(fornecedorId);
        const lojaOrigemId = resolveLojaIdByNomeOuId(lojaOrigem, lojaMap);
        const lojaDestinoId = resolveLojaIdByNomeOuId(lojaDestino, lojaMap);

        if (!selectedLojaIsAllowed(lojaOrigemId, lojaIdsPermitidas) || !selectedLojaIsAllowed(lojaDestinoId, lojaIdsPermitidas)) {
            return res.json({ results: [] });
        }

        const { dataIStr, dataFStr } = resolveDateRange(dataInicial, dataFinal);
        const params = [dataIStr, dataFStr];
        const conds = [];

        if (lojaOrigemId) { params.push(lojaOrigemId); conds.push(`id_loja_origem = $${params.length}`); }
        if (lojaDestinoId) { params.push(lojaDestinoId); conds.push(`id_loja_destino = $${params.length}`); }
        if (isRestricted && !lojaOrigemId) { params.push(lojasPermitidas.map(l => l.id)); conds.push(`id_loja_origem = ANY($${params.length})`); }

        const extra = conds.length ? "AND " + conds.join(" AND ") : "";
        const rows = await sql(
            `SELECT id_loja_origem, id_loja_destino, data::text AS data, itens
       FROM transferencia WHERE data >= $1::date AND data <= $2::date ${extra}
       ORDER BY data ASC`,
            params
        );

        const produtoIds = [];
        rows.forEach(r => (r.itens || []).forEach(it => produtoIds.push(it.idProduto)));
        const prodDocs = await buscarProdutosPorIds(produtoIds);
        const prodMap = {};
        prodDocs.forEach(p => { prodMap[p.id] = p; });

        const list = [];
        rows.forEach(r => {
            const lOrig = lojaMap[r.id_loja_origem] || "";
            const lDest = lojaMap[r.id_loja_destino] || "";
            (r.itens || []).forEach(it => {
                const p = prodMap[it.idProduto];
                if (!p) return;
                const catNome = catMap[p.idCategoria] || "";
                const fornNome = fornMap[p.idFornecedor] || "";
                if (catId && !matchesId(p.idCategoria, catId)) return;
                if (fornId && !matchesId(p.idFornecedor, fornId)) return;
                if (!textoContem(p.codigo, codigo)) return;
                if (!fornId && !textoContem(fornNome, fornecedor)) return;
                if (!catId && !textoContem(catNome, categoria)) return;
                list.push({
                    data: r.data, origem: lOrig, destino: lDest,
                    codigo: p.codigo, descricao: p.descricao,
                    quantidade: it.quantidade || 0,
                    custo: parseFloat(p.valorCusto) || 0,
                    venda: parseFloat(p.valorVenda) || 0,
                    fornecedor: fornNome, ordemFornecedor: fornOrdem[p.idFornecedor] || 999
                });
            });
        });

        list.sort((a, b) => {
            if (a.data !== b.data) return a.data.localeCompare(b.data);
            return compareByFornecedorECodigo(a, b);
        });

        res.json({ results: list });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

// ── 8.7. Resumo Mensal ────────────────────────────────────────────────────────
router.post("/resumo-mensal", async (req, res) => {
    try {
        const { dataInicial, dataFinal } = req.body;
        const [{ lojasList }, financeiro] = await Promise.all([
            getMapeamentosRelatorios(),
            obterResumoFinanceiro(dataInicial, dataFinal)
        ]);
        const { lojasPermitidas } = await resolveUserLojas(req.user.username, lojasList);

        const datas = Object.keys(financeiro).sort();
        const results = datas.map(d => {
            const row = { data: d, lojas: {} };
            lojasPermitidas.forEach(l => {
                row.lojas[l.nome] = financeiro[d][l.id] || {
                    movimentoTotal: 0, planos: 0, criacoes: 0, acessorios: 0, costuras: 0, modaPraia: 0,
                    visaCredito: 0, visaDebito: 0, masterCredito: 0, masterDebito: 0,
                    amexCredito: 0, hipercardCredito: 0, depositoDinheiro: 0, depositoCheque: 0,
                    qtdeBonesBordados: 0, qtdeBonesLisos: 0
                };
            });
            return row;
        });

        res.json({ lojas: lojasPermitidas, results });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

// ── 8.8. Resumo Mensal por Loja ───────────────────────────────────────────────
router.post("/resumo-mensal-loja", async (req, res) => {
    try {
        const { dataInicial, dataFinal, loja } = req.body;
        const { lojaMap, lojasList } = await getMapeamentosRelatorios();
        const { lojasPermitidas } = await resolveUserLojas(req.user.username, lojasList);
        const lojaIdsPermitidas = getLojaIds(lojasPermitidas);

        const idLoja = resolveLojaIdByNomeOuId(loja, lojaMap) || loja;
        if (!idLoja) return res.json({ success: false, errors: { reason: "Selecione uma loja." } });
        if (!lojaIdsPermitidas.has(String(idLoja))) return res.json({ results: [] });

        const { dataIStr, dataFStr } = resolveDateRange(dataInicial, dataFinal);
        const rows = await sql`
      SELECT data::text AS data,
             movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
             qtde_bones_bordados, qtde_bones_lisos, deposito_dinheiro, deposito_cheque, observacoes
      FROM movimento
      WHERE id_loja = ${idLoja} AND data >= ${dataIStr}::date AND data <= ${dataFStr}::date
      ORDER BY data
    `;

        res.json({
            lojaNome: lojaMap[idLoja] || "",
            results: rows.map(r => ({
                data: r.data,
                movimentoTotal: parseFloat(r.movimento_total) || 0,
                planos: parseFloat(r.planos) || 0,
                criacoes: parseFloat(r.criacoes) || 0,
                acessorios: parseFloat(r.acessorios) || 0,
                costuras: parseFloat(r.costuras) || 0,
                modaPraia: parseFloat(r.moda_praia) || 0,
                qtdeBonesBordados: parseInt(r.qtde_bones_bordados) || 0,
                qtdeBonesLisos: parseInt(r.qtde_bones_lisos) || 0,
                depositoDinheiro: parseFloat(r.deposito_dinheiro) || 0,
                depositoCheque: parseFloat(r.deposito_cheque) || 0,
                observacoes: r.observacoes || ""
            }))
        });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

// ── 8.9. Cartões ──────────────────────────────────────────────────────────────
router.post("/cartoes", async (req, res) => {
    try {
        const { dataInicial, dataFinal } = req.body;
        const [{ lojasList }, financeiro] = await Promise.all([
            getMapeamentosRelatorios(),
            obterResumoFinanceiro(dataInicial, dataFinal)
        ]);
        const { lojasPermitidas } = await resolveUserLojas(req.user.username, lojasList);

        const datas = Object.keys(financeiro).sort();
        const results = datas.map(d => {
            const row = { data: d, lojas: {} };
            lojasPermitidas.forEach(l => {
                row.lojas[l.nome] = financeiro[d][l.id] || {
                    visaCredito: 0, visaDebito: 0, masterCredito: 0, masterDebito: 0, amexCredito: 0, hipercardCredito: 0
                };
            });
            return row;
        });

        res.json({ lojas: lojasPermitidas, results });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

// ── 8.10. Cartões por Loja ────────────────────────────────────────────────────
router.post("/cartoes-loja", async (req, res) => {
    try {
        const { dataInicial, dataFinal, loja } = req.body;
        const { lojaMap, lojasList } = await getMapeamentosRelatorios();
        const { lojasPermitidas } = await resolveUserLojas(req.user.username, lojasList);
        const lojaIdsPermitidas = getLojaIds(lojasPermitidas);

        const idLoja = resolveLojaIdByNomeOuId(loja, lojaMap) || loja;
        if (!idLoja) return res.json({ success: false, errors: { reason: "Selecione uma loja." } });
        if (!lojaIdsPermitidas.has(String(idLoja))) return res.json({ results: [] });

        const { dataIStr, dataFStr } = resolveDateRange(dataInicial, dataFinal);
        const rows = await sql`
      SELECT data::text AS data,
             visa_credito, visa_debito, master_credito, master_debito, amex_credito, hipercard_credito
      FROM movimento
      WHERE id_loja = ${idLoja} AND data >= ${dataIStr}::date AND data <= ${dataFStr}::date
      ORDER BY data
    `;

        res.json({
            lojaNome: lojaMap[idLoja] || "",
            results: rows.map(r => ({
                data: r.data,
                visaCredito: parseFloat(r.visa_credito) || 0,
                visaDebito: parseFloat(r.visa_debito) || 0,
                masterCredito: parseFloat(r.master_credito) || 0,
                masterDebito: parseFloat(r.master_debito) || 0,
                amexCredito: parseFloat(r.amex_credito) || 0,
                hipercardCredito: parseFloat(r.hipercard_credito) || 0,
                total: (parseFloat(r.visa_credito) || 0) + (parseFloat(r.visa_debito) || 0)
                    + (parseFloat(r.master_credito) || 0) + (parseFloat(r.master_debito) || 0)
                    + (parseFloat(r.amex_credito) || 0) + (parseFloat(r.hipercard_credito) || 0)
            }))
        });
    } catch (error) {
        res.status(500).send(error.toString());
    }
});

module.exports = router;
