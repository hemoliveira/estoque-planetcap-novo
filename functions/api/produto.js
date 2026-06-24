const express = require("express");
const router = express.Router();
const { db, textoContem } = require("./helpers");

// Endpoints de Produtos
router.get("/", async (req, res) => {
  try {
    const { CODIGO, DESCRICAO, CATEGORIA, FORNECEDOR, ATIVO } = req.query;
    
    // Obter categorias e fornecedores para mapear o nome amigável no Grid
    const [catsSnapshot, fornsSnapshot] = await Promise.all([
      db.collection("categoria").get(),
      db.collection("fornecedor").get()
    ]);
    const catMap = {};
    const catNomeToId = {};
    catsSnapshot.forEach(doc => {
      const nome = doc.data().nome || "";
      catMap[doc.id] = nome;
      catNomeToId[String(nome).toLowerCase()] = doc.id;
    });

    const fornMap = {};
    const fornNomeToId = {};
    fornsSnapshot.forEach(doc => {
      const nome = doc.data().nome || "";
      fornMap[doc.id] = nome;
      fornNomeToId[String(nome).toLowerCase()] = doc.id;
    });

    const categoriaFiltro = CATEGORIA ? catNomeToId[String(CATEGORIA).toLowerCase()] : "";
    const fornecedorFiltro = FORNECEDOR ? fornNomeToId[String(FORNECEDOR).toLowerCase()] : "";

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
      if (CATEGORIA && !categoriaFiltro && catMap[d.idCategoria] !== CATEGORIA) return;
      if (FORNECEDOR && !fornecedorFiltro && fornMap[d.idFornecedor] !== FORNECEDOR) return;

      list.push({
        ID: doc.id,
        CODIGO: d.codigo,
        DESCRICAO: d.descricao,
        VALOR_CUSTO: d.valorCusto !== undefined ? Number(d.valorCusto).toFixed(2) : "0.00",
        VALOR_VENDA: d.valorVenda !== undefined ? Number(d.valorVenda).toFixed(2) : "0.00",
        CATEGORIA: catMap[d.idCategoria] || "",
        FORNECEDOR: fornMap[d.idFornecedor] || "",
        ATIVO: d.ativo ? "Sim" : "Não"
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/novo", async (req, res) => {
  const { CODIGO, DESCRICAO, VALOR_CUSTO, VALOR_VENDA, CATEGORIA, FORNECEDOR, ATIVO } = req.body;
  if (!CODIGO || !DESCRICAO) return res.json({ success: false, errors: { reason: "Código e Descrição são obrigatórios" } });
  
  try {
    // Verificar se código já existe
    const exists = await db.collection("produto").where("codigo", "==", CODIGO).limit(1).get();
    if (!exists.empty) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }

    // Buscar IDs reais a partir do nome
    const catSnapshot = await db.collection("categoria").where("nome", "==", CATEGORIA).limit(1).get();
    const fornSnapshot = await db.collection("fornecedor").where("nome", "==", FORNECEDOR).limit(1).get();

    const idCategoria = !catSnapshot.empty ? catSnapshot.docs[0].id : "";
    const idFornecedor = !fornSnapshot.empty ? fornSnapshot.docs[0].id : "";

    const custo = Number(String(VALOR_CUSTO).replace(",", "."));
    const venda = Number(String(VALOR_VENDA).replace(",", "."));

    const docRef = await db.collection("produto").add({
      codigo: CODIGO,
      descricao: DESCRICAO,
      valorCusto: isNaN(custo) ? 0 : custo,
      valorVenda: isNaN(venda) ? 0 : venda,
      idCategoria,
      idFornecedor,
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
    const exists = await db.collection("produto").where("codigo", "==", CODIGO).get();
    let duplicado = false;
    exists.forEach(doc => {
      if (doc.id !== id) duplicado = true;
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Código de Produto já existe!" } });
    }

    const catSnapshot = await db.collection("categoria").where("nome", "==", CATEGORIA).limit(1).get();
    const fornSnapshot = await db.collection("fornecedor").where("nome", "==", FORNECEDOR).limit(1).get();

    const idCategoria = !catSnapshot.empty ? catSnapshot.docs[0].id : "";
    const idFornecedor = !fornSnapshot.empty ? fornSnapshot.docs[0].id : "";

    const custo = Number(String(VALOR_CUSTO).replace(",", "."));
    const venda = Number(String(VALOR_VENDA).replace(",", "."));

    await db.collection("produto").doc(id).update({
      codigo: CODIGO,
      descricao: DESCRICAO,
      valorCusto: isNaN(custo) ? 0 : custo,
      valorVenda: isNaN(venda) ? 0 : venda,
      idCategoria,
      idFornecedor,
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
