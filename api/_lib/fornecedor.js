const express = require("express");
const router = express.Router();
const { sql } = require("./db");
const { invalidateMapeamentosRelatorios, normalizeNome, parseStatusAtivo } = require("./helpers");
const { logRouteError } = require("./logger");

function parseOrdem(value) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return parsed;
}

function mapFornecedor(row) {
    return { id: row.id, nome: row.nome, ordem: row.ordem, ativo: row.ativo !== false };
}

router.get("/", async (req, res) => {
    try {
        const { id, q, status } = req.query;

        if (id) {
            const numericId = Number.parseInt(id, 10);
            if (Number.isNaN(numericId)) {
                return res.json({ total: 0, results: [] });
            }
            const rows = await sql`SELECT id, nome, ordem, ativo FROM fornecedor WHERE id = ${numericId} LIMIT 1`;
            return res.json({ total: rows.length, results: rows.map(mapFornecedor) });
        }

        const conditions = [];
        const params = [];
        let p = 1;
        const statusAtivo = parseStatusAtivo(status);
        if (statusAtivo !== null) {
            conditions.push(`ativo = $${p++}`);
            params.push(statusAtivo);
        }
        const filtro = String(q || "").trim();
        if (filtro) {
            conditions.push(`nome ILIKE $${p++}`);
            params.push(`%${filtro}%`);
        }
        const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

        const rows = await sql(
            `SELECT id, nome, ordem, ativo FROM fornecedor ${where} ORDER BY ordem, nome`,
            params
        );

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
        if (error.code === "23505" && error.constraint === "idx_fornecedor_nome_uniq") {
            return res.json({ success: false, errors: { reason: "Fornecedor já existe com este nome!" } });
        }
        await logRouteError(req, error);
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
        if (error.code === "23503") {
            return res.json({ success: false, errors: { reason: "Fornecedor possui produtos vinculados e não pode ser removido.", temHistorico: true } });
        }
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/desativar", async (req, res) => {
    const { id } = req.body;
    if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
    const numericId = Number.parseInt(id, 10);
    if (Number.isNaN(numericId)) {
        return res.json({ success: false, errors: { reason: "ID inválido" } });
    }
    try {
        const rows = await sql`UPDATE fornecedor SET ativo = FALSE WHERE id = ${numericId} RETURNING id`;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Fornecedor não encontrado!" } });
        }
        invalidateMapeamentosRelatorios();
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/reativar", async (req, res) => {
    const { id } = req.body;
    if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
    const numericId = Number.parseInt(id, 10);
    if (Number.isNaN(numericId)) {
        return res.json({ success: false, errors: { reason: "ID inválido" } });
    }
    try {
        const rows = await sql`UPDATE fornecedor SET ativo = TRUE WHERE id = ${numericId} RETURNING id`;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Fornecedor não encontrado!" } });
        }
        invalidateMapeamentosRelatorios();
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;