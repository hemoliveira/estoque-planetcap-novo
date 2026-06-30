const express = require("express");
const router  = express.Router();
const { sql } = require("../db");
const {
  resolveDateRange,
  resolveLojaIdByNomeOuId,
  getMapeamentosRelatorios,
  floatVal,
  applyStockDeltas,
  applyStockAbsoluteValues,
  handleCollectionList
} = require("./helpers");
const {
  validateAndFormatDate,
  validateStoreByName,
  validateProductsAndQuantities
} = require("./validation");

const hoje = () => new Date().toISOString().split("T")[0];

async function getUserLojas(username) {
  if (!username) return null;
  const rows = await sql`SELECT perfil, lojas FROM usuarios WHERE username = ${username} LIMIT 1`;
  if (rows.length === 0) return null;
  const u = rows[0];
  if (u.perfil === "ADMINISTRADOR") return null;
  return u.lojas || [];
}

async function salvarHistorico(colecao, docId, dados, username) {
  await sql`
    INSERT INTO movimento_historico (collection, doc_id, dados, saved_at, saved_by)
    VALUES (${colecao}, ${docId}, ${JSON.stringify(dados)}::jsonb,
            NOW() AT TIME ZONE 'America/Sao_Paulo', ${username || "sistema"})
  `;
}

// ── 1. MOVIMENTAÇÕES ──────────────────────────────────────────────────────────

