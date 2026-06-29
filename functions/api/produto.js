const express = require("express");
const router = express.Router();
const { db, textoContem, getMapeamentosRelatorios } = require("./helpers");

// Endpoints de Produtos
router.get("/", async (req, res) => {
  try {
    const { codigo, descricao, categoriaId, fornecedorId, ativo } = req.query;

    const { catMap, fornMap } = await getMapeamentosRelatorios();

    const categoriaFiltro = categoriaId ? String(categoriaId).trim() : "";
    const fornecedorFiltro = fornecedorId ? String(fornecedorId).trim() : "";

    let query = db.collection("produto");
    if (categoriaFiltro) {
      query = query.where("idCategoria", "==", categoriaFiltro);
    }
    if (fornecedorFiltro) {
      query = query.where("idFornecedor", "==", fornecedorFiltro);
    }
    if (ativo) {
      query = query.where("ativo", "==", ativo === "Sim");
    }

    const snapshot = await query.get();

    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      if (!textoContem(d.codigo, codigo)) return;
      if (!textoContem(d.descricao, descricao)) return;

      list.push({
        id: doc.id,
        codigo: d.codigo,
        descricao: d.descricao,
        valorCusto: d.valorCusto !== undefined ? parseFloat(Number(d.valorCusto).toFixed(2)) : 0,
        valorVenda: d.valorVenda !== undefined ? parseFloat(Number(d.valorVenda).toFixed(2)) : 0,
        categoria: catMap[d.idCategoria] || d.categoriaNome || "",
        fornecedor: fornMap[d.idFornecedor] || d.fornecedorNome || "",
        ativo: d.ativo ? "Sim" : "Não"
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await db.collection("produto").doc(id).get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, errors: { reason: "Produto não encontrado!" } });
    }
    const d = doc.data();
    const { catMap, fornMap } = await getMapeamentosRelatorios();
    
    res.json({
      success: true,
      data: {
        id: doc.id,
        codigo: d.codigo,
        descricao: d.descricao,
        valorCusto: d.valorCusto !== undefined ? parseFloat(Number(d.valorCusto).toFixed(2)) : 0,
        valorVenda: d.valorVenda !== undefined ? parseFloat(Number(d.valorVenda).toFixed(2)) : 0,
        categoria: catMap[d.idCategoria] || d.categoriaNome || "",
        fornecedor: fornMap[d.idFornecedor] || d.fornecedorNome || "",
        ativo: d.ativo ? "Sim" : "Não"
      }
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/novo", async (req, res) => {
  const { codigo, descricao, valorCusto, valorVenda, categoria, fornecedor, ativo } = req.body;
  if (!codigo || !descricao) return res.json({ success: false, errors: { reason: "Código e Descrição são obrigatórios" } });
  
  try {
    const [exists, { catMap, fornMap }] = await Promise.all([
      db.collection("produto").where("codigo", "==", codigo).limit(1).get(),
      getMapeamentosRelatorios()
    ]);

    if (!exists.empty) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }

    const idCategoria = categoria ? (Object.keys(catMap).find(cid => catMap[cid] === categoria) || "") : "";
    const idFornecedor = fornecedor ? (Object.keys(fornMap).find(fid => fornMap[fid] === fornecedor) || "") : "";

    const custo = Number(String(valorCusto).replace(",", "."));
    const venda = Number(String(valorVenda).replace(",", "."));

    const docRef = await db.collection("produto").add({
      codigo: codigo,
      descricao: descricao,
      valorCusto: isNaN(custo) ? 0 : custo,
      valorVenda: isNaN(venda) ? 0 : venda,
      idCategoria,
      categoriaNome: categoria || "",
      idFornecedor,
      fornecedorNome: fornecedor || "",
      ativo: ativo === "Sim",
      dataAtualizacao: new Date().toISOString().split('T')[0]
    });

    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/editar", async (req, res) => {
  const { id, codigo, descricao, valorCusto, valorVenda, categoria, fornecedor, ativo } = req.body;
  if (!id || !codigo || !descricao) return res.json({ success: false, errors: { reason: "ID, Código e Descrição são obrigatórios" } });
  
  try {
    const [exists, { catMap, fornMap }] = await Promise.all([
      db.collection("produto").where("codigo", "==", codigo).limit(2).get(),
      getMapeamentosRelatorios()
    ]);

    let duplicado = false;
    exists.forEach(doc => {
      if (doc.id !== id) duplicado = true;
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }

    const idCategoria = categoria ? (Object.keys(catMap).find(cid => catMap[cid] === categoria) || "") : "";
    const idFornecedor = fornecedor ? (Object.keys(fornMap).find(fid => fornMap[fid] === fornecedor) || "") : "";

    const custo = Number(String(valorCusto).replace(",", "."));
    const venda = Number(String(valorVenda).replace(",", "."));

    await db.collection("produto").doc(id).update({
      codigo: codigo,
      descricao: descricao,
      valorCusto: isNaN(custo) ? 0 : custo,
      valorVenda: isNaN(venda) ? 0 : venda,
      idCategoria,
      categoriaNome: categoria || "",
      idFornecedor,
      fornecedorNome: fornecedor || "",
      ativo: ativo === "Sim",
      dataAtualizacao: new Date().toISOString().split('T')[0]
    });

    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    // Verifica se possui estoque cadastrado
    const stockSnapshot = await db.collection("estoques").where("idProduto", "==", id).limit(1).get();
    if (!stockSnapshot.empty) {
      return res.json({ success: false, errors: { reason: "Produto não pôde ser removido, está sendo referenciado no estoque!" } });
    }

    await db.collection("produto").doc(id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.get("/buscar/:codigo", async (req, res) => {
  try {
    const { codigo } = req.params;
    const snap = await db.collection("produto").where("codigo", "==", codigo.toUpperCase().trim()).limit(1).get();
    if (snap.empty) {
      return res.json({ success: false, errors: { reason: "Produto não cadastrado!" } });
    }
    const doc = snap.docs[0];
    res.json({ success: true, id: doc.id, data: doc.data() });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

module.exports = router;
