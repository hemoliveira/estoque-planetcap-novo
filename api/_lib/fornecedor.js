const express = require("express");
const router = express.Router();
const { sql } = require("./db");
const { invalidateMapeamentosRelatorios, normalizeNome } = require("./helpers");
const { logRouteError } = require("./logger");

function parseOrdem(value) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return parsed;
}

function mapFornecedor(row) {
    return { id: row.id, nome: row.nome, ordem: row.ordem };
}

router.get("/", async (req, res) => {
    try {
        const { id, q } = req.query;

        if (id) {
            const numericId = Number.parseInt(id, 10);
            if (Number.isNaN(numericId)) {
                return res.json({ total: 0, results: [] });
            }
            const rows = await sql`SELECT id, nome, ordem FROM fornecedor WHERE id = ${numericId} LIMIT 1`;
            return res.json({ total: rows.length, results: rows.map(mapFornecedor) });
        }

        const filtro = String(q || "").trim();
        const rows = filtro
            ? await sql`
          SELECT id, nome, ordem
          FROM fornecedor
          WHERE nome ILIKE ${"%" + filtro + "%"}
          ORDER BY ordem, nome
        `
            : await sql`
          SELECT id, nome, ordem
          FROM fornecedor
          ORDER BY ordem, nome
        `;

        res.json({ total: rows.length, results: rows.map(mapFornecedor) });
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/novo", async (req, res) => {
    const nome = normalizeNome(req.body && req.body.nome);
    const ordemRaw = req.body && req.body.ordem;
    const username = req.user?.username || null;
    if (!nome || ordemRaw === undefined) return res.json({ success: false, errors: { reason: "Nome e Ordem são obrigatórios" } });
    const ordemInt = parseOrdem(ordemRaw);
    if (ordemInt === null) return res.json({ success: false, errors: { reason: "Ordem deve ser um número maior ou igual a 0" } });
    try {
        const rows = await sql`
      INSERT INTO fornecedor (nome, ordem, usuario)
      VALUES (${nome}, ${ordemInt}, ${username})
      ON CONFLICT (LOWER(trim(nome))) DO NOTHING
      RETURNING id
    `;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Fornecedor já existe!" } });
        }
        invalidateMapeamentosRelatorios();
        res.json({ success: true, id: rows[0].id });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/editar", async (req, res) => {
    const id = req.body && req.body.id;
    const nome = normalizeNome(req.body && req.body.nome);
    const ordemRaw = req.body && req.body.ordem;
    const username = req.user?.username || null;
    if (!id || !nome || ordemRaw === undefined) return res.json({ success: false, errors: { reason: "ID, Nome e Ordem são obrigatórios" } });
    const numericId = Number.parseInt(id, 10);
    if (Number.isNaN(numericId)) {
        return res.json({ success: false, errors: { reason: "ID inválido" } });
    }
    const ordemInt = parseOrdem(ordemRaw);
    if (ordemInt === null) return res.json({ success: false, errors: { reason: "Ordem deve ser um número maior ou igual a 0" } });
    try {
        const rows = await sql`
      UPDATE fornecedor SET nome = ${nome}, ordem = ${ordemInt}, usuario = ${username}
      WHERE id = ${numericId}
      RETURNING id
    `;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Fornecedor não encontrado!" } });
        }
        invalidateMapeamentosRelatorios();
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        if (error.message.includes("unique") || error.message.includes("duplicate")) {
            return res.json({ success: false, errors: { reason: "Fornecedor já existe com este nome!" } });
        }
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
        await sql`DELETE FROM fornecedor WHERE id = ${numericId}`;
        invalidateMapeamentosRelatorios();
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        if (error.message.includes("foreign key")) {
            return res.json({ success: false, errors: { reason: "Fornecedor não pôde ser removido, está sendo referenciado em um produto!" } });
        }
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;