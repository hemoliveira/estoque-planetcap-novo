const express = require("express");
const router = express.Router();
const { sql } = require("../db");
const { invalidateMapeamentosRelatorios } = require("./helpers");

function normalizeNome(nome) {
  return String(nome || "").trim().toUpperCase();
}

function parseLimit(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 500;
  return Math.min(parsed, 1000);
}

function mapCategoria(row) {
  return { id: row.id, nome: row.nome, contato: "", telefone: "" };
}

router.get("/", async (req, res) => {
  try {
    const { id, q } = req.query;
    const limit = parseLimit(req.query.limit);

    if (id) {
      const rows = await sql`SELECT id, nome FROM categorias WHERE id = ${id} LIMIT 1`;
      return res.json({ total: rows.length, results: rows.map(mapCategoria) });
    }

    const filtro = String(q || "").trim();
    const rows = filtro
      ? await sql`
          SELECT id, nome
          FROM categorias
          WHERE nome ILIKE ${"%" + filtro + "%"}
          ORDER BY nome
          LIMIT ${limit}
        `
      : await sql`
          SELECT id, nome
          FROM categorias
          ORDER BY nome
          LIMIT ${limit}
        `;

    res.json({ total: rows.length, results: rows.map(mapCategoria) });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/nova", async (req, res) => {
  const nome = normalizeNome(req.body && req.body.nome);
  if (!nome) return res.json({ success: false, errors: { reason: "Nome é obrigatório" } });
  try {
    const rows = await sql`
      INSERT INTO categorias (id, nome)
      VALUES (gen_random_uuid()::text, ${nome})
      ON CONFLICT (nome) DO NOTHING
      RETURNING id
    `;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Categoria já existe!" } });
    }
    invalidateMapeamentosRelatorios();
    res.json({ success: true, id: rows[0].id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/editar", async (req, res) => {
  const id = req.body && req.body.id;
  const nome = normalizeNome(req.body && req.body.nome);
  if (!id || !nome) return res.json({ success: false, errors: { reason: "ID e Nome são obrigatórios" } });
  try {
    const rows = await sql`
      UPDATE categorias SET nome = ${nome}
      WHERE id = ${id}
      RETURNING id
    `;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Categoria não encontrada!" } });
    }
    invalidateMapeamentosRelatorios();
    res.json({ success: true });
  } catch (error) {
    if (error.message.includes("unique") || error.message.includes("duplicate")) {
      return res.json({ success: false, errors: { reason: "Categoria já existe com este nome!" } });
    }
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    await sql`DELETE FROM categorias WHERE id = ${id}`;
    invalidateMapeamentosRelatorios();
    res.json({ success: true });
  } catch (error) {
    if (error.message.includes("foreign key")) {
      return res.json({ success: false, errors: { reason: "Categoria não pôde ser removida, está sendo referenciada em um produto!" } });
    }
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

module.exports = router;