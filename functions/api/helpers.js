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

function textoContem(valor, filtro) {
  if (!filtro) return true;
  return String(valor || "").toLowerCase().includes(String(filtro).toLowerCase());
}

function formatDateOnly(date) {
  const year  = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day   = String(date.getDate()).padStart(2, "0");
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
    dataFStr: parseDateFilter(dataFinal)   || formatDateOnly(hoje)
  };
}

function resolveLojaIdByNomeOuId(loja, lojaMap) {
  const filtro = normalizeFiltroId(loja);
  if (!filtro) return "";
  if (lojaMap[filtro]) return filtro;
  const filtroLower = filtro.toLowerCase();
  return Object.keys(lojaMap).find(id => String(lojaMap[id] || "").toLowerCase() === filtroLower) || "";
}

// ── Cache de mapeamentos ──────────────────────────────────────────────────────

let cacheMapeamentosPromise = null;
let cacheMapeamentosTime    = 0;

function getMapeamentosRelatorios() {
  const agora = Date.now();
  if (cacheMapeamentosPromise && (agora - cacheMapeamentosTime < 300000)) {
    return cacheMapeamentosPromise;
  }

  cacheMapeamentosTime    = agora;
  cacheMapeamentosPromise = (async () => {
    try {
      const [cats, forns, lojas] = await Promise.all([
        sql`SELECT id, nome FROM categorias`,
        sql`SELECT id, nome, ordem FROM fornecedores`,
        sql`SELECT id, nome, ordem, email FROM lojas ORDER BY ordem, nome`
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
      cacheMapeamentosTime    = 0;
      throw error;
    }
  })();

  return cacheMapeamentosPromise;
}

function invalidateMapeamentosRelatorios() {
  cacheMapeamentosPromise = null;
  cacheMapeamentosTime    = 0;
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
      INSERT INTO estoques (id_loja, id_produto, quantidade)
      VALUES (${idLoja}, ${idProduto}, GREATEST(0, ${delta}))
      ON CONFLICT (id_loja, id_produto) DO UPDATE
      SET quantidade = GREATEST(0, estoques.quantidade + ${delta})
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
      INSERT INTO estoques (id_loja, id_produto, quantidade)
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
    FROM estoques WHERE id_produto = ANY(${ids})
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
           ativo, data_atualizacao AS "dataAtualizacao"
    FROM produtos WHERE id = ANY(${ids})
  `;
}

// ── Resumo financeiro (usado por relatórios) ──────────────────────────────────

const obterResumoFinanceiro = async (DATA_INICIAL, DATA_FINAL) => {
  const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

  const rows = await sql`
    SELECT data::text AS data, id_loja,
           movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
           visa_credito, visa_debito, master_credito, master_debito,
           amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
           qtde_bones_bordados, qtde_bones_lisos
    FROM movimentacoes
    WHERE data >= ${dataIStr}::date AND data <= ${dataFStr}::date
    LIMIT 1000
  `;

  const financeiro = {};
  rows.forEach(r => {
    if (!financeiro[r.data]) financeiro[r.data] = {};
    financeiro[r.data][r.id_loja] = {
      movimentoTotal:    parseFloat(r.movimento_total)    || 0,
      planos:            parseFloat(r.planos)             || 0,
      criacoes:          parseFloat(r.criacoes)           || 0,
      acessorios:        parseFloat(r.acessorios)         || 0,
      costuras:          parseFloat(r.costuras)           || 0,
      modaPraia:         parseFloat(r.moda_praia)         || 0,
      visaCredito:       parseFloat(r.visa_credito)       || 0,
      visaDebito:        parseFloat(r.visa_debito)        || 0,
      masterCredito:     parseFloat(r.master_credito)     || 0,
      masterDebito:      parseFloat(r.master_debito)      || 0,
      amexCredito:       parseFloat(r.amex_credito)       || 0,
      hipercardCredito:  parseFloat(r.hipercard_credito)  || 0,
      depositoDinheiro:  parseFloat(r.deposito_dinheiro)  || 0,
      depositoCheque:    parseFloat(r.deposito_cheque)    || 0,
      qtdeBonesBordados: parseInt(r.qtde_bones_bordados)  || 0,
      qtdeBonesLisos:    parseInt(r.qtde_bones_lisos)     || 0
    };
  });
  return financeiro;
};

// ── Lista genérica de coleções transacionais ──────────────────────────────────

const handleCollectionList = async (tabelaSql, req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    const { lojaMap } = await getMapeamentosRelatorios();

    let userLojas = null;
    if (username) {
      const uRows = await sql`SELECT perfil, lojas FROM usuarios WHERE username = ${username} LIMIT 1`;
      if (uRows.length > 0) {
        const u = uRows[0];
        if (u.perfil !== "ADMINISTRADOR") {
          userLojas = u.lojas || [];
        }
      }
    }

    if (userLojas && userLojas.length === 0 && tabelaSql !== "previsoes") {
      return res.json({ total: 0, results: [] });
    }

    const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
    let rows;

    if (tabelaSql === "previsoes") {
      rows = await sql(
        `SELECT id, data::text AS data, NULL AS id_loja, NULL AS id_loja_origem, NULL AS id_loja_destino, itens
         FROM previsoes WHERE data >= $1::date AND data <= $2::date
         ORDER BY data DESC LIMIT 200`,
        [dataIStr, dataFStr]
      );
    } else if (tabelaSql === "transferencias") {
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
        `SELECT id, data::text AS data, NULL AS id_loja, id_loja_origem, id_loja_destino, itens
         FROM transferencias WHERE data >= $1::date AND data <= $2::date ${extra}
         ORDER BY data DESC LIMIT 200`,
        params
      );
    } else {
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
        `SELECT id, data::text AS data, id_loja, NULL AS id_loja_origem, NULL AS id_loja_destino, itens
         FROM ${tabelaSql} WHERE data >= $1::date AND data <= $2::date ${extra}
         ORDER BY data DESC LIMIT 200`,
        params
      );
    }

    const list = rows.map(r => {
      let lojaNome = "";
      if (r.id_loja)        lojaNome = lojaMap[r.id_loja] || "";
      else if (r.id_loja_origem) lojaNome = (lojaMap[r.id_loja_origem] || "") + " -> " + (lojaMap[r.id_loja_destino] || "");
      return {
        id:            r.id,
        data:          r.data,
        loja:          lojaNome,
        idLoja:        r.id_loja        || null,
        idLojaOrigem:  r.id_loja_origem || null,
        idLojaDestino: r.id_loja_destino || null,
        itens:         r.itens || []
      };
    });

    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
};

module.exports = {
  applyStockDeltas,
  applyStockAbsoluteValues,
  floatVal,
  normalizeFiltroId,
  textoContem,
  formatDateOnly,
  parseDateFilter,
  resolveDateRange,
  resolveLojaIdByNomeOuId,
  buscarEstoquesPorProdutos,
  buscarProdutosPorIds,
  getMapeamentosRelatorios,
  invalidateMapeamentosRelatorios,
  obterResumoFinanceiro,
  handleCollectionList
};
