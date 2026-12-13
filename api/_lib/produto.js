const express = require("express");
const router = express.Router();
const { sql } = require("./db");
const { floatVal, parseStatusAtivo } = require("./helpers");
const { logRouteError } = require("./logger");

function mapProduto(r) {
    return {
        id: r.id,
        codigo: r.codigo,
        descricao: r.descricao,
        valorCusto: parseFloat(Number(r.valor_custo).toFixed(2)) || 0,
        valorVenda: parseFloat(Number(r.valor_venda).toFixed(2)) || 0,
        categoria: r.categoria || "",
        fornecedor: r.fornecedor || "",
        ativo: r.ativo !== false
    };
}

// Busca categoria e fornecedor pelo nome direto no banco (o cache de mapeamentos
// pode estar desatualizado em outra instância). Nome informado que não existe é
// erro: antes virava NULL e o produto perdia o vínculo sem aviso.
async function resolverCategoriaFornecedor(categoria, fornecedor) {
    const [ids] = await sql`
      SELECT
        (SELECT id FROM categoria WHERE LOWER(trim(nome)) = LOWER(trim(${categoria || ""}::text))) AS "idCategoria",
        (SELECT id FROM fornecedor WHERE LOWER(trim(nome)) = LOWER(trim(${fornecedor || ""}::text))) AS "idFornecedor"
    `;
    if (categoria && !ids.idCategoria) {
        return { success: false, reason: `Categoria não encontrada: ${categoria}. Ela pode ter sido renomeada ou removida.` };
    }
    if (fornecedor && !ids.idFornecedor) {
        return { success: false, reason: `Fornecedor não encontrado: ${fornecedor}. Ele pode ter sido renomeado ou removido.` };
    }
    return { success: true, ...ids };
}

router.get("/", async (req, res) => {
    try {
        const { codigo, descricao, categoriaId, fornecedorId, status } = req.query;

        const conditions = [];
        const params = [];
        let p = 1;

        const statusAtivo = parseStatusAtivo(status);
        if (statusAtivo !== null) {
            conditions.push(`p.ativo = $${p++}`);
            params.push(statusAtivo);
        }
        if (categoriaId && categoriaId.trim()) { conditions.push(`p.id_categoria = $${p++}`); params.push(categoriaId.trim()); }
        if (fornecedorId && fornecedorId.trim()) { conditions.push(`p.id_fornecedor = $${p++}`); params.push(fornecedorId.trim()); }
        if (codigo && codigo.trim()) { conditions.push(`p.codigo ILIKE $${p++}`); params.push(`%${codigo.trim()}%`); }
        if (descricao && descricao.trim()) { conditions.push(`p.descricao ILIKE $${p++}`); params.push(`%${descricao.trim()}%`); }

        const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

        const rows = await sql(
            `SELECT p.id, p.codigo, p.descricao, p.valor_custo, p.valor_venda, p.ativo,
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
            results: rows.map(mapProduto)
        });
    } catch (error) {
        await logRouteError(req, error);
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
      SELECT p.id, p.codigo, p.descricao, p.valor_custo, p.valor_venda, p.ativo,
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
        res.json({
            success: true,
            data: mapProduto(rows[0])
        });
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/novo", async (req, res) => {
    const { codigo, descricao, valorCusto, valorVenda, categoria, fornecedor } = req.body;
    const username = req.user?.username || null;
    if (!codigo || !descricao) {
        return res.json({ success: false, errors: { reason: "Código e Descrição são obrigatórios" } });
    }
    const custo = floatVal(valorCusto);
    const venda = floatVal(valorVenda);
    if (Number.isNaN(custo) || Number.isNaN(venda)) {
        return res.json({ success: false, errors: { reason: "Valor Custo e Valor Venda devem ser números válidos" } });
    }
    if (custo < 0 || venda < 0) {
        return res.json({ success: false, errors: { reason: "Valor Custo e Valor Venda não podem ser negativos" } });
    }

    try {
        const vinculos = await resolverCategoriaFornecedor(categoria, fornecedor);
        if (!vinculos.success) return res.json({ success: false, errors: { reason: vinculos.reason } });
        const { idCategoria, idFornecedor } = vinculos;

        const rows = await sql`
      INSERT INTO produto (codigo, descricao, valor_custo, valor_venda, id_categoria, id_fornecedor, usuario)
      VALUES (
        ${codigo.toUpperCase().trim()},
        ${descricao},
        ${custo},
        ${venda},
        ${idCategoria},
        ${idFornecedor},
        ${username}
      )
      ON CONFLICT (LOWER(trim(codigo))) DO NOTHING
      RETURNING id
    `;

        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
        }
        res.json({ success: true, id: rows[0].id });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

router.post("/editar", async (req, res) => {
    const { id, codigo, descricao, valorCusto, valorVenda, categoria, fornecedor } = req.body;
    const username = req.user?.username || null;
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
    if (custo < 0 || venda < 0) {
        return res.json({ success: false, errors: { reason: "Valor Custo e Valor Venda não podem ser negativos" } });
    }

    try {
        const vinculos = await resolverCategoriaFornecedor(categoria, fornecedor);
        if (!vinculos.success) return res.json({ success: false, errors: { reason: vinculos.reason } });
        const { idCategoria, idFornecedor } = vinculos;

        const dup = await sql`SELECT id FROM produto WHERE LOWER(trim(codigo)) = LOWER(trim(${codigo})) AND id != ${numericId} LIMIT 1`;
        if (dup.length > 0) {
            return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
        }

        const rows = await sql`
      UPDATE produto SET
        codigo           = ${codigo.toUpperCase().trim()},
        descricao        = ${descricao},
        valor_custo      = ${custo},
        valor_venda      = ${venda},
        id_categoria     = ${idCategoria},
        id_fornecedor    = ${idFornecedor},
        usuario          = ${username}
      WHERE id = ${numericId}
      RETURNING id
    `;

        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Produto não encontrado!" } });
        }
        res.json({ success: true });
    } catch (error) {
        if (error.code === "23505" && error.constraint === "idx_produto_codigo_uniq") {
            return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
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
        await sql`DELETE FROM produto WHERE id = ${numericId}`;
        res.json({ success: true });
    } catch (error) {
        if (error.code === "23503") {
            return res.json({ success: false, errors: { reason: "Produto possui histórico vinculado e não pode ser removido.", temHistorico: true } });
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
        const rows = await sql`UPDATE produto SET ativo = FALSE WHERE id = ${numericId} RETURNING id`;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Produto não encontrado!" } });
        }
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
        const rows = await sql`UPDATE produto SET ativo = TRUE WHERE id = ${numericId} RETURNING id`;
        if (rows.length === 0) {
            return res.json({ success: false, errors: { reason: "Produto não encontrado!" } });
        }
        res.json({ success: true });
    } catch (error) {
        await logRouteError(req, error);
        res.json({ success: false, errors: { reason: error.toString() } });
    }
});

module.exports = router;
