const express = require("express");
const router = express.Router();
const { sql } = require("../db");
const { getMapeamentosRelatorios, floatVal } = require("./helpers");

router.get("/", async (req, res) => {
    try {
        const { codigo, descricao, categoriaId, fornecedorId } = req.query;

        const conditions = [];
        const params = [];
        let p = 1;

        if (categoriaId && categoriaId.trim()) { conditions.push(`p.id_categoria = $${p++}`); params.push(categoriaId.trim()); }
        if (fornecedorId && fornecedorId.trim()) { conditions.push(`p.id_fornecedor = $${p++}`); params.push(fornecedorId.trim()); }
        if (codigo && codigo.trim()) { conditions.push(`p.codigo ILIKE $${p++}`); params.push(`%${codigo.trim()}%`); }
        if (descricao && descricao.trim()) { conditions.push(`p.descricao ILIKE $${p++}`); params.push(`%${descricao.trim()}%`); }

        const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

        const rows = await sql(
            `SELECT p.id, p.codigo, p.descricao, p.valor_custo, p.valor_venda,
              c.nome AS categoria, f.nome AS fornecedor
       FROM produto p
       LEFT JOIN categoria c ON c.id = p.id_categoria
       LEFT JOIN fornecedor f ON f.id = p.id_fornecedor
       ${where}
       ORDER BY p.codigo`,
            params
        );

        res.json({
            total: rows.length,
            results: rows.map(r => ({
                id: r.id,
                codigo: r.codigo,
                descricao: r.descricao,
                valorCusto: parseFloat(Number(r.valor_custo).toFixed(2)) || 0,
                valorVenda: parseFloat(Number(r.valor_venda).toFixed(2)) || 0,
                categoria: r.categoria || "",
                fornecedor: r.fornecedor || ""
            }))
        });
    } catch (error) {
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.get("/:id", async (req, res) => {
    try {
        const numericId = Number.parseInt(req.params.id, 10);
        if (Number.isNaN(numericId)) {
            return res.status(404).json({ success: false, errors: { reason: "Produto não encontrado!" } });
        }
        const rows = await sql`
      SELECT p.id, p.codigo, p.descricao, p.valor_custo, p.valor_venda,
             p.id_categoria, p.id_fornecedor,
             c.nome AS categoria, f.nome AS fornecedor
      FROM produto p
      LEFT JOIN categoria c ON c.id = p.id_categoria
      LEFT JOIN fornecedor f ON f.id = p.id_fornecedor
      WHERE p.id = ${numericId}
      LIMIT 1
    `;
        if (rows.length === 0) {
            return res.status(404).json({ success: false, errors: { reason: "Produto não encontrado!" } });
        }
        const r = rows[0];
        res.json({
            success: true,
            data: {
                id: r.id,
                codigo: r.codigo,
                descricao: r.descricao,
                valorCusto: parseFloat(Number(r.valor_custo).toFixed(2)) || 0,
                valorVenda: parseFloat(Number(r.valor_venda).toFixed(2)) || 0,
                categoria: r.categoria || "",
                fornecedor: r.fornecedor || ""
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/novo", async (req, res) => {
    const { codigo, descricao, valorCusto, valorVenda, categoria, fornecedor } = req.body;
    if (!codigo || !descricao) {
        return res.json({ success: false, errors: { reason: "Código e Descrição são obrigatórios" } });
    }
    const custo = floatVal(valorCusto);
    const venda = floatVal(valorVenda);
    if (Number.isNaN(custo) || Number.isNaN(venda)) {
        return res.json({ success: false, errors: { reason: "Valor Custo e Valor Venda devem ser números válidos" } });
    }

    try {
        const { catMap, fornMap } = await getMapeamentosRelatorios();

        const idCategoria = categoria ? (Object.keys(catMap).find(id => catMap[id] === categoria) || null) : null;
        const idFornecedor = fornecedor ? (Object.keys(fornMap).find(id => fornMap[id] === fornecedor) || null) : null;
        const hoje = new Date().toISOString().split("T")[0];

        const rows = await sql`
      INSERT INTO produto (codigo, descricao, valor_custo, valor_venda, id_categoria, id_fornecedor, data_atualizacao)
      VALUES (
        ${codigo.toUpperCase().trim()},
        ${descricao},
        ${custo},
        ${venda},
        ${idCategoria},
        ${idFornecedor},
        ${hoje}
      )
      ON CONFLICT DO NOTHING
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
    const { id, codigo, descricao, valorCusto, valorVenda, categoria, fornecedor } = req.body;
    if (!id || !codigo || !descricao) {
        return res.json({ success: false, errors: { reason: "ID, Código e Descrição são obrigatórios" } });
    }
    const numericId = Number.parseInt(id, 10);
    if (Number.isNaN(numericId)) {
        return res.json({ success: false, errors: { reason: "ID inválido" } });
    }
    const custo = floatVal(valorCusto);
    const venda = floatVal(valorVenda);
    if (Number.isNaN(custo) || Number.isNaN(venda)) {
        return res.json({ success: false, errors: { reason: "Valor Custo e Valor Venda devem ser números válidos" } });
    }

    try {
        const { catMap, fornMap } = await getMapeamentosRelatorios();

        const dup = await sql`SELECT id FROM produto WHERE codigo = ${codigo.toUpperCase().trim()} AND id != ${numericId} LIMIT 1`;
        if (dup.length > 0) {
            return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
        }

        const idCategoria = categoria ? (Object.keys(catMap).find(cid => catMap[cid] === categoria) || null) : null;
        const idFornecedor = fornecedor ? (Object.keys(fornMap).find(fid => fornMap[fid] === fornecedor) || null) : null;
        const hoje = new Date().toISOString().split("T")[0];

        const rows = await sql`
      UPDATE produto SET
        codigo           = ${codigo.toUpperCase().trim()},
        descricao        = ${descricao},
        valor_custo      = ${custo},
        valor_venda      = ${venda},
        id_categoria     = ${idCategoria},
        id_fornecedor    = ${idFornecedor},
        data_atualizacao = ${hoje}
      WHERE id = ${numericId}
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
    const numericId = Number.parseInt(id, 10);
    if (Number.isNaN(numericId)) {
        return res.json({ success: false, errors: { reason: "ID inválido" } });
    }
    try {
        await sql`DELETE FROM produto WHERE id = ${numericId}`;
        res.json({ success: true });
    } catch (error) {
        if (error.message.includes("foreign key") || error.message.includes("violates")) {
            return res.json({ success: false, errors: { reason: "Produto não pôde ser removido, está sendo referenciado no estoque!" } });
        }
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
