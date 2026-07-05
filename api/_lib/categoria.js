const express = require("express");
const router = express.Router();
const { sql } = require("./db");
const { invalidateMapeamentosRelatorios, normalizeNome } = require("./helpers");
const { logRouteError } = require("./logger");

function mapCategoria(row) {
    return { id: row.id, nome: row.nome };
}

router.get("/", async (req, res) => {
    try {
        const { id, q } = req.query;

        if (id) {
            const numericId = Number.parseInt(id, 10);
            if (Number.isNaN(numericId)) {
                return res.json({ total: 0, results: [] });
            }
            const rows =
                await sql`SELECT id, nome FROM categoria WHERE id = ${numericId} LIMIT 1`;
            return res.json({ total: rows.length, results: rows.map(mapCategoria) });
        }

        const filtro = String(q || "").trim();
        const rows = filtro
            ? await sql`
          SELECT id, nome
          FROM categoria
          WHERE nome ILIKE ${"%" + filtro + "%"}
          ORDER BY nome
        `
            : await sql`
          SELECT id, nome
          FROM categoria
          ORDER BY nome
        `;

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
        await logRouteError(req, error);
        if (error.message.includes("foreign key")) {
            return res.json({
                success: false,
                errors: {
                    reason:
                        "Categoria não pôde ser removida, está sendo referenciada em um produto!",
                },
            });
        }
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
