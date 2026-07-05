const express = require("express");
const router = express.Router();
const { sql } = require("./db");
const { invalidateMapeamentosRelatorios, normalizeNome, parseStatusAtivo } = require("./helpers");
const { logRouteError } = require("./logger");

function mapCategoria(row) {
    return { id: row.id, nome: row.nome, ativo: row.ativo !== false };
}

router.get("/", async (req, res) => {
    try {
        const { id, q, status } = req.query;

        if (id) {
            const numericId = Number.parseInt(id, 10);
            if (Number.isNaN(numericId)) {
                return res.json({ total: 0, results: [] });
            }
            const rows =
                await sql`SELECT id, nome, ativo FROM categoria WHERE id = ${numericId} LIMIT 1`;
            return res.json({ total: rows.length, results: rows.map(mapCategoria) });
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
            `SELECT id, nome, ativo FROM categoria ${where} ORDER BY nome`,
            params
        );

        res.json({ total: rows.length, results: rows.map(mapCategoria) });
    } catch (error) {
        await logRouteError(req, error);
        res
            .status(500)
            .json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/nova", async (req, res) => {
    const nome = normalizeNome(req.body && req.body.nome);
    const username = req.user?.username || null;
    if (!nome)
        return res.json({
            success: false,
            errors: { reason: "Nome é obrigatório" },
        });
    try {
        const rows = await sql`
      INSERT INTO categoria (nome, usuario)
      VALUES (${nome}, ${username})
      ON CONFLICT (LOWER(trim(nome))) DO NOTHING
      RETURNING id
    `;
        if (rows.length === 0) {
            return res.json({
                success: false,
                errors: { reason: "Categoria já existe!" },
            });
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
    const username = req.user?.username || null;
    if (!id || !nome)
        return res.json({
            success: false,
            errors: { reason: "ID e Nome são obrigatórios" },
        });
    const numericId = Number.parseInt(id, 10);
    if (Number.isNaN(numericId)) {
        return res.json({
            success: false,
            errors: { reason: "ID inválido" },
        });
    }
    try {
        const rows = await sql`
      UPDATE categoria SET nome = ${nome}, usuario = ${username}
      WHERE id = ${numericId}
      RETURNING id
    `;
        if (rows.length === 0) {
            return res.json({
                success: false,
                errors: { reason: "Categoria não encontrada!" },
            });
        }
        invalidateMapeamentosRelatorios();
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        if (
            error.message.includes("unique") ||
            error.message.includes("duplicate")
        ) {
            return res.json({
                success: false,
                errors: { reason: "Categoria já existe com este nome!" },
            });
        }
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/deletar", async (req, res) => {
    const { id } = req.body;
    if (!id)
        return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
    const numericId = Number.parseInt(id, 10);
    if (Number.isNaN(numericId)) {
        return res.json({
            success: false,
            errors: { reason: "ID inválido" },
        });
    }
    try {
        await sql`DELETE FROM categoria WHERE id = ${numericId}`;
        invalidateMapeamentosRelatorios();
        res.json({ success: true });
    } catch (error) {
        if (error.code === "23503") {
            return res.json({
                success: false,
                errors: {
                    reason: "Categoria possui produtos vinculados e não pode ser removida.",
                    temHistorico: true,
                },
            });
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
        const rows = await sql`UPDATE categoria SET ativo = FALSE WHERE id = ${numericId} RETURNING id`;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Categoria não encontrada!" } });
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
        const rows = await sql`UPDATE categoria SET ativo = TRUE WHERE id = ${numericId} RETURNING id`;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Categoria não encontrada!" } });
        }
        invalidateMapeamentosRelatorios();
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
