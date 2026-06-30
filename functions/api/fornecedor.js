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

function parseOrdem(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapFornecedor(row) {
  return { id: row.id, nome: row.nome, ordem: row.ordem };
}

router.get("/", async (req, res) => {
  try {
    const { id, q } = req.query;
    const limit = parseLimit(req.query.limit);

    if (id) {
      const rows = await sql`SELECT id, nome, ordem FROM fornecedores WHERE id = ${id} LIMIT 1`;
      return res.json({ total: rows.length, results: rows.map(mapFornecedor) });
    }

    const filtro = String(q || "").trim();
    const rows = filtro
      ? await sql`
          SELECT id, nome, ordem
          FROM fornecedores
          WHERE nome ILIKE ${"%" + filtro + "%"}
          ORDER BY ordem, nome
          LIMIT ${limit}
        `
      : await sql`
          SELECT id, nome, ordem
          FROM fornecedores
          ORDER BY ordem, nome
          LIMIT ${limit}
        `;

    res.json({ total: rows.length, results: rows.map(mapFornecedor) });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/novo", async (req, res) => {
  const nome = normalizeNome(req.body && req.body.nome);
  const ordemRaw = req.body && req.body.ordem;
  if (!nome || ordemRaw === undefined) return res.json({ success: false, errors: { reason: "Nome e Ordem são obrigatórios" } });
  try {
    const ordemInt = parseOrdem(ordemRaw);
    const rows = await sql`
      INSERT INTO fornecedores (id, nome, ordem)
      VALUES (gen_random_uuid()::text, ${nome}, ${ordemInt})
      ON CONFLICT (nome) DO NOTHING
      RETURNING id
    `;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Fornecedor já existe!" } });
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
  const ordemRaw = req.body && req.body.ordem;
  if (!id || !nome || ordemRaw === undefined) return res.json({ success: false, errors: { reason: "ID, Nome e Ordem são obrigatórios" } });
  try {
    const ordemInt = parseOrdem(ordemRaw);
    const rows = await sql`
      UPDATE fornecedores SET nome = ${nome}, ordem = ${ordemInt}
      WHERE id = ${id}
      RETURNING id
    `;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Fornecedor não encontrado!" } });
    }
    invalidateMapeamentosRelatorios();
    res.json({ success: true });
  } catch (error) {
    if (error.message.includes("unique") || error.message.includes("duplicate")) {
      return res.json({ success: false, errors: { reason: "Fornecedor já existe com este nome!" } });
    }
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    await sql`DELETE FROM fornecedores WHERE id = ${id}`;
    invalidateMapeamentosRelatorios();
    res.json({ success: true });
  } catch (error) {
    if (error.message.includes("foreign key")) {
      return res.json({ success: false, errors: { reason: "Fornecedor não pôde ser removido, está sendo referenciado em um produto!" } });
    }
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

module.exports = router;