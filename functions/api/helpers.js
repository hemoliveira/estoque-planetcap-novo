const { sql } = require("../db");

// ── Utilitários puros ─────────────────────────────────────────────────────────

const floatVal = (val) => {
    if (!val) return 0;
    return Number(String(val).replace(/\./g, "").replace(",", "."));
};

function normalizeFiltroId(value) {
    if (value === undefined || value === null) return "";
    return String(value).trim();
}

function normalizeNome(nome) {
    return String(nome || "").trim().toUpperCase();
}

// Vazio/ausente vira 0; texto não numérico é rejeitado (null) em vez de
// zerado silenciosamente.
function parseQtdField(val) {
    if (val === undefined || val === null || val === "") return 0;
    const parsed = Number.parseInt(val, 10);
    return Number.isNaN(parsed) ? null : parsed;
}

function textoContem(valor, filtro) {
    if (!filtro) return true;
    return String(valor || "").toLowerCase().includes(String(filtro).toLowerCase());
}

function formatDateOnly(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function parseDateFilter(value) {
    if (!value) return "";
    const v = String(value);
    return v.includes("/") ? v.split("/").reverse().join("-") : v.split("T")[0];
}

function resolveDateRange(dataInicial, dataFinal) {
    const hoje = new Date();
    const trintaDiasAtras = new Date();
    trintaDiasAtras.setDate(hoje.getDate() - 30);
    return {
        dataIStr: parseDateFilter(dataInicial) || formatDateOnly(trintaDiasAtras),
        dataFStr: parseDateFilter(dataFinal) || formatDateOnly(hoje)
    };
}

function resolveLojaIdByNomeOuId(loja, lojaMap) {
    const filtro = normalizeFiltroId(loja);
    if (!filtro) return "";
    if (lojaMap[filtro]) return filtro;
    const filtroLower = filtro.toLowerCase();
    return Object.keys(lojaMap).find(id => String(lojaMap[id] || "").toLowerCase() === filtroLower) || "";
}

const COLLECTION_TABLE_MAP = {
    movimentacoes: "movimento",
    danificados: "danificado",
    entradas: "entrada",
    transferencias: "transferencia",
    contagens: "contagem"
};

// Resolve o acesso de um usuário às lojas: lojaIds === null significa "sem
// restrição" (username não informado ou perfil ADMINISTRADOR); caso contrário,
// é a lista (possivelmente vazia) de ids de loja permitidos. Um username que
// não existe no banco é tratado como "sem acesso" (lojaIds: []), nunca como
// irrestrito.
async function getUserLojaAccess(username) {
    if (!username) return { exists: false, isAdmin: false, lojaIds: null };
    const rows = await sql`SELECT perfil, lojas FROM usuario WHERE username = ${username} LIMIT 1`;
    if (rows.length === 0) return { exists: false, isAdmin: false, lojaIds: [] };
    const { perfil, lojas } = rows[0];
    const isAdmin = perfil === "ADMINISTRADOR";
    return { exists: true, isAdmin, lojaIds: isAdmin ? null : (lojas || []) };
}

// ── Cache de mapeamentos ──────────────────────────────────────────────────────

let cacheMapeamentosPromise = null;
let cacheMapeamentosTime = 0;

function getMapeamentosRelatorios() {
    const agora = Date.now();
    if (cacheMapeamentosPromise && (agora - cacheMapeamentosTime < 300000)) {
        return cacheMapeamentosPromise;
    }

    cacheMapeamentosTime = agora;
    cacheMapeamentosPromise = (async () => {
        try {
            const [cats, forns, lojas] = await Promise.all([
                sql`SELECT id, nome FROM categoria`,
                sql`SELECT id, nome, ordem FROM fornecedor`,
                sql`SELECT id, nome, ordem, email FROM loja ORDER BY ordem, nome`
            ]);

            const catMap = {};
            cats.forEach(r => { catMap[r.id] = r.nome; });

            const fornMap = {}, fornOrdem = {};
            forns.forEach(r => { fornMap[r.id] = r.nome; fornOrdem[r.id] = r.ordem || 0; });

            const lojasList = [], lojaMap = {};
            lojas.forEach(r => {
                lojasList.push({ id: r.id, nome: r.nome, ordem: r.ordem || 0, email: r.email || "" });
                lojaMap[r.id] = r.nome;
            });

            return { catMap, fornMap, fornOrdem, lojasList, lojaMap };
        } catch (error) {
            cacheMapeamentosPromise = null;
            cacheMapeamentosTime = 0;
            throw error;
        }
    })();

    return cacheMapeamentosPromise;
}

function invalidateMapeamentosRelatorios() {
    cacheMapeamentosPromise = null;
    cacheMapeamentosTime = 0;
}

// ── Estoque ───────────────────────────────────────────────────────────────────

async function applyStockDeltas(updates) {
    const grouped = new Map();
    updates.forEach(u => {
        if (!u || !u.idLoja || !u.idProduto) return;
        const delta = Number(u.delta) || 0;
        if (delta === 0) return;
        const key = `${u.idLoja}::${u.idProduto}`;
        const cur = grouped.get(key) || { idLoja: u.idLoja, idProduto: u.idProduto, delta: 0 };
        cur.delta += delta;
        grouped.set(key, cur);
    });

    const items = [...grouped.values()];
    if (items.length === 0) return;

    await Promise.all(items.map(({ idLoja, idProduto, delta }) =>
        sql`
      INSERT INTO estoque (id_loja, id_produto, quantidade)
      VALUES (${idLoja}, ${idProduto}, GREATEST(0, ${delta}))
      ON CONFLICT (id_loja, id_produto) DO UPDATE
      SET quantidade = GREATEST(0, estoque.quantidade + ${delta})
    `
    ));
}

async function applyStockAbsoluteValues(updates) {
    const grouped = new Map();
    updates.forEach(u => {
        if (!u || !u.idLoja || !u.idProduto) return;
        grouped.set(`${u.idLoja}::${u.idProduto}`, {
            idLoja: u.idLoja,
            idProduto: u.idProduto,
            quantidade: Math.max(0, Number(u.quantidade) || 0)
        });
    });

    const items = [...grouped.values()];
    if (items.length === 0) return;

    await Promise.all(items.map(({ idLoja, idProduto, quantidade }) =>
        sql`
      INSERT INTO estoque (id_loja, id_produto, quantidade)
      VALUES (${idLoja}, ${idProduto}, ${quantidade})
      ON CONFLICT (id_loja, id_produto) DO UPDATE
      SET quantidade = EXCLUDED.quantidade
    `
    ));
}

async function buscarEstoquesPorProdutos(produtoIds) {
    if (produtoIds.length === 0) return [];
    const ids = [...new Set(produtoIds.filter(Boolean))];
    return sql`
    SELECT id_loja AS "idLoja", id_produto AS "idProduto", quantidade
    FROM estoque WHERE id_produto = ANY(${ids})
  `;
}

async function buscarProdutosPorIds(produtoIds) {
    const ids = [...new Set(produtoIds.filter(Boolean))];
    if (ids.length === 0) return [];
    return sql`
    SELECT id, codigo, descricao,
           valor_custo    AS "valorCusto",
           valor_venda    AS "valorVenda",
           id_categoria   AS "idCategoria",
           id_fornecedor  AS "idFornecedor",
           data_atualizacao AS "dataAtualizacao"
    FROM produto WHERE id = ANY(${ids})
  `;
}

// ── Resumo financeiro (usado por relatórios) ──────────────────────────────────

// Mapeia os 16 campos financeiros/quantidade de uma linha de `movimento`
// (snake_case do banco) para o formato camelCase usado pela API. Compartilhado
// entre GET /movimentacoes, GET /movimentacoes/:id e obterResumoFinanceiro.
function mapMovimentoValores(r) {
    return {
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
        qtdeBonesLisos: parseInt(r.qtde_bones_lisos) || 0
    };
}

const obterResumoFinanceiro = async (DATA_INICIAL, DATA_FINAL) => {
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    const rows = await sql`
    SELECT data::text AS data, id_loja,
           movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
           visa_credito, visa_debito, master_credito, master_debito,
           amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
           qtde_bones_bordados, qtde_bones_lisos
    FROM movimento
    WHERE data >= ${dataIStr}::date AND data <= ${dataFStr}::date
  `;

    const financeiro = {};
    rows.forEach(r => {
        if (!financeiro[r.data]) financeiro[r.data] = {};
        financeiro[r.data][r.id_loja] = mapMovimentoValores(r);
    });
    return financeiro;
};

// ── Lista genérica de coleções transacionais ──────────────────────────────────

const handleCollectionList = async (tabelaSql, req, res) => {
    if (tabelaSql === "previsoes") {
        return res.json({ total: 0, results: [] });
    }
    try {
        const { DATA_INICIAL, DATA_FINAL, LOJA } = req.query;
        const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
        const [{ lojaMap }, { lojaIds: userLojas }] = await Promise.all([
            getMapeamentosRelatorios(),
            getUserLojaAccess(req.user.username)
        ]);

        if (userLojas && userLojas.length === 0 && tabelaSql !== "previsoes") {
            return res.json({ total: 0, results: [] });
        }

        const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
        let rows;

        if (tabelaSql === "transferencias") {
            const params = [dataIStr, dataFStr];
            let extra = "";
            if (lojaIdFiltro) {
                params.push(lojaIdFiltro);
                extra = `AND id_loja_origem = $${params.length}`;
            } else if (userLojas) {
                params.push(userLojas);
                extra = `AND id_loja_origem = ANY($${params.length})`;
            }
            rows = await sql(
                `SELECT id, data::text AS data, NULL AS id_loja, id_loja_origem, id_loja_destino
         FROM transferencia WHERE data >= $1::date AND data <= $2::date ${extra}
         ORDER BY data DESC`,
                params
            );
        } else if (tabelaSql === "entradas") {
            const params = [dataIStr, dataFStr];
            let extra = "";
            if (lojaIdFiltro) {
                params.push(lojaIdFiltro);
                extra = `AND e.id_loja = $${params.length}`;
            } else if (userLojas) {
                params.push(userLojas);
                extra = `AND e.id_loja = ANY($${params.length})`;
            }
            rows = await sql(
                `SELECT e.id, e.data::text AS data, e.id_loja, NULL AS id_loja_origem, NULL AS id_loja_destino
         FROM entrada e
         WHERE e.data >= $1::date AND e.data <= $2::date ${extra}
         ORDER BY e.data DESC`,
                params
            );
        } else {
            const singularTable = COLLECTION_TABLE_MAP[tabelaSql] || tabelaSql;
            const params = [dataIStr, dataFStr];
            let extra = "";
            if (lojaIdFiltro) {
                params.push(lojaIdFiltro);
                extra = `AND id_loja = $${params.length}`;
            } else if (userLojas) {
                params.push(userLojas);
                extra = `AND id_loja = ANY($${params.length})`;
            }
            rows = await sql(
                `SELECT id, data::text AS data, id_loja, NULL AS id_loja_origem, NULL AS id_loja_destino
         FROM ${singularTable} WHERE data >= $1::date AND data <= $2::date ${extra}
         ORDER BY data DESC`,
                params
            );
        }

        const list = rows.map(r => {
            let lojaNome = "";
            if (r.id_loja) lojaNome = lojaMap[r.id_loja] || "";
            else if (r.id_loja_origem) lojaNome = (lojaMap[r.id_loja_origem] || "") + " -> " + (lojaMap[r.id_loja_destino] || "");
            return {
                id: r.id,
                data: r.data,
                loja: lojaNome,
                idLoja: r.id_loja || null,
                idLojaOrigem: r.id_loja_origem || null,
                idLojaDestino: r.id_loja_destino || null,
                itens: r.itens || []
            };
        });

        res.json({ total: list.length, results: list });
    } catch (error) {
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
};

// ── CRUD genérico de coleções com itens (danificados, entradas, transferências, contagens) ────

async function salvarHistorico(colecao, docId, dados, username) {
    console.log(`[HISTORICO] Coleção: ${colecao}, ID: ${docId}, Salvo por: ${username || "sistema"}`);
}

async function getOne(tabela, id, lojaMap) {
    const singularTable = COLLECTION_TABLE_MAP[tabela] || tabela;
    const col = tabela === "transferencias" ? "id_loja_origem" : "id_loja";
    const rows = await sql(`SELECT *, data::text AS data_str FROM ${singularTable} WHERE id = $1 LIMIT 1`, [id]);
    if (rows.length === 0) return null;
    const r = rows[0];

    if (tabela === "entradas") {
        const itensRows = await sql`
      SELECT ep.id_produto AS "idProduto", p.codigo, ep.quantidade, p.descricao
      FROM entrada_produto ep
      JOIN produto p ON ep.id_produto = p.id
      WHERE ep.id_entrada = ${id}
    `;
        r.itens = itensRows;
    }

    if (tabela === "contagens") {
        const itensRows = await sql`
      SELECT cp.id_produto AS "idProduto", p.codigo, cp.quantidade, p.descricao
      FROM contagem_produto cp
      JOIN produto p ON cp.id_produto = p.id
      WHERE cp.id_contagem = ${id}
    `;
        r.itens = itensRows;
    }

    if (tabela === "danificados") {
        const itensRows = await sql`
      SELECT dp.id_produto AS "idProduto", p.codigo, dp.quantidade, p.descricao
      FROM danificado_produto dp
      JOIN produto p ON dp.id_produto = p.id
      WHERE dp.id_danificado = ${id}
    `;
        r.itens = itensRows;
    }

    const extra = tabela === "transferencias"
        ? {
            lojaOrigemNome: lojaMap[r.id_loja_origem] || "", lojaDestinoNome: lojaMap[r.id_loja_destino] || "",
            idLojaOrigem: r.id_loja_origem, idLojaDestino: r.id_loja_destino
        }
        : { lojaNome: lojaMap[r[col]] || "", idLoja: r[col] };
    return { id: r.id, data: r.data_str, usuario: r.usuario || "", itens: r.itens || [], ...extra };
}

async function checkDup(tabela, campo, idLoja, data, excludeId = null) {
    const singularTable = COLLECTION_TABLE_MAP[tabela] || tabela;
    const params = [idLoja, data];
    let extra = "";
    if (excludeId) {
        params.push(excludeId);
        extra = ` AND id != $${params.length}`;
    }
    const rows = await sql(`SELECT id FROM ${singularTable} WHERE ${campo} = $1 AND data = $2::date${extra} LIMIT 1`, params);
    return rows.length > 0;
}

async function crudNova(tabela, idLoja, data, username, itens, extra = {}) {
    const singularTable = COLLECTION_TABLE_MAP[tabela] || tabela;
    const campos = ["id_loja", "data", "usuario"];
    const params = [idLoja, data, username || "sistema"];
    const valores = ["$1", "$2::date", "$3"];

    // Only non-normalized tables store the "itens" JSONB column
    const tablesWithJsonbItens = ["transferencias"];
    if (tablesWithJsonbItens.includes(tabela)) {
        campos.push("itens");
        params.push(JSON.stringify(itens));
        valores.push(`$${params.length}::jsonb`);
    }

    Object.keys(extra).forEach((k) => {
        campos.push(k);
        params.push(extra[k]);
        valores.push(`$${params.length}`);
    });
    const rows = await sql(
        `INSERT INTO ${singularTable} (${campos.join(",")}) VALUES (${valores.join(",")}) ON CONFLICT (id_loja, data) DO NOTHING RETURNING id`,
        params
    );
    return rows[0]?.id || null;
}

module.exports = {
    applyStockDeltas,
    applyStockAbsoluteValues,
    floatVal,
    normalizeFiltroId,
    normalizeNome,
    parseQtdField,
    textoContem,
    resolveDateRange,
    resolveLojaIdByNomeOuId,
    getUserLojaAccess,
    buscarEstoquesPorProdutos,
    buscarProdutosPorIds,
    getMapeamentosRelatorios,
    invalidateMapeamentosRelatorios,
    obterResumoFinanceiro,
    mapMovimentoValores,
    handleCollectionList,
    salvarHistorico,
    getOne,
    checkDup,
    crudNova,
    COLLECTION_TABLE_MAP
};