router.get("/movimentacoes", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    const [{ lojaMap }, userLojas] = await Promise.all([
      getMapeamentosRelatorios(),
      getUserLojas(username)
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
       FROM movimentacoes
       WHERE data >= $1::date AND data <= $2::date ${extra}
       ORDER BY data DESC LIMIT 200`,
      params
    );

    res.json({
      total: rows.length,
      results: rows.map(r => ({
        id:                r.id,
        data:              r.data,
        loja:              lojaMap[r.id_loja] || "",
        idLoja:            r.id_loja,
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
        qtdeBonesLisos:    parseInt(r.qtde_bones_lisos)     || 0,
        despesas:          r.despesas   || "",
        observacoes:       r.observacoes || ""
      }))
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.get("/movimentacoes/:id", async (req, res) => {
  try {
    const [rows, { lojaMap }] = await Promise.all([
      sql`SELECT *, data::text AS data_str FROM movimentacoes WHERE id = ${req.params.id} LIMIT 1`,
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
    const itens  = itemVal.items;
    const formattedDate = dateVal.date;

    const qtdBordados = parseInt(qtdeBonesBordados) || 0;
    const qtdLisos    = parseInt(qtdeBonesLisos)    || 0;
    if (qtdBordados < 0 || qtdLisos < 0) {
      return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
    }

    const rows = await sql`
      INSERT INTO movimentacoes (
        id, id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito, deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos, despesas, observacoes, itens
      )
      VALUES (
        gen_random_uuid()::text, ${idLoja}, ${formattedDate}, ${username || "sistema"}, ${hoje()},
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
      sql`SELECT *, data::text AS data_str FROM movimentacoes WHERE id = ${id} LIMIT 1`,
      validateStoreByName(loja),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });

    const old = oldRows[0];
    const idLoja = storeVal.id;
    const itens  = itemVal.items;
    const formattedDate = dateVal.date;

    const qtdBordados = parseInt(qtdeBonesBordados) || 0;
    const qtdLisos    = parseInt(qtdeBonesLisos)    || 0;
    if (qtdBordados < 0 || qtdLisos < 0) {
      return res.json({ success: false, errors: { reason: "Quantidade de bonés não pode ser negativa." } });
    }

    const dup = await sql`
      SELECT id FROM movimentacoes WHERE id_loja = ${idLoja} AND data = ${formattedDate}::date AND id != ${id} LIMIT 1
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
      UPDATE movimentacoes SET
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
    const rows = await sql`SELECT *, data::text AS data_str FROM movimentacoes WHERE id = ${req.body.id} LIMIT 1`;
    if (rows.length > 0) {
      const d = rows[0];
      if (d.itens) {
        await applyStockDeltas(d.itens.map(item => ({ idLoja: d.id_loja, idProduto: item.idProduto, delta: item.quantidade })));
      }
    }
    await sql`DELETE FROM movimentacoes WHERE id = ${req.body.id}`;
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// ── 2. TROCAS ─────────────────────────────────────────────────────────────────

router.get("/trocas", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    const [{ lojaMap }, userLojas] = await Promise.all([
      getMapeamentosRelatorios(),
      getUserLojas(username)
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
       FROM trocas WHERE data >= $1::date AND data <= $2::date ${extra}
       ORDER BY data DESC LIMIT 200`,
      params
    );

    res.json({
      total: rows.length,
      results: rows.map(r => ({
        id:           r.id,
        data:         r.data,
        loja:         lojaMap[r.id_loja] || "",
        idLoja:       r.id_loja,
        codigoOrigem: r.codigo_entrada      || "",
        qtdeOrigem:   r.quantidade_entrada  || 0,
        codigoDestino: r.codigo_saida       || "",
        qtdeDestino:  r.quantidade_saida    || 0
      }))
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.get("/trocas/:id", async (req, res) => {
  try {
    const [rows, { lojaMap }] = await Promise.all([
      sql`SELECT *, data::text AS data_str FROM trocas WHERE id = ${req.params.id} LIMIT 1`,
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
      sql`SELECT id, codigo FROM produtos WHERE codigo = ${codE} AND ativo = true LIMIT 1`,
      sql`SELECT id, codigo FROM produtos WHERE codigo = ${codS} AND ativo = true LIMIT 1`
    ]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (peRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + codigoOrigem } });
    if (psRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + codigoDestino } });

    const idLoja = storeVal.id;
    const qtdE   = parseInt(qtdeOrigem)  || 0;
    const qtdS   = parseInt(qtdeDestino) || 0;
    if (qtdE < 0 || qtdS < 0) return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });

    const rows = await sql`
      INSERT INTO trocas (
        id, id_loja, data,
        id_produto_entrada, codigo_entrada, quantidade_entrada,
        id_produto_saida,   codigo_saida,   quantidade_saida,
        data_atualizacao, usuario
      )
      VALUES (
        gen_random_uuid()::text, ${idLoja}, ${dateVal.date},
        ${peRows[0].id}, ${codE}, ${qtdE},
        ${psRows[0].id}, ${codS}, ${qtdS},
        ${hoje()}, ${username || "sistema"}
      )
      RETURNING id
    `;

    await applyStockDeltas([
      { idLoja, idProduto: peRows[0].id, delta:  qtdE },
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
      sql`SELECT * FROM trocas WHERE id = ${id} LIMIT 1`,
      validateStoreByName(loja),
      sql`SELECT id FROM produtos WHERE codigo = ${codE} AND ativo = true LIMIT 1`,
      sql`SELECT id FROM produtos WHERE codigo = ${codS} AND ativo = true LIMIT 1`
    ]);
    if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Troca não encontrada" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (peRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + codigoOrigem } });
    if (psRows.length === 0) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + codigoDestino } });

    const old    = oldRows[0];
    const idLoja = storeVal.id;
    const qtdE   = parseInt(qtdeOrigem)  || 0;
    const qtdS   = parseInt(qtdeDestino) || 0;
    if (qtdE < 0 || qtdS < 0) return res.json({ success: false, errors: { reason: "Quantidade não pode ser negativa." } });

    await Promise.all([
      salvarHistorico("trocas", id, old, username),
      applyStockDeltas([
        { idLoja: old.id_loja, idProduto: old.id_produto_entrada, delta: -old.quantidade_entrada },
        { idLoja: old.id_loja, idProduto: old.id_produto_saida,   delta:  old.quantidade_saida  },
        { idLoja, idProduto: peRows[0].id, delta:  qtdE },
        { idLoja, idProduto: psRows[0].id, delta: -qtdS }
      ])
    ]);

    await sql`
      UPDATE trocas SET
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
    const rows = await sql`SELECT * FROM trocas WHERE id = ${req.body.id} LIMIT 1`;
    if (rows.length > 0) {
      const d = rows[0];
      await applyStockDeltas([
        { idLoja: d.id_loja, idProduto: d.id_produto_saida,   delta:  d.quantidade_saida   },
        { idLoja: d.id_loja, idProduto: d.id_produto_entrada, delta: -d.quantidade_entrada }
      ]);
    }
    await sql`DELETE FROM trocas WHERE id = ${req.body.id}`;
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// ── 3–7: DANIFICADOS, ENTRADAS, TRANSFERÊNCIAS, CONTAGENS, PREVISÕES ─────────
// helpers de CRUD para coleções com itens JSONB

async function getOne(tabela, id, lojaMap) {
  const col = tabela === "transferencias" ? "id_loja_origem" : "id_loja";
  const rows = await sql(`SELECT *, data::text AS data_str FROM ${tabela} WHERE id = $1 LIMIT 1`, [id]);
  if (rows.length === 0) return null;
  const r = rows[0];
  const extra = tabela === "transferencias"
    ? { lojaOrigemNome: lojaMap[r.id_loja_origem] || "", lojaDestinoNome: lojaMap[r.id_loja_destino] || "",
        idLojaOrigem: r.id_loja_origem, idLojaDestino: r.id_loja_destino }
    : { lojaNome: lojaMap[r[col]] || "", idLoja: r[col] };
  return { id: r.id, data: r.data_str, usuario: r.usuario || "", itens: r.itens || [], ...extra };
}

async function checkDup(tabela, campo, idLoja, data, excludeId = null) {
  const extra = excludeId ? ` AND id != '${excludeId.replace(/'/g, "''")}'` : "";
  const rows = await sql(`SELECT id FROM ${tabela} WHERE ${campo} = $1 AND data = $2::date${extra} LIMIT 1`, [idLoja, data]);
  return rows.length > 0;
}

