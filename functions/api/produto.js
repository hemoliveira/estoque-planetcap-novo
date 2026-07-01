const express = require("express");
const router = express.Router();
const { sql } = require("../db");
const { getMapeamentosRelatorios } = require("./helpers");

router.get("/", async (req, res) => {
  try {
    const { codigo, descricao, categoriaId, fornecedorId, ativo } = req.query;

    const conditions = [];
    const params = [];
    let p = 1;

    if (categoriaId && categoriaId.trim()) { conditions.push(`p.id_categoria = $${p++}`); params.push(categoriaId.trim()); }
    if (fornecedorId && fornecedorId.trim()) { conditions.push(`p.id_fornecedor = $${p++}`); params.push(fornecedorId.trim()); }
    if (ativo) { conditions.push(`p.ativo = $${p++}`); params.push(ativo === "Sim"); }
    if (codigo && codigo.trim()) { conditions.push(`p.codigo ILIKE $${p++}`); params.push(`%${codigo.trim()}%`); }
    if (descricao && descricao.trim()) { conditions.push(`p.descricao ILIKE $${p++}`); params.push(`%${descricao.trim()}%`); }

    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

    const rows = await sql(
      `SELECT p.id, p.codigo, p.descricao, p.valor_custo, p.valor_venda, p.ativo,
              c.nome AS categoria, f.nome AS fornecedor
       FROM produtos p
       LEFT JOIN categorias c ON c.id = p.id_categoria
       LEFT JOIN fornecedores f ON f.id = p.id_fornecedor
       ${where}
       ORDER BY p.codigo`,
      params
    );

    res.json({
      total: rows.length,
      results: rows.map(r => ({
        id:         r.id,
        codigo:     r.codigo,
        descricao:  r.descricao,
        valorCusto: parseFloat(Number(r.valor_custo).toFixed(2)) || 0,
        valorVenda: parseFloat(Number(r.valor_venda).toFixed(2)) || 0,
        categoria:  r.categoria || "",
        fornecedor: r.fornecedor || "",
        ativo:      r.ativo ? "Sim" : "Não"
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, errors: { reason: error.toString() } });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const rows = await sql`
      SELECT p.id, p.codigo, p.descricao, p.valor_custo, p.valor_venda, p.ativo,
             p.id_categoria, p.id_fornecedor,
             c.nome AS categoria, f.nome AS fornecedor
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.id_categoria
      LEFT JOIN fornecedores f ON f.id = p.id_fornecedor
      WHERE p.id = ${id}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return res.status(404).json({ success: false, errors: { reason: "Produto não encontrado!" } });
    }
    const r = rows[0];
    res.json({
      success: true,
      data: {
        id:         r.id,
        codigo:     r.codigo,
        descricao:  r.descricao,
        valorCusto: parseFloat(Number(r.valor_custo).toFixed(2)) || 0,
        valorVenda: parseFloat(Number(r.valor_venda).toFixed(2)) || 0,
        categoria:  r.categoria || "",
        fornecedor: r.fornecedor || "",
        ativo:      r.ativo ? "Sim" : "Não"
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/novo", async (req, res) => {
  const { codigo, descricao, valorCusto, valorVenda, categoria, fornecedor, ativo } = req.body;
  if (!codigo || !descricao) {
    return res.json({ success: false, errors: { reason: "Código e Descrição são obrigatórios" } });
  }

  try {
    const { catMap, fornMap } = await getMapeamentosRelatorios();

    const idCategoria  = categoria  ? (Object.keys(catMap).find(id => catMap[id]  === categoria)  || null) : null;
    const idFornecedor = fornecedor ? (Object.keys(fornMap).find(id => fornMap[id] === fornecedor) || null) : null;
    const custo = Number(String(valorCusto).replace(",", "."));
    const venda = Number(String(valorVenda).replace(",", "."));
    const hoje  = new Date().toISOString().split("T")[0];

    const rows = await sql`
      INSERT INTO produtos (id, codigo, descricao, valor_custo, valor_venda, id_categoria, id_fornecedor, ativo, data_atualizacao)
      VALUES (
        gen_random_uuid()::text,
        ${codigo.toUpperCase().trim()},
        ${descricao},
        ${isNaN(custo) ? 0 : custo},
        ${isNaN(venda) ? 0 : venda},
        ${idCategoria},
        ${idFornecedor},
        ${ativo === "Sim"},
        ${hoje}
      )
      ON CONFLICT (codigo) DO NOTHING
      RETURNING id
    `;

    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }
    res.json({ success: true, id: rows[0].id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/editar", async (req, res) => {
  const { id, codigo, descricao, valorCusto, valorVenda, categoria, fornecedor, ativo } = req.body;
  if (!id || !codigo || !descricao) {
    return res.json({ success: false, errors: { reason: "ID, Código e Descrição são obrigatórios" } });
  }

  try {
    const { catMap, fornMap } = await getMapeamentosRelatorios();

    const dup = await sql`SELECT id FROM produtos WHERE codigo = ${codigo.toUpperCase().trim()} AND id != ${id} LIMIT 1`;
    if (dup.length > 0) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }

    const idCategoria  = categoria  ? (Object.keys(catMap).find(cid => catMap[cid]  === categoria)  || null) : null;
    const idFornecedor = fornecedor ? (Object.keys(fornMap).find(fid => fornMap[fid] === fornecedor) || null) : null;
    const custo = Number(String(valorCusto).replace(",", "."));
    const venda = Number(String(valorVenda).replace(",", "."));
    const hoje  = new Date().toISOString().split("T")[0];

    const rows = await sql`
      UPDATE produtos SET
        codigo           = ${codigo.toUpperCase().trim()},
        descricao        = ${descricao},
        valor_custo      = ${isNaN(custo) ? 0 : custo},
        valor_venda      = ${isNaN(venda) ? 0 : venda},
        id_categoria     = ${idCategoria},
        id_fornecedor    = ${idFornecedor},
        ativo            = ${ativo === "Sim"},
        data_atualizacao = ${hoje}
      WHERE id = ${id}
      RETURNING id
    `;

    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Produto não encontrado!" } });
    }
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    await sql`DELETE FROM produtos WHERE id = ${id}`;
    res.json({ success: true });
  } catch (error) {
    if (error.message.includes("foreign key") || error.message.includes("violates")) {
      return res.json({ success: false, errors: { reason: "Produto não pôde ser removido, está sendo referenciado no estoque!" } });
    }
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.get("/buscar/:codigo", async (req, res) => {
  try {
    const codigo = req.params.codigo.toUpperCase().trim();
    const rows = await sql`
      SELECT id, codigo, descricao, valor_custo, valor_venda,
             id_categoria, id_fornecedor, ativo, data_atualizacao
      FROM produtos
      WHERE codigo = ${codigo}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Produto não cadastrado!" } });
    }
    const r = rows[0];
    res.json({
      success: true,
      id: r.id,
      data: {
        codigo:          r.codigo,
        descricao:       r.descricao,
        valorCusto:      parseFloat(r.valor_custo) || 0,
        valorVenda:      parseFloat(r.valor_venda) || 0,
        idCategoria:     r.id_categoria || "",
        idFornecedor:    r.id_fornecedor || "",
        ativo:           r.ativo,
        dataAtualizacao: r.data_atualizacao || ""
      }
    });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

module.exports = router;
