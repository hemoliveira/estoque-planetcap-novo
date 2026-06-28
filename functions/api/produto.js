const express = require("express");
const router = express.Router();
const { db, textoContem, getMapeamentosRelatorios } = require("./helpers");

// Endpoints de Produtos
router.get("/", async (req, res) => {
  try {
    const { CODIGO, DESCRICAO, CATEGORIA_ID, FORNECEDOR_ID, ATIVO } = req.query;

    const { catMap, fornMap } = await getMapeamentosRelatorios();

    const categoriaFiltro = CATEGORIA_ID ? String(CATEGORIA_ID).trim() : "";
    const fornecedorFiltro = FORNECEDOR_ID ? String(FORNECEDOR_ID).trim() : "";

    let query = db.collection("produto");
    if (categoriaFiltro) {
      query = query.where("idCategoria", "==", categoriaFiltro);
    }
    if (fornecedorFiltro) {
      query = query.where("idFornecedor", "==", fornecedorFiltro);
    }
    if (ATIVO) {
      query = query.where("ativo", "==", ATIVO === "Sim");
    }

    const snapshot = await query.get();

    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      if (!textoContem(d.codigo, CODIGO)) return;
      if (!textoContem(d.descricao, DESCRICAO)) return;

      list.push({
        ID: doc.id,
        CODIGO: d.codigo,
        DESCRICAO: d.descricao,
        VALOR_CUSTO: d.valorCusto !== undefined ? parseFloat(Number(d.valorCusto).toFixed(2)) : 0,
        VALOR_VENDA: d.valorVenda !== undefined ? parseFloat(Number(d.valorVenda).toFixed(2)) : 0,
        CATEGORIA: catMap[d.idCategoria] || d.categoriaNome || "",
        FORNECEDOR: fornMap[d.idFornecedor] || d.fornecedorNome || "",
        ATIVO: d.ativo ? "Sim" : "Não"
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
        ID: doc.id,
        CODIGO: d.codigo,
        DESCRICAO: d.descricao,
        VALOR_CUSTO: d.valorCusto !== undefined ? parseFloat(Number(d.valorCusto).toFixed(2)) : 0,
        VALOR_VENDA: d.valorVenda !== undefined ? parseFloat(Number(d.valorVenda).toFixed(2)) : 0,
        CATEGORIA: catMap[d.idCategoria] || d.categoriaNome || "",
        FORNECEDOR: fornMap[d.idFornecedor] || d.fornecedorNome || "",
        ATIVO: d.ativo ? "Sim" : "Não"
      }
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/novo", async (req, res) => {
  const { CODIGO, DESCRICAO, VALOR_CUSTO, VALOR_VENDA, CATEGORIA, FORNECEDOR, ATIVO } = req.body;
  if (!CODIGO || !DESCRICAO) return res.json({ success: false, errors: { reason: "Código e Descrição são obrigatórios" } });
  
  try {
    const [exists, { catMap, fornMap }] = await Promise.all([
      db.collection("produto").where("codigo", "==", CODIGO).limit(1).get(),
      getMapeamentosRelatorios()
    ]);

    if (!exists.empty) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }

    const idCategoria = CATEGORIA ? (Object.keys(catMap).find(cid => catMap[cid] === CATEGORIA) || "") : "";
    const idFornecedor = FORNECEDOR ? (Object.keys(fornMap).find(fid => fornMap[fid] === FORNECEDOR) || "") : "";

    const custo = Number(String(VALOR_CUSTO).replace(",", "."));
    const venda = Number(String(VALOR_VENDA).replace(",", "."));

    const docRef = await db.collection("produto").add({
      codigo: CODIGO,
      descricao: DESCRICAO,
      valorCusto: isNaN(custo) ? 0 : custo,
      valorVenda: isNaN(venda) ? 0 : venda,
      idCategoria,
      categoriaNome: CATEGORIA || "",
      idFornecedor,
      fornecedorNome: FORNECEDOR || "",
      ativo: ATIVO === "Sim",
      dataAtualizacao: new Date().toISOString().split('T')[0]
    });

    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/editar", async (req, res) => {
  const { id, CODIGO, DESCRICAO, VALOR_CUSTO, VALOR_VENDA, CATEGORIA, FORNECEDOR, ATIVO } = req.body;
  if (!id || !CODIGO || !DESCRICAO) return res.json({ success: false, errors: { reason: "ID, Código e Descrição são obrigatórios" } });
  
  try {
    const [exists, { catMap, fornMap }] = await Promise.all([
      db.collection("produto").where("codigo", "==", CODIGO).limit(2).get(),
      getMapeamentosRelatorios()
    ]);

    let duplicado = false;
    exists.forEach(doc => {
      if (doc.id !== id) duplicado = true;
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }

    const idCategoria = CATEGORIA ? (Object.keys(catMap).find(cid => catMap[cid] === CATEGORIA) || "") : "";
    const idFornecedor = FORNECEDOR ? (Object.keys(fornMap).find(fid => fornMap[fid] === FORNECEDOR) || "") : "";

    const custo = Number(String(VALOR_CUSTO).replace(",", "."));
    const venda = Number(String(VALOR_VENDA).replace(",", "."));

    await db.collection("produto").doc(id).update({
      codigo: CODIGO,
      descricao: DESCRICAO,
      valorCusto: isNaN(custo) ? 0 : custo,
      valorVenda: isNaN(venda) ? 0 : venda,
      idCategoria,
      categoriaNome: CATEGORIA || "",
      idFornecedor,
      fornecedorNome: FORNECEDOR || "",
      ativo: ATIVO === "Sim",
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