async function crudNova(tabela, idLoja, data, username, itens, extra = {}) {
  const campos  = ["id", "id_loja", "data", "usuario", "itens"];
  const valores = ["gen_random_uuid()::text", `'${idLoja}'`, `'${data}'::date`, `'${(username||"sistema").replace(/'/g,"''")}'`, `$1::jsonb`];
  Object.keys(extra).forEach((k, i) => { campos.push(k); valores.push(`$${i+2}`); });
  const params = [JSON.stringify(itens), ...Object.values(extra)];
  const rows = await sql(
    `INSERT INTO ${tabela} (${campos.join(",")}) VALUES (${valores.join(",")}) ON CONFLICT (id_loja, data) DO NOTHING RETURNING id`,
    params
  );
  return rows[0]?.id || null;
}

// DANIFICADOS
router.get("/danificados",     (req, res) => handleCollectionList("danificados", req, res));
router.get("/danificados/:id", async (req, res) => {
  const { lojaMap } = await getMapeamentosRelatorios();
  const r = await getOne("danificados", req.params.id, lojaMap);
  if (!r) return res.status(404).send("Não encontrado");
  res.json(r);
});
router.post("/danificados/nova", async (req, res) => {
  try {
    const { data, loja, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [storeVal, itemVal] = await Promise.all([validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade)]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const { id: idLoja } = storeVal; const itens = itemVal.items;
    const id = await crudNova("danificados", idLoja, dateVal.date, username, itens);
    if (!id) return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    await applyStockDeltas(itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: -i.quantidade })));
    res.json({ success: true, id });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/danificados/editar", async (req, res) => {
  try {
    const { id, data, loja, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [oldRows, storeVal, itemVal] = await Promise.all([
      sql(`SELECT * FROM danificados WHERE id = $1 LIMIT 1`, [id]),
      validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const old = oldRows[0]; const { id: idLoja } = storeVal; const itens = itemVal.items;
    if (await checkDup("danificados", "id_loja", idLoja, dateVal.date, id))
      return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    await Promise.all([
      salvarHistorico("danificados", id, old, username),
      applyStockDeltas([
        ...(old.itens||[]).map(i => ({ idLoja: old.id_loja, idProduto: i.idProduto, delta: i.quantidade })),
        ...itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: -i.quantidade }))
      ])
    ]);
    await sql(`UPDATE danificados SET id_loja=$1,data=$2::date,usuario=$3,itens=$4::jsonb WHERE id=$5`,
      [idLoja, dateVal.date, username||"sistema", JSON.stringify(itens), id]);
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/danificados/deletar", async (req, res) => {
  try {
    const rows = await sql(`SELECT * FROM danificados WHERE id = $1 LIMIT 1`, [req.body.id]);
    if (rows.length > 0 && rows[0].itens)
      await applyStockDeltas(rows[0].itens.map(i => ({ idLoja: rows[0].id_loja, idProduto: i.idProduto, delta: i.quantidade })));
    await sql`DELETE FROM danificados WHERE id = ${req.body.id}`;
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

// ENTRADAS
router.get("/entradas",     (req, res) => handleCollectionList("entradas", req, res));
router.get("/entradas/:id", async (req, res) => {
  const { lojaMap } = await getMapeamentosRelatorios();
  const r = await getOne("entradas", req.params.id, lojaMap);
  if (!r) return res.status(404).send("Não encontrado");
  res.json(r);
});
router.post("/entradas/nova", async (req, res) => {
  try {
    const { data, loja, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [storeVal, itemVal] = await Promise.all([validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade)]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const { id: idLoja } = storeVal; const itens = itemVal.items;
    const id = await crudNova("entradas", idLoja, dateVal.date, username, itens);
    if (!id) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    await applyStockDeltas(itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: i.quantidade })));
    res.json({ success: true, id });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/entradas/editar", async (req, res) => {
  try {
    const { id, data, loja, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [oldRows, storeVal, itemVal] = await Promise.all([
      sql(`SELECT * FROM entradas WHERE id = $1 LIMIT 1`, [id]),
      validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Entrada não encontrada" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const old = oldRows[0]; const { id: idLoja } = storeVal; const itens = itemVal.items;
    if (await checkDup("entradas", "id_loja", idLoja, dateVal.date, id))
      return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    await Promise.all([
      salvarHistorico("entradas", id, old, username),
      applyStockDeltas([
        ...(old.itens||[]).map(i => ({ idLoja: old.id_loja, idProduto: i.idProduto, delta: -i.quantidade })),
        ...itens.map(i => ({ idLoja, idProduto: i.idProduto, delta: i.quantidade }))
      ])
    ]);
    await sql(`UPDATE entradas SET id_loja=$1,data=$2::date,usuario=$3,itens=$4::jsonb WHERE id=$5`,
      [idLoja, dateVal.date, username||"sistema", JSON.stringify(itens), id]);
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/entradas/deletar", async (req, res) => {
  try {
    const rows = await sql(`SELECT * FROM entradas WHERE id = $1 LIMIT 1`, [req.body.id]);
    if (rows.length > 0 && rows[0].itens)
      await applyStockDeltas(rows[0].itens.map(i => ({ idLoja: rows[0].id_loja, idProduto: i.idProduto, delta: -i.quantidade })));
    await sql`DELETE FROM entradas WHERE id = ${req.body.id}`;
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

// TRANSFERÊNCIAS
router.get("/transferencias",     (req, res) => handleCollectionList("transferencias", req, res));
router.get("/transferencias/:id", async (req, res) => {
  const { lojaMap } = await getMapeamentosRelatorios();
  const r = await getOne("transferencias", req.params.id, lojaMap);
  if (!r) return res.status(404).send("Não encontrado");
  res.json(r);
});
router.post("/transferencias/nova", async (req, res) => {
  try {
    const { data, lojaOrigem, lojaDestino, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [storeOrigVal, storeDestVal, itemVal] = await Promise.all([
      validateStoreByName(lojaOrigem), validateStoreByName(lojaDestino),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (!storeOrigVal.success || !storeDestVal.success)
      return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const idLojaOrigem = storeOrigVal.id; const idLojaDestino = storeDestVal.id; const itens = itemVal.items;
    const dup = await sql(
      `SELECT id FROM transferencias WHERE id_loja_origem=$1 AND id_loja_destino=$2 AND data=$3::date LIMIT 1`,
      [idLojaOrigem, idLojaDestino, dateVal.date]
    );
    if (dup.length > 0) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    const rows = await sql(
      `INSERT INTO transferencias (id,id_loja_origem,id_loja_destino,data,usuario,data_atualizacao,itens)
       VALUES (gen_random_uuid()::text,$1,$2,$3::date,$4,$5,$6::jsonb) RETURNING id`,
      [idLojaOrigem, idLojaDestino, dateVal.date, username||"sistema", hoje(), JSON.stringify(itens)]
    );
    await applyStockDeltas(itens.flatMap(i => ([
      { idLoja: idLojaOrigem, idProduto: i.idProduto, delta: -i.quantidade },
      { idLoja: idLojaDestino, idProduto: i.idProduto, delta: i.quantidade }
    ])));
    res.json({ success: true, id: rows[0].id });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/transferencias/editar", async (req, res) => {
  try {
    const { id, data, lojaOrigem, lojaDestino, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [oldRows, storeOrigVal, storeDestVal, itemVal] = await Promise.all([
      sql(`SELECT * FROM transferencias WHERE id=$1 LIMIT 1`, [id]),
      validateStoreByName(lojaOrigem), validateStoreByName(lojaDestino),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Transferência não encontrada" } });
    if (!storeOrigVal.success || !storeDestVal.success)
      return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const old = oldRows[0]; const idLojaOrigem = storeOrigVal.id; const idLojaDestino = storeDestVal.id; const itens = itemVal.items;
    const dup = await sql(
      `SELECT id FROM transferencias WHERE id_loja_origem=$1 AND id_loja_destino=$2 AND data=$3::date AND id!=$4 LIMIT 1`,
      [idLojaOrigem, idLojaDestino, dateVal.date, id]
    );
    if (dup.length > 0) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    await Promise.all([
      salvarHistorico("transferencias", id, old, username),
      applyStockDeltas([
        ...(old.itens||[]).flatMap(i => ([
          { idLoja: old.id_loja_origem, idProduto: i.idProduto, delta: i.quantidade },
          { idLoja: old.id_loja_destino, idProduto: i.idProduto, delta: -i.quantidade }
        ])),
        ...itens.flatMap(i => ([
          { idLoja: idLojaOrigem, idProduto: i.idProduto, delta: -i.quantidade },
          { idLoja: idLojaDestino, idProduto: i.idProduto, delta: i.quantidade }
        ]))
      ])
    ]);
    await sql(
      `UPDATE transferencias SET id_loja_origem=$1,id_loja_destino=$2,data=$3::date,usuario=$4,data_atualizacao=$5,itens=$6::jsonb WHERE id=$7`,
      [idLojaOrigem, idLojaDestino, dateVal.date, username||"sistema", hoje(), JSON.stringify(itens), id]
    );
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/transferencias/deletar", async (req, res) => {
  try {
    const rows = await sql(`SELECT * FROM transferencias WHERE id=$1 LIMIT 1`, [req.body.id]);
    if (rows.length > 0 && rows[0].itens) {
      const d = rows[0];
      await applyStockDeltas(d.itens.flatMap(i => ([
        { idLoja: d.id_loja_origem, idProduto: i.idProduto, delta: i.quantidade },
        { idLoja: d.id_loja_destino, idProduto: i.idProduto, delta: -i.quantidade }
      ])));
    }
    await sql`DELETE FROM transferencias WHERE id = ${req.body.id}`;
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

// CONTAGENS
router.get("/contagens",     (req, res) => handleCollectionList("contagens", req, res));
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
    const [storeVal, itemVal] = await Promise.all([validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade)]);
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const { id: idLoja } = storeVal; const itens = itemVal.items;
    const id = await crudNova("contagens", idLoja, dateVal.date, username, itens);
    if (!id) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    await applyStockAbsoluteValues(itens.map(i => ({ idLoja, idProduto: i.idProduto, quantidade: i.quantidade })));
    res.json({ success: true, id });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/contagens/editar", async (req, res) => {
  try {
    const { id, data, loja, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [oldRows, storeVal, itemVal] = await Promise.all([
      sql(`SELECT * FROM contagens WHERE id=$1 LIMIT 1`, [id]),
      validateStoreByName(loja), validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Contagem não encontrada" } });
    if (!storeVal.success) return res.json({ success: false, errors: { reason: storeVal.reason } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const old = oldRows[0]; const { id: idLoja } = storeVal; const itens = itemVal.items;
    if (await checkDup("contagens", "id_loja", idLoja, dateVal.date, id))
      return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    await Promise.all([
      salvarHistorico("contagens", id, old, username),
      applyStockAbsoluteValues(itens.map(i => ({ idLoja, idProduto: i.idProduto, quantidade: i.quantidade })))
    ]);
    await sql(`UPDATE contagens SET id_loja=$1,data=$2::date,usuario=$3,itens=$4::jsonb WHERE id=$5`,
      [idLoja, dateVal.date, username||"sistema", JSON.stringify(itens), id]);
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/contagens/deletar", async (req, res) => {
  try {
    await sql`DELETE FROM contagens WHERE id = ${req.body.id}`;
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

// PREVISÕES
router.get("/previsoes",     (req, res) => handleCollectionList("previsoes", req, res));
router.get("/previsoes/:id", async (req, res) => {
  try {
    const rows = await sql(`SELECT *, data::text AS data_str FROM previsoes WHERE id=$1 LIMIT 1`, [req.params.id]);
    if (rows.length === 0) return res.status(404).send("Não encontrado");
    const r = rows[0];
    res.json({ id: r.id, data: r.data_str, usuario: r.usuario || "", itens: r.itens || [] });
  } catch (e) { res.status(500).send(e.toString()); }
});
router.post("/previsoes/nova", async (req, res) => {
  try {
    const { data, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const itemVal = await validateProductsAndQuantities(codigo, quantidade);
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const rows = await sql(
      `INSERT INTO previsoes (id,id_loja,data,usuario,itens)
       VALUES (gen_random_uuid()::text,NULL,$1::date,$2,$3::jsonb) ON CONFLICT (data) DO NOTHING RETURNING id`,
      [dateVal.date, username||"sistema", JSON.stringify(itemVal.items)]
    );
    if (!rows[0]) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    res.json({ success: true, id: rows[0].id });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/previsoes/editar", async (req, res) => {
  try {
    const { id, data, codigo, quantidade, username } = req.body;
    const dateVal = validateAndFormatDate(data);
    if (!dateVal.success) return res.json({ success: false, errors: { reason: dateVal.reason } });
    const [oldRows, itemVal] = await Promise.all([
      sql(`SELECT * FROM previsoes WHERE id=$1 LIMIT 1`, [id]),
      validateProductsAndQuantities(codigo, quantidade)
    ]);
    if (oldRows.length === 0) return res.json({ success: false, errors: { reason: "Previsão não encontrada" } });
    if (!itemVal.success) return res.json({ success: false, errors: { reason: itemVal.reason } });
    const dup = await sql(`SELECT id FROM previsoes WHERE data=$1::date AND id!=$2 LIMIT 1`, [dateVal.date, id]);
    if (dup.length > 0) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    await salvarHistorico("previsoes", id, oldRows[0], username);
    await sql(`UPDATE previsoes SET data=$1::date,usuario=$2,itens=$3::jsonb WHERE id=$4`,
      [dateVal.date, username||"sistema", JSON.stringify(itemVal.items), id]);
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});
router.post("/previsoes/deletar", async (req, res) => {
  try {
    await sql`DELETE FROM previsoes WHERE id = ${req.body.id}`;
    res.json({ success: true });
  } catch (e) { res.json({ success: false, errors: { reason: e.toString() } }); }
});

module.exports = router;
