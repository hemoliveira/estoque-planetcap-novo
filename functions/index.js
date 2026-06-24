const functions = require("firebase-functions");
const { onDocumentCreated, onDocumentDeleted, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

if (process.env.FUNCTIONS_EMULATOR) {
  const keyPath = path.join(__dirname, "..", "estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
  if (fs.existsSync(keyPath)) {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;
  }
}

admin.initializeApp();
const db = admin.firestore();

// --- Auxiliares de Transações de Estoque ---

function stockDocId(idLoja, idProduto) {
  return `${idLoja}_${idProduto}`;
}

async function updateStock(idLoja, idProduto, delta) {
  await db.runTransaction(async (transaction) => {
    const stockRef = db.collection("estoques").doc(stockDocId(idLoja, idProduto));
    const stockDoc = await transaction.get(stockRef);
    if (stockDoc.exists) {
      const novaQtd = Math.max(0, (stockDoc.data().quantidade || 0) + delta);
      transaction.update(stockRef, { idLoja, idProduto, quantidade: novaQtd });
      return;
    }

    const stockQuery = db.collection("estoques")
      .where("idLoja", "==", idLoja)
      .where("idProduto", "==", idProduto)
      .limit(1);

    const snapshot = await transaction.get(stockQuery);
    if (snapshot.empty) {
      transaction.set(stockRef, {
        idLoja,
        idProduto,
        quantidade: Math.max(0, delta)
      });
    } else {
      const doc = snapshot.docs[0];
      const novaQtd = Math.max(0, (doc.data().quantidade || 0) + delta);
      transaction.set(stockRef, { idLoja, idProduto, quantidade: novaQtd });
      if (doc.ref.path !== stockRef.path) {
        transaction.delete(doc.ref);
      }
    }
  });
}

async function setStockAbsolute(idLoja, idProduto, absoluteValue) {
  await db.runTransaction(async (transaction) => {
    const stockRef = db.collection("estoques").doc(stockDocId(idLoja, idProduto));
    const stockDoc = await transaction.get(stockRef);
    if (stockDoc.exists) {
      transaction.update(stockRef, { idLoja, idProduto, quantidade: Math.max(0, absoluteValue) });
      return;
    }

    const stockQuery = db.collection("estoques")
      .where("idLoja", "==", idLoja)
      .where("idProduto", "==", idProduto)
      .limit(1);

    const snapshot = await transaction.get(stockQuery);
    if (snapshot.empty) {
      transaction.set(stockRef, {
        idLoja,
        idProduto,
        quantidade: Math.max(0, absoluteValue)
      });
    } else {
      const doc = snapshot.docs[0];
      transaction.set(stockRef, { idLoja, idProduto, quantidade: Math.max(0, absoluteValue) });
      if (doc.ref.path !== stockRef.path) {
        transaction.delete(doc.ref);
      }
    }
  });
}

// --- Triggers Firestore correspondentes às 13 Triggers MySQL ---

// 1. ENTRADA_PRODUTO: onCreate
exports.onCreateEntrada = onDocumentCreated("entradas/{entradaId}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 2. ENTRADA_PRODUTO: onDelete
exports.onDeleteEntrada = onDocumentDeleted("entradas/{entradaId}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, -item.quantidade);
  }
});

// 3. DANIFICADO_PRODUTO: onCreate
exports.onCreateDanificado = onDocumentCreated("danificados/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, -item.quantidade);
  }
});

// 4. DANIFICADO_PRODUTO: onDelete
exports.onDeleteDanificado = onDocumentDeleted("danificados/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 5. CONTAGEM_PRODUTO: onCreate
exports.onCreateContagem = onDocumentCreated("contagens/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await setStockAbsolute(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 6. CONTAGEM_PRODUTO: onDelete (Opcional, apenas remove histórico)
exports.onDeleteContagem = onDocumentDeleted("contagens/{id}", async (event) => {
  // Lógica opcional se houver necessidade de reverter contagem anterior
});

// 7. MOVIMENTO_PRODUTO: onCreate
exports.onCreateMovimento = onDocumentCreated("movimentacoes/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, -item.quantidade);
  }
});

// 8. MOVIMENTO_PRODUTO: onDelete
exports.onDeleteMovimento = onDocumentDeleted("movimentacoes/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    await updateStock(data.idLoja, item.idProduto, item.quantidade);
  }
});

// 9. TRANSFERENCIA_PRODUTO: onCreate
exports.onCreateTransferencia = onDocumentCreated("transferencias/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    // Sai da origem
    await updateStock(data.idLojaOrigem, item.idProduto, -item.quantidade);
    // Entra no destino
    await updateStock(data.idLojaDestino, item.idProduto, item.quantidade);
  }
});

// 10. TRANSFERENCIA_PRODUTO: onDelete
exports.onDeleteTransferencia = onDocumentDeleted("transferencias/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration || !data.itens) return;
  for (const item of data.itens) {
    // Devolve para a origem
    await updateStock(data.idLojaOrigem, item.idProduto, item.quantidade);
    // Remove do destino
    await updateStock(data.idLojaDestino, item.idProduto, -item.quantidade);
  }
});

// 11. TROCA: onCreate
exports.onCreateTroca = onDocumentCreated("trocas/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration) return;
  // Entra produto devolvido
  await updateStock(data.idLoja, data.idProdutoEntrada, data.quantidadeEntrada);
  // Sai produto novo
  await updateStock(data.idLoja, data.idProdutoSaida, -data.quantidadeSaida);
});

// 12. TROCA: onDelete
exports.onDeleteTroca = onDocumentDeleted("trocas/{id}", async (event) => {
  const data = event.data.data();
  if (!data || data.isMigration) return;
  // Devolve estoque do produto retirado
  await updateStock(data.idLoja, data.idProdutoSaida, data.quantidadeSaida);
  // Retira estoque do produto devolvido
  await updateStock(data.idLoja, data.idProdutoEntrada, -data.quantidadeEntrada);
});

// 13. TROCA: onUpdate
exports.onUpdateTroca = onDocumentUpdated("trocas/{id}", async (event) => {
  const oldData = event.data.before.data();
  const newData = event.data.after.data();
  if (!oldData || oldData.isMigration || !newData || newData.isMigration) return;

  // Reverte antigo
  await updateStock(oldData.idLoja, oldData.idProdutoEntrada, -oldData.quantidadeEntrada);
  await updateStock(oldData.idLoja, oldData.idProdutoSaida, oldData.quantidadeSaida);

  // Aplica novo
  await updateStock(newData.idLoja, newData.idProdutoEntrada, newData.quantidadeEntrada);
  await updateStock(newData.idLoja, newData.idProdutoSaida, -newData.quantidadeSaida);
});

// --- API Express para endpoints backend do ExtJS ---

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Middleware para remover o prefixo /api enviado pelo Firebase Hosting
app.use((req, res, next) => {
  if (req.url.startsWith('/api')) {
    req.url = req.url.replace('/api', '');
  }
  next();
});

// Endpoint de login customizado que consulta a coleção 'usuario'
app.post("/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.json({ success: false, errors: { reason: "Usuário e senha são obrigatórios." } });
  }

  try {
    const snapshot = await db.collection("usuario")
      .where("username", "==", username)
      .where("password", "==", password)
      .limit(1)
      .get();

    if (snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Usuário ou Senha inválida. Tente novamente!" } });
    }

    const userData = snapshot.docs[0].data();
    if (userData.estoque !== 1) {
      return res.json({ success: false, errors: { reason: "Usuário sem permissão de acesso!" } });
    }

    // Registrar histórico de acesso
    try {
      const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
      const agora = new Date();
      // Formata como YYYY-MM-DD HH:mm:ss no timezone local aproximado ou UTC
      const dataStr = agora.getFullYear() + "-" + 
                      String(agora.getMonth() + 1).padStart(2, '0') + "-" + 
                      String(agora.getDate()).padStart(2, '0') + " " + 
                      String(agora.getHours()).padStart(2, '0') + ":" + 
                      String(agora.getMinutes()).padStart(2, '0') + ":" + 
                      String(agora.getSeconds()).padStart(2, '0');
      
      await db.collection("usuario_acesso").add({
        username: userData.username,
        data: dataStr,
        ip: String(ip).replace('::ffff:', ''),
        sistema: "ESTOQUE"
      });
    } catch (e) {
      console.error("Erro ao gravar histórico de acesso:", e);
    }

    res.json({
      success: true,
      user: {
        username: userData.username,
        perfil: userData.perfil
      }
    });
  } catch (error) {
    res.json({ success: false, errors: { reason: "Erro ao processar login: " + error.toString() } });
  }
});

// Endpoints de Categorias
app.get("/categorias", async (req, res) => {
  try {
    const snapshot = await db.collection("categoria").orderBy("nome").get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        NOME: d.nome,
        CONTATO: d.contato || '',
        TELEFONE: d.telefone || ''
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/categorias/nova", async (req, res) => {
  const { nome } = req.body;
  if (!nome) return res.json({ success: false, errors: { reason: "Nome é obrigatório" } });
  try {
    // Valida duplicidade
    const snapshot = await db.collection("categoria").where("nome", "==", nome.toUpperCase()).get();
    if (!snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Categoria já existe!" } });
    }

    const docRef = await db.collection("categoria").add({ nome: nome.toUpperCase() });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/categorias/editar", async (req, res) => {
  const { id, nome } = req.body;
  if (!id || !nome) return res.json({ success: false, errors: { reason: "ID e Nome são obrigatórios" } });
  try {
    const snapshot = await db.collection("categoria").where("nome", "==", nome.toUpperCase()).get();
    let duplicado = false;
    snapshot.forEach(doc => {
      if (doc.id !== id) {
        duplicado = true;
      }
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Categoria já existe com este nome!" } });
    }

    await db.collection("categoria").doc(id).update({ nome: nome.toUpperCase() });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/categorias/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    await db.collection("categoria").doc(id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// Endpoints de Fornecedores
app.get("/fornecedores", async (req, res) => {
  try {
    const snapshot = await db.collection("fornecedor").orderBy("ordem").get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        NOME: d.nome,
        ORDEM: d.ordem || 0
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/fornecedores/novo", async (req, res) => {
  const { nome, ordem } = req.body;
  if (!nome || ordem === undefined) return res.json({ success: false, errors: { reason: "Nome e Ordem são obrigatórios" } });
  try {
    // Valida duplicidade
    const snapshot = await db.collection("fornecedor").where("nome", "==", nome.toUpperCase()).get();
    if (!snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Fornecedor já existe!" } });
    }

    const docRef = await db.collection("fornecedor").add({ 
      nome: nome.toUpperCase(), 
      ordem: isNaN(parseInt(ordem)) ? 0 : parseInt(ordem) 
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/fornecedores/editar", async (req, res) => {
  const { id, nome, ordem } = req.body;
  if (!id || !nome || ordem === undefined) return res.json({ success: false, errors: { reason: "ID, Nome e Ordem são obrigatórios" } });
  try {
    const snapshot = await db.collection("fornecedor").where("nome", "==", nome.toUpperCase()).get();
    let duplicado = false;
    snapshot.forEach(doc => {
      if (doc.id !== id) {
        duplicado = true;
      }
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Fornecedor já existe com este nome!" } });
    }

    await db.collection("fornecedor").doc(id).update({ 
      nome: nome.toUpperCase(), 
      ordem: isNaN(parseInt(ordem)) ? 0 : parseInt(ordem) 
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/fornecedores/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    // Verificar se fornecedor está sendo referenciado em algum produto antes de deletar
    const prodSnapshot = await db.collection("produto").where("idFornecedor", "==", id).limit(1).get();
    if (!prodSnapshot.empty) {
      return res.json({ success: false, errors: { reason: "Fornecedor não pôde ser removido, está sendo referenciado em um produto!" } });
    }

    await db.collection("fornecedor").doc(id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// Endpoints de Lojas
app.get("/lojas", async (req, res) => {
  try {
    const snapshot = await db.collection("loja").orderBy("nome").get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        NOME: d.nome
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// Endpoints de Produtos
app.get("/produtos", async (req, res) => {
  try {
    const snapshot = await db.collection("produto").get();
    
    // Obter categorias e fornecedores para mapear o nome amigável no Grid
    const catsSnapshot = await db.collection("categoria").get();
    const catMap = {};
    catsSnapshot.forEach(doc => { catMap[doc.id] = doc.data().nome; });

    const fornsSnapshot = await db.collection("fornecedor").get();
    const fornMap = {};
    fornsSnapshot.forEach(doc => { fornMap[doc.id] = doc.data().nome; });

    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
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

app.post("/produtos/novo", async (req, res) => {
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

app.post("/produtos/editar", async (req, res) => {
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

app.post("/produtos/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    // Verifica se possui estoque cadastrado (se houver documentos na coleção estoques vinculados a este produto)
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

// Endpoints de Usuários
app.get("/usuarios", async (req, res) => {
  try {
    const snapshot = await db.collection("usuario").orderBy("username").get();
    
    // Pegar nomes de lojas amigáveis
    const lojasSnapshot = await db.collection("loja").get();
    const lojaMap = {};
    lojasSnapshot.forEach(doc => { lojaMap[doc.id] = doc.data().nome; });

    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        USERNAME: d.username,
        PASSWORD: d.password || "",
        PERFIL: d.perfil,
        ESTOQUE: d.estoque === 1 ? "Sim" : "Não",
        CONTROLE_CI: d.controle_ci === 1 ? "Sim" : "Não",
        CADASTRO_CLIENTE: d.cadastro === 1 ? "Sim" : "Não",
        LOJAS: d.lojas || []
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/usuarios/novo", async (req, res) => {
  const { USERNAME, PASSWORD, PERFIL, ESTOQUE, CONTROLE_CI, CADASTRO_CLIENTE, LOJAS } = req.body;
  if (!USERNAME || !PASSWORD) return res.json({ success: false, errors: { reason: "Usuário e Senha são obrigatórios" } });

  try {
    const exists = await db.collection("usuario").where("username", "==", USERNAME).limit(1).get();
    if (!exists.empty) {
      return res.json({ success: false, errors: { reason: "Usuário já cadastrado!" } });
    }

    // Tratar LOJAS como array de Strings de IDs
    const arrayLojas = LOJAS ? LOJAS.split(",").filter(x => x !== "") : [];

    const docRef = await db.collection("usuario").add({
      username: USERNAME,
      password: PASSWORD,
      perfil: PERFIL,
      estoque: ESTOQUE === "Sim" ? 1 : 0,
      controle_ci: CONTROLE_CI === "Sim" ? 1 : 0,
      cadastro: CADASTRO_CLIENTE === "Sim" ? 1 : 0,
      lojas: arrayLojas
    });

    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/usuarios/editar", async (req, res) => {
  const { id, USERNAME, PASSWORD, PERFIL, ESTOQUE, CONTROLE_CI, CADASTRO_CLIENTE, LOJAS } = req.body;
  if (!id || !USERNAME || !PASSWORD) return res.json({ success: false, errors: { reason: "ID, Usuário e Senha são obrigatórios" } });

  try {
    const exists = await db.collection("usuario").where("username", "==", USERNAME).get();
    let duplicado = false;
    exists.forEach(doc => {
      if (doc.id !== id) duplicado = true;
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Nome de Usuário já está sendo utilizado!" } });
    }

    const arrayLojas = LOJAS ? LOJAS.split(",").filter(x => x !== "") : [];

    await db.collection("usuario").doc(id).update({
      username: USERNAME,
      password: PASSWORD,
      perfil: PERFIL,
      estoque: ESTOQUE === "Sim" ? 1 : 0,
      controle_ci: CONTROLE_CI === "Sim" ? 1 : 0,
      cadastro: CADASTRO_CLIENTE === "Sim" ? 1 : 0,
      lojas: arrayLojas
    });

    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/usuarios/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    await db.collection("usuario").doc(id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// --- NOVOS ENDPOINTS ---

// Retorna as lojas permitidas para o usuário
app.get("/usuario/lojas", async (req, res) => {
  const username = req.query.username;
  if (!username) {
    return res.json({ total: 0, results: [] });
  }
  try {
    const userSnapshot = await db.collection("usuario").where("username", "==", username).limit(1).get();
    if (userSnapshot.empty) {
      return res.json({ total: 0, results: [] });
    }
    const userData = userSnapshot.docs[0].data();
    const isSpecial = userData.perfil === "ADMINISTRADOR" || userData.perfil === "SUPERVISOR";
    
    const lojasSnapshot = await db.collection("loja").orderBy("nome").get();
    const list = [];
    lojasSnapshot.forEach(doc => {
      const d = doc.data();
      if (isSpecial || (userData.lojas && userData.lojas.includes(doc.id))) {
        list.push({
          ID: doc.id,
          NOME: d.nome
        });
      }
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// Busca dados de produto por código
app.get("/produtos/buscar/:codigo", async (req, res) => {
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

// Helper para converter string de valores float (ex: "1.234,56" ou "1234,56" para 1234.56)
const floatVal = (val) => {
  if (!val) return 0;
  return Number(String(val).replace(/\./g, "").replace(",", "."));
};

// 1. MOVIMENTAÇÕES
app.get("/movimentacoes", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    const lojasSnapshot = await db.collection("loja").get();
    const lojaMap = {};
    lojasSnapshot.forEach(doc => { lojaMap[doc.id] = doc.data().nome; });
    
    let userLojas = null;
    if (username) {
      const uSnap = await db.collection("usuario").where("username", "==", username).limit(1).get();
      if (!uSnap.empty) {
        const uData = uSnap.docs[0].data();
        if (uData.perfil !== "ADMINISTRADOR" && uData.perfil !== "SUPERVISOR") {
          userLojas = uData.lojas || [];
        }
      }
    }

    const lojaIdFiltro = resolveLojaIdFilter(LOJA, lojaMap);
    let query = db.collection("movimentacoes")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
    }

    const snapshot = await query
      .orderBy("data", "desc")
      .limit(200)
      .get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      const lojaNome = lojaMap[d.idLoja] || "";
      
      if (userLojas && !userLojas.includes(d.idLoja)) return;
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;

      list.push({
        ID: doc.id,
        DATA: d.data,
        LOJA: lojaNome,
        idLoja: d.idLoja,
        MOVIMENTO_TOTAL: d.movimentoTotal,
        PLANOS: d.planos,
        CRIACOES: d.criacoes,
        ACESSORIOS: d.acessorios,
        COSTURAS: d.costuras,
        MODA_PRAIA: d.modaPraia,
        VISA_CREDITO: d.visaCredito,
        VISA_DEBITO: d.visaDebito,
        MASTER_CREDITO: d.masterCredito,
        MASTER_DEBITO: d.masterDebito,
        AMEX_CREDITO: d.amexCredito,
        HIPERCARD_CREDITO: d.hipercardCredito,
        DEPOSITO_DINHEIRO: d.depositoDinheiro,
        DEPOSITO_CHEQUE: d.depositoCheque,
        QTDE_BONES_BORDADOS: d.qtdeBonesBordados,
        QTDE_BONES_LISOS: d.qtdeBonesLisos,
        DESPESAS: d.despesas,
        OBSERVACOES: d.observacoes
      });
    });
    
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.get("/movimentacoes/:id", async (req, res) => {
  try {
    const doc = await db.collection("movimentacoes").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/movimentacoes/nova", async (req, res) => {
  try {
    const { DATA, LOJA, MOVIMENTO_TOTAL, PLANOS, CRIACOES, ACESSORIOS, COSTURAS, MODA_PRAIA, VISA_CREDITO, VISA_DEBITO, MASTER_CREDITO, MASTER_DEBITO, AMEX_CREDITO, HIPERCARD_CREDITO, DEPOSITO_DINHEIRO, DEPOSITO_CHEQUE, QTDE_BONES_BORDADOS, QTDE_BONES_LISOS, DESPESAS, OBSERVACOES, codigo, quantidade, username } = req.body;
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("movimentacoes").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("movimentacoes").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      movimentoTotal: floatVal(MOVIMENTO_TOTAL),
      planos: floatVal(PLANOS),
      criacoes: floatVal(CRIACOES),
      acessorios: floatVal(ACESSORIOS),
      costuras: floatVal(COSTURAS),
      modaPraia: floatVal(MODA_PRAIA),
      visaCredito: floatVal(VISA_CREDITO),
      visaDebito: floatVal(VISA_DEBITO),
      masterCredito: floatVal(MASTER_CREDITO),
      masterDebito: floatVal(MASTER_DEBITO),
      amexCredito: floatVal(AMEX_CREDITO),
      hipercardCredito: floatVal(HIPERCARD_CREDITO),
      depositoDinheiro: floatVal(DEPOSITO_DINHEIRO),
      depositoCheque: floatVal(DEPOSITO_CHEQUE),
      qtdeBonesBordados: parseInt(QTDE_BONES_BORDADOS) || 0,
      qtdeBonesLisos: parseInt(QTDE_BONES_LISOS) || 0,
      despesas: DESPESAS || "",
      observacoes: OBSERVACOES || "",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/movimentacoes/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, MOVIMENTO_TOTAL, PLANOS, CRIACOES, ACESSORIOS, COSTURAS, MODA_PRAIA, VISA_CREDITO, VISA_DEBITO, MASTER_CREDITO, MASTER_DEBITO, AMEX_CREDITO, HIPERCARD_CREDITO, DEPOSITO_DINHEIRO, DEPOSITO_CHEQUE, QTDE_BONES_BORDADOS, QTDE_BONES_LISOS, DESPESAS, OBSERVACOES, codigo, quantidade, username } = req.body;
    
    const docRef = db.collection("movimentacoes").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    const oldData = oldSnap.data();
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("movimentacoes").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe um Movimento para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLoja, item.idProduto, item.quantidade);
      }
    }
    // Deduzir estoque novo
    for (const item of itens) {
      await updateStock(idLoja, item.idProduto, -item.quantidade);
    }
    
    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      movimentoTotal: floatVal(MOVIMENTO_TOTAL),
      planos: floatVal(PLANOS),
      criacoes: floatVal(CRIACOES),
      acessorios: floatVal(ACESSORIOS),
      costuras: floatVal(COSTURAS),
      modaPraia: floatVal(MODA_PRAIA),
      visaCredito: floatVal(VISA_CREDITO),
      visaDebito: floatVal(VISA_DEBITO),
      masterCredito: floatVal(MASTER_CREDITO),
      masterDebito: floatVal(MASTER_DEBITO),
      amexCredito: floatVal(AMEX_CREDITO),
      hipercardCredito: floatVal(HIPERCARD_CREDITO),
      depositoDinheiro: floatVal(DEPOSITO_DINHEIRO),
      depositoCheque: floatVal(DEPOSITO_CHEQUE),
      qtdeBonesBordados: parseInt(QTDE_BONES_BORDADOS) || 0,
      qtdeBonesLisos: parseInt(QTDE_BONES_LISOS) || 0,
      despesas: DESPESAS || "",
      observacoes: OBSERVACOES || "",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/movimentacoes/deletar", async (req, res) => {
  try {
    await db.collection("movimentacoes").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 2. TROCAS
app.get("/trocas", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    
    // Busca as lojas e dados de usuário em paralelo
    const promises = [db.collection("loja").get()];
    if (username) {
      promises.push(db.collection("usuario").where("username", "==", username).limit(1).get());
    }
    const [lojasSnapshot, uSnap] = await Promise.all(promises);

    const lojaMap = {};
    lojasSnapshot.forEach(doc => { lojaMap[doc.id] = doc.data().nome; });
    
    let userLojas = null;
    if (username && uSnap && !uSnap.empty) {
      const uData = uSnap.docs[0].data();
      if (uData.perfil !== "ADMINISTRADOR" && uData.perfil !== "SUPERVISOR") {
        userLojas = uData.lojas || [];
      }
    }

    const lojaIdFiltro = resolveLojaIdFilter(LOJA, lojaMap);
    let query = db.collection("trocas")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
    }

    const snapshot = await query
      .orderBy("data", "desc")
      .limit(200)
      .get();

    // Coleta apenas os IDs de produtos realmente presentes nos resultados
    const produtoIds = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      const lojaNome = lojaMap[d.idLoja] || "";
      if (userLojas && !userLojas.includes(d.idLoja)) return;
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;
      if (d.idProdutoEntrada) produtoIds.push(d.idProdutoEntrada);
      if (d.idProdutoSaida) produtoIds.push(d.idProdutoSaida);
    });

    // Busca apenas os produtos necessários do lote de resultados
    const prodMap = {};
    if (produtoIds.length > 0) {
      const prodDocs = await buscarProdutosPorIds(produtoIds);
      prodDocs.forEach(doc => {
        prodMap[doc.id] = doc.data().codigo;
      });
    }

    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      const lojaNome = lojaMap[d.idLoja] || "";
      if (userLojas && !userLojas.includes(d.idLoja)) return;
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;

      list.push({
        ID: doc.id,
        DATA: d.data,
        LOJA: lojaNome,
        idLoja: d.idLoja,
        CODIGO_ORIGEM: prodMap[d.idProdutoEntrada] || "",
        QTDE_ORIGEM: d.quantidadeEntrada,
        CODIGO_DESTINO: prodMap[d.idProdutoSaida] || "",
        QTDE_DESTINO: d.quantidadeSaida
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.get("/trocas/:id", async (req, res) => {
  try {
    const doc = await db.collection("trocas").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    const prodEntradaDoc = await db.collection("produto").doc(d.idProdutoEntrada).get();
    const prodSaidaDoc = await db.collection("produto").doc(d.idProdutoSaida).get();
    
    res.json({
      id: doc.id,
      ...d,
      lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "",
      CODIGO_ORIGEM: prodEntradaDoc.exists ? prodEntradaDoc.data().codigo : "",
      CODIGO_DESTINO: prodSaidaDoc.exists ? prodSaidaDoc.data().codigo : ""
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/trocas/nova", async (req, res) => {
  try {
    const { DATA, LOJA, CODIGO_ORIGEM, QTDE_ORIGEM, CODIGO_DESTINO, QTDE_DESTINO, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    const peSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_ORIGEM).toUpperCase().trim()).limit(1).get();
    const psSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_DESTINO).toUpperCase().trim()).limit(1).get();
    if (peSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + CODIGO_ORIGEM } });
    if (psSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + CODIGO_DESTINO } });
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const docRef = await db.collection("trocas").add({
      data: formattedDate,
      idLoja,
      idProdutoEntrada: peSnap.docs[0].id,
      quantidadeEntrada: parseInt(QTDE_ORIGEM) || 0,
      idProdutoSaida: psSnap.docs[0].id,
      quantidadeSaida: parseInt(QTDE_DESTINO) || 0,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema"
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/trocas/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, CODIGO_ORIGEM, QTDE_ORIGEM, CODIGO_DESTINO, QTDE_DESTINO, username } = req.body;
    const docRef = db.collection("trocas").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Troca não encontrada" } });
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    const peSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_ORIGEM).toUpperCase().trim()).limit(1).get();
    const psSnap = await db.collection("produto").where("codigo", "==", String(CODIGO_DESTINO).toUpperCase().trim()).limit(1).get();
    if (peSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Entrou inexistente: " + CODIGO_ORIGEM } });
    if (psSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto Saiu inexistente: " + CODIGO_DESTINO } });
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    // updateTroca trigger on Firestore will automatically handle the stock updates!
    await docRef.update({
      data: formattedDate,
      idLoja,
      idProdutoEntrada: peSnap.docs[0].id,
      quantidadeEntrada: parseInt(QTDE_ORIGEM) || 0,
      idProdutoSaida: psSnap.docs[0].id,
      quantidadeSaida: parseInt(QTDE_DESTINO) || 0,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema"
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/trocas/deletar", async (req, res) => {
  try {
    await db.collection("trocas").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// Helper geral para coleções de subitens: Danificados, Entradas, Transferencias, Contagens, Previsoes
const handleCollectionList = async (collectionName, req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA, username } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    const lojasSnapshot = await db.collection("loja").get();
    const lojaMap = {};
    lojasSnapshot.forEach(doc => { lojaMap[doc.id] = doc.data().nome; });

    let userLojas = null;
    if (username) {
      const uSnap = await db.collection("usuario").where("username", "==", username).limit(1).get();
      if (!uSnap.empty) {
        const uData = uSnap.docs[0].data();
        if (uData.perfil !== "ADMINISTRADOR" && uData.perfil !== "SUPERVISOR") {
          userLojas = uData.lojas || [];
        }
      }
    }

    const lojaIdFiltro = resolveLojaIdFilter(LOJA, lojaMap);
    const lojaFieldFiltro = lojaIdFiltro && collectionName !== "previsoes"
      ? (collectionName === "transferencias" ? "idLojaOrigem" : "idLoja")
      : "";
    let query = db.collection(collectionName)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaFieldFiltro) {
      query = query.where(lojaFieldFiltro, "==", lojaIdFiltro);
    }

    const snapshot = await query
      .orderBy("data", "desc")
      .limit(200)
      .get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      let lojaNome = "";
      if (d.idLoja) {
        lojaNome = lojaMap[d.idLoja] || "";
      } else if (d.idLojaOrigem) {
        lojaNome = (lojaMap[d.idLojaOrigem] || "") + " -> " + (lojaMap[d.idLojaDestino] || "");
      }
      
      if (d.idLoja && userLojas && !userLojas.includes(d.idLoja)) return;
      if (d.idLojaOrigem && userLojas && !userLojas.includes(d.idLojaOrigem)) return;
      
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lojaNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA && d.idLojaOrigem !== LOJA) return;

      list.push({
        ID: doc.id,
        DATA: d.data,
        LOJA: lojaNome,
        idLoja: d.idLoja,
        idLojaOrigem: d.idLojaOrigem,
        idLojaDestino: d.idLojaDestino,
        itens: d.itens || []
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
};

// 3. DANIFICADOS
app.get("/danificados", (req, res) => handleCollectionList("danificados", req, res));

app.get("/danificados/:id", async (req, res) => {
  try {
    const doc = await db.collection("danificados").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/danificados/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("danificados").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("danificados").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/danificados/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("danificados").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Registro não encontrado" } });
    const oldData = oldSnap.data();
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("danificados").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe um registro para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo (adicionar de volta já que danificados retira)
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLoja, item.idProduto, item.quantidade);
      }
    }
    // Deduzir novo
    for (const item of itens) {
      await updateStock(idLoja, item.idProduto, -item.quantidade);
    }
    
    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/danificados/deletar", async (req, res) => {
  try {
    await db.collection("danificados").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 4. ENTRADAS
app.get("/entradas", (req, res) => handleCollectionList("entradas", req, res));

app.get("/entradas/:id", async (req, res) => {
  try {
    const doc = await db.collection("entradas").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/entradas/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("entradas").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("entradas").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/entradas/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("entradas").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Entrada não encontrada" } });
    const oldData = oldSnap.data();
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("entradas").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Entrada para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo (remover já que entrada adiciona)
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLoja, item.idProduto, -item.quantidade);
      }
    }
    // Adicionar novo
    for (const item of itens) {
      await updateStock(idLoja, item.idProduto, item.quantidade);
    }
    
    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/entradas/deletar", async (req, res) => {
  try {
    await db.collection("entradas").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 5. TRANSFERÊNCIAS
app.get("/transferencias", (req, res) => handleCollectionList("transferencias", req, res));

app.get("/transferencias/:id", async (req, res) => {
  try {
    const doc = await db.collection("transferencias").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaOrig = await db.collection("loja").doc(d.idLojaOrigem).get();
    const lojaDest = await db.collection("loja").doc(d.idLojaDestino).get();
    res.json({
      id: doc.id,
      ...d,
      lojaOrigemNome: lojaOrig.exists ? lojaOrig.data().nome : "",
      lojaDestinoNome: lojaDest.exists ? lojaDest.data().nome : ""
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/transferencias/nova", async (req, res) => {
  try {
    const { DATA, LOJA_ORIGEM, LOJA_DESTINO, codigo, quantidade, username } = req.body;
    const loSnap = await db.collection("loja").where("nome", "==", LOJA_ORIGEM).limit(1).get();
    const ldSnap = await db.collection("loja").where("nome", "==", LOJA_DESTINO).limit(1).get();
    if (loSnap.empty || ldSnap.empty) return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    
    const idLojaOrigem = loSnap.docs[0].id;
    const idLojaDestino = ldSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("transferencias").where("idLojaOrigem", "==", idLojaOrigem).where("idLojaDestino", "==", idLojaDestino).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("transferencias").add({
      data: formattedDate,
      idLojaOrigem,
      idLojaDestino,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/transferencias/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA_ORIGEM, LOJA_DESTINO, codigo, quantidade, username } = req.body;
    const docRef = db.collection("transferencias").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Transferência não encontrada" } });
    const oldData = oldSnap.data();
    
    const loSnap = await db.collection("loja").where("nome", "==", LOJA_ORIGEM).limit(1).get();
    const ldSnap = await db.collection("loja").where("nome", "==", LOJA_DESTINO).limit(1).get();
    if (loSnap.empty || ldSnap.empty) return res.json({ success: false, errors: { reason: "Loja origem ou destino inválida." } });
    
    const idLojaOrigem = loSnap.docs[0].id;
    const idLojaDestino = ldSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("transferencias").where("idLojaOrigem", "==", idLojaOrigem).where("idLojaDestino", "==", idLojaDestino).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Transferência para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Reverter estoque antigo (adicionar à origem antiga, remover do destino antigo)
    if (oldData.itens) {
      for (const item of oldData.itens) {
        await updateStock(oldData.idLojaOrigem, item.idProduto, item.quantidade);
        await updateStock(oldData.idLojaDestino, item.idProduto, -item.quantidade);
      }
    }
    // Aplicar novo estoque (remover da origem, adicionar ao destino)
    for (const item of itens) {
      await updateStock(idLojaOrigem, item.idProduto, -item.quantidade);
      await updateStock(idLojaDestino, item.idProduto, item.quantidade);
    }
    
    await docRef.update({
      data: formattedDate,
      idLojaOrigem,
      idLojaDestino,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/transferencias/deletar", async (req, res) => {
  try {
    await db.collection("transferencias").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 6. CONTAGENS
app.get("/contagens", (req, res) => handleCollectionList("contagens", req, res));

app.get("/contagens/:id", async (req, res) => {
  try {
    const doc = await db.collection("contagens").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    const d = doc.data();
    const lojaDoc = await db.collection("loja").doc(d.idLoja).get();
    res.json({ id: doc.id, ...d, lojaNome: lojaDoc.exists ? lojaDoc.data().nome : "" });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/contagens/nova", async (req, res) => {
  try {
    const { DATA, LOJA, codigo, quantidade, username } = req.body;
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("contagens").where("idLoja", "==", idLoja).where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("contagens").add({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/contagens/editar", async (req, res) => {
  try {
    const { id, DATA, LOJA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("contagens").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Contagem não encontrada" } });
    
    const lojaSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
    if (lojaSnap.empty) return res.json({ success: false, errors: { reason: "Loja inválida." } });
    const idLoja = lojaSnap.docs[0].id;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("contagens").where("idLoja", "==", idLoja).where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Contagem para esta loja com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    // Para Contagem, edit define stock absoluto.
    for (const item of itens) {
      await setStockAbsolute(idLoja, item.idProduto, item.quantidade);
    }
    
    await docRef.update({
      data: formattedDate,
      idLoja,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/contagens/deletar", async (req, res) => {
  try {
    await db.collection("contagens").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// 7. PREVISÕES
app.get("/previsoes", (req, res) => handleCollectionList("previsoes", req, res));

app.get("/previsoes/:id", async (req, res) => {
  try {
    const doc = await db.collection("previsoes").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).send("Não encontrado");
    res.json({ id: doc.id, ...doc.data() });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

app.post("/previsoes/nova", async (req, res) => {
  try {
    const { DATA, codigo, quantidade, username } = req.body;
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("previsoes").where("data", "==", formattedDate).limit(1).get();
    if (!dupCheck.empty) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        
        // Validar se produto já tem previsão cadastrada (opcional, mas no PHP fazia)
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    const docRef = await db.collection("previsoes").add({
      data: formattedDate,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/previsoes/editar", async (req, res) => {
  try {
    const { id, DATA, codigo, quantidade, username } = req.body;
    const docRef = db.collection("previsoes").doc(id);
    const oldSnap = await docRef.get();
    if (!oldSnap.exists) return res.json({ success: false, errors: { reason: "Previsão não encontrada" } });
    
    let formattedDate = DATA;
    if (DATA.includes("/")) {
      const parts = DATA.split("/");
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else if (DATA.includes("T")) {
      formattedDate = DATA.split("T")[0];
    }
    
    const dupCheck = await db.collection("previsoes").where("data", "==", formattedDate).get();
    let duplicado = false;
    dupCheck.forEach(d => { if (d.id !== id) duplicado = true; });
    if (duplicado) return res.json({ success: false, errors: { reason: "Já existe uma Previsão com esta data!" } });
    
    const itens = [];
    if (codigo) {
      const cods = Array.isArray(codigo) ? codigo : [codigo];
      const qts = Array.isArray(quantidade) ? quantidade : [quantidade];
      for (let i = 0; i < cods.length; i++) {
        const c = String(cods[i]).toUpperCase().trim();
        if (!c) continue;
        const prodSnap = await db.collection("produto").where("codigo", "==", c).limit(1).get();
        if (prodSnap.empty) return res.json({ success: false, errors: { reason: "Código de Produto inexistente: " + c } });
        itens.push({ idProduto: prodSnap.docs[0].id, codigo: c, quantidade: parseInt(qts[i]) || 0 });
      }
    }
    
    await docRef.update({
      data: formattedDate,
      dataAtualizacao: new Date().toISOString().split('T')[0],
      usuario: username || "sistema",
      itens
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

app.post("/previsoes/deletar", async (req, res) => {
  try {
    await db.collection("previsoes").doc(req.body.id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// --- ENDPOINTS DE RELATÓRIOS ---

const RELATORIOS_MAPEAMENTOS_CACHE_TTL_MS = 5 * 60 * 1000;
let relatoriosMapeamentosCache = null;
let relatoriosMapeamentosCacheExpiresAt = 0;

function cloneMapeamentosRelatorios(mapeamentos) {
  return {
    catMap: { ...mapeamentos.catMap },
    fornMap: { ...mapeamentos.fornMap },
    fornOrdem: { ...mapeamentos.fornOrdem },
    lojasList: mapeamentos.lojasList.map(l => ({ ...l })),
    lojaMap: { ...mapeamentos.lojaMap }
  };
}

// helper para resolver nomes de categorias e fornecedores
async function getMapeamentosRelatorios() {
  const now = Date.now();
  if (relatoriosMapeamentosCache && relatoriosMapeamentosCacheExpiresAt > now) {
    return cloneMapeamentosRelatorios(relatoriosMapeamentosCache);
  }

  const cats = await db.collection("categoria").get();
  const catMap = {};
  cats.forEach(d => { catMap[d.id] = d.data().nome; });

  const forns = await db.collection("fornecedor").get();
  const fornMap = {};
  const fornOrdem = {};
  forns.forEach(d => {
    fornMap[d.id] = d.data().nome;
    fornOrdem[d.id] = d.data().ordem || 0;
  });

  const lojas = await db.collection("loja").orderBy("nome").get();
  const lojasList = [];
  const lojaMap = {};
  lojas.forEach(d => {
    lojasList.push({ id: d.id, nome: d.data().nome });
    lojaMap[d.id] = d.data().nome;
  });

  relatoriosMapeamentosCache = { catMap, fornMap, fornOrdem, lojasList, lojaMap };
  relatoriosMapeamentosCacheExpiresAt = now + RELATORIOS_MAPEAMENTOS_CACHE_TTL_MS;

  return cloneMapeamentosRelatorios(relatoriosMapeamentosCache);
}

function normalizeFiltroId(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function textoContem(valor, filtro) {
  if (!filtro) return true;
  return String(valor || "").toLowerCase().includes(String(filtro).toLowerCase());
}

function formatDateOnly(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateFilter(value) {
  if (!value) return "";
  const dateValue = String(value);
  return dateValue.includes("/") ? dateValue.split("/").reverse().join("-") : dateValue.split("T")[0];
}

function resolveDateRange(dataInicial, dataFinal) {
  const dataFinalPadrao = new Date();
  const dataInicialPadrao = new Date();
  dataInicialPadrao.setDate(dataInicialPadrao.getDate() - 30);
  return {
    dataIStr: parseDateFilter(dataInicial) || formatDateOnly(dataInicialPadrao),
    dataFStr: parseDateFilter(dataFinal) || formatDateOnly(dataFinalPadrao)
  };
}

function resolveLojaIdFilter(loja, lojaMap) {
  const lojaId = normalizeFiltroId(loja);
  return lojaId && lojaMap[lojaId] ? lojaId : "";
}

function filtrarProdutoPorCadastro(query, filtros) {
  if (filtros.categoriaId) {
    query = query.where("idCategoria", "==", filtros.categoriaId);
  }
  if (filtros.fornecedorId) {
    query = query.where("idFornecedor", "==", filtros.fornecedorId);
  }
  if (filtros.ativo !== undefined) {
    query = query.where("ativo", "==", filtros.ativo);
  }
  return query;
}

async function buscarEstoquesPorProdutos(produtoIds) {
  if (produtoIds.length === 0) return [];

  const docs = [];
  for (let i = 0; i < produtoIds.length; i += 30) {
    const chunk = produtoIds.slice(i, i + 30);
    const snap = await db.collection("estoques")
      .where("idProduto", "in", chunk)
      .get();
    docs.push(...snap.docs);
  }
  return docs;
}

async function buscarProdutosPorIds(produtoIds) {
  const ids = [...new Set(produtoIds.filter(Boolean))];
  if (ids.length === 0) return [];

  const docs = [];
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    const snap = await db.collection("produto")
      .where(admin.firestore.FieldPath.documentId(), "in", chunk)
      .get();
    docs.push(...snap.docs);
  }
  return docs;
}

// 8.1. Relatório de Estoque Geral
app.post("/relatorios/estoque-geral", async (req, res) => {
  try {
    const { CODIGO, DESCRICAO, CATEGORIA, CATEGORIA_ID, FORNECEDOR, FORNECEDOR_ID, ATIVO, PERIODO } = req.body;
    const { catMap, fornMap, fornOrdem, lojasList } = await getMapeamentosRelatorios();
    const categoriaId = normalizeFiltroId(CATEGORIA_ID);
    const fornecedorId = normalizeFiltroId(FORNECEDOR_ID);

    let produtosQuery = db.collection("produto");
    produtosQuery = filtrarProdutoPorCadastro(produtosQuery, {
      categoriaId,
      fornecedorId,
      ativo: ATIVO ? ATIVO === "Sim" : true
    });

    const prodSnap = await produtosQuery.get();
    let produtos = [];
    prodSnap.forEach(d => {
      const p = d.data();
      const catNome = catMap[p.idCategoria] || "";
      const fornNome = fornMap[p.idFornecedor] || "";
      const ativoSimNao = p.ativo ? "Sim" : "Não";

      if (!textoContem(p.codigo, CODIGO)) return;
      if (!textoContem(p.descricao, DESCRICAO)) return;
      if (!categoriaId && !textoContem(catNome, CATEGORIA)) return;
      if (!fornecedorId && !textoContem(fornNome, FORNECEDOR)) return;
      if (ATIVO && ativoSimNao !== ATIVO) return;
      if (!ATIVO && !p.ativo) return; // por padrão no PHP mostra apenas os ativos se não filtrado

      produtos.push({
        id: d.id,
        codigo: p.codigo,
        descricao: p.descricao,
        valorCusto: p.valorCusto || 0,
        valorVenda: p.valorVenda || 0,
        categoria: catNome,
        fornecedor: fornNome,
        ordemFornecedor: fornOrdem[p.idFornecedor] || 999
      });
    });

    // Buscar estoque apenas dos produtos filtrados
    const estoqueDocs = await buscarEstoquesPorProdutos(produtos.map(p => p.id));
    const estoqueMap = {}; // { idProduto: { idLoja: quantidade } }
    estoqueDocs.forEach(d => {
      const e = d.data();
      if (!estoqueMap[e.idProduto]) estoqueMap[e.idProduto] = {};
      estoqueMap[e.idProduto][e.idLoja] = e.quantidade || 0;
    });

    // Calcular vendas no período (opcional)
    const vendasPeriodoMap = {};
    if (PERIODO) {
      const meses = parseInt(PERIODO) || 3;
      const dataF = new Date();
      const dataI = new Date();
      dataI.setMonth(dataI.getMonth() - meses);
      const dataIStr = dataI.toISOString().split('T')[0];
      const dataFStr = dataF.toISOString().split('T')[0];

      const movsSnap = await db.collection("movimentacoes")
        .where("data", ">=", dataIStr)
        .where("data", "<=", dataFStr)
        .get();

      movsSnap.forEach(doc => {
        const m = doc.data();
        if (m.itens) {
          m.itens.forEach(it => {
            vendasPeriodoMap[it.idProduto] = (vendasPeriodoMap[it.idProduto] || 0) + (it.quantidade || 0);
          });
        }
      });
    }

    // Montar resultado final
    const results = produtos.map(p => {
      const lojaEstoque = {};
      let totalEstoque = 0;
      lojasList.forEach(l => {
        const qtd = (estoqueMap[p.id] && estoqueMap[p.id][l.id]) || 0;
        lojaEstoque[l.nome] = qtd;
        totalEstoque += qtd;
      });

      return {
        ...p,
        lojas: lojaEstoque,
        total: totalEstoque,
        vendasPeriodo: vendasPeriodoMap[p.id] || 0
      };
    });

    // Ordenar por fornecedor e código
    results.sort((a, b) => {
      if (a.ordemFornecedor !== b.ordemFornecedor) return a.ordemFornecedor - b.ordemFornecedor;
      return a.codigo.localeCompare(b.codigo);
    });

    res.json({ lojas: lojasList, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// Helper geral para processar itens acumulados por produto em relatórios
const processAcumuladoPorProduto = async (collectionName, req, res) => {
  try {
    const { CODIGO, FORNECEDOR, FORNECEDOR_ID, CATEGORIA, CATEGORIA_ID, DATA_INICIAL, DATA_FINAL, LOJA } = req.body;
    const { catMap, fornMap, fornOrdem, lojasList, lojaMap } = await getMapeamentosRelatorios();
    const categoriaId = normalizeFiltroId(CATEGORIA_ID);
    const fornecedorId = normalizeFiltroId(FORNECEDOR_ID);
    const lojaIdFiltro = resolveLojaIdFilter(LOJA, lojaMap);

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    let query = db.collection(collectionName)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
    }

    const snap = await query.get();

    const acumulado = {}; // { idProduto: { idLoja: quantidade } }
    snap.forEach(doc => {
      const d = doc.data();
      const lNome = lojaMap[d.idLoja] || "";
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;

      if (d.itens) {
        d.itens.forEach(it => {
          if (!acumulado[it.idProduto]) acumulado[it.idProduto] = {};
          acumulado[it.idProduto][d.idLoja] = (acumulado[it.idProduto][d.idLoja] || 0) + (it.quantidade || 0);
        });
      }
    });

    const prodDocs = await buscarProdutosPorIds(Object.keys(acumulado));
    const results = [];
    prodDocs.forEach(d => {
      const p = d.data();
      if (!acumulado[d.id]) return; // só produtos que tiveram movimentação no período

      const catNome = catMap[p.idCategoria] || "";
      const fornNome = fornMap[p.idFornecedor] || "";

      if (categoriaId && p.idCategoria !== categoriaId) return;
      if (fornecedorId && p.idFornecedor !== fornecedorId) return;
      if (!textoContem(p.codigo, CODIGO)) return;
      if (!fornecedorId && !textoContem(fornNome, FORNECEDOR)) return;
      if (!categoriaId && !textoContem(catNome, CATEGORIA)) return;

      const lojaValores = {};
      let total = 0;
      lojasList.forEach(l => {
        const val = acumulado[d.id][l.id] || 0;
        lojaValores[l.nome] = val;
        total += val;
      });

      if (total === 0) return;

      results.push({
        id: d.id,
        codigo: p.codigo,
        descricao: p.descricao,
        fornecedor: fornNome,
        ordemFornecedor: fornOrdem[p.idFornecedor] || 999,
        valorCusto: p.valorCusto || 0,
        valorVenda: p.valorVenda || 0,
        lojas: lojaValores,
        total
      });
    });

    results.sort((a, b) => {
      if (a.ordemFornecedor !== b.ordemFornecedor) return a.ordemFornecedor - b.ordemFornecedor;
      return a.codigo.localeCompare(b.codigo);
    });

    res.json({ lojas: lojasList, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
};

// 8.2. Relatório de Movimentos (Vendas)
app.post("/relatorios/movimentos", (req, res) => processAcumuladoPorProduto("movimentacoes", req, res));

// 8.3. Relatório de Entradas
app.post("/relatorios/entradas", (req, res) => processAcumuladoPorProduto("entradas", req, res));

// 8.4. Relatório de Danificados
app.post("/relatorios/danificados", (req, res) => processAcumuladoPorProduto("danificados", req, res));

// 8.5. Relatório de Contagens
app.post("/relatorios/contagens", (req, res) => processAcumuladoPorProduto("contagens", req, res));

// 8.6. Relatório de Transferências
app.post("/relatorios/transferencias", async (req, res) => {
  try {
    const { CODIGO, FORNECEDOR, FORNECEDOR_ID, CATEGORIA, CATEGORIA_ID, DATA_INICIAL, DATA_FINAL, LOJA_ORIGEM, LOJA_DESTINO } = req.body;
    const { catMap, fornMap, fornOrdem, lojaMap } = await getMapeamentosRelatorios();
    const categoriaId = normalizeFiltroId(CATEGORIA_ID);
    const fornecedorId = normalizeFiltroId(FORNECEDOR_ID);
    const lojaOrigemIdFiltro = resolveLojaIdFilter(LOJA_ORIGEM, lojaMap);
    const lojaDestinoIdFiltro = resolveLojaIdFilter(LOJA_DESTINO, lojaMap);

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    let query = db.collection("transferencias")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);
    if (lojaOrigemIdFiltro) {
      query = query.where("idLojaOrigem", "==", lojaOrigemIdFiltro);
    }
    if (lojaDestinoIdFiltro) {
      query = query.where("idLojaDestino", "==", lojaDestinoIdFiltro);
    }

    const snap = await query.get();

    // Busca apenas os produtos envolvidos nas transferências filtradas.
    const transferenciasFiltradas = [];
    const produtoIds = [];
    for (const doc of snap.docs) {
      const d = doc.data();
      const lOrig = lojaMap[d.idLojaOrigem] || "";
      const lDest = lojaMap[d.idLojaDestino] || "";

      if (!lojaOrigemIdFiltro && LOJA_ORIGEM && LOJA_ORIGEM !== "" && lOrig.toLowerCase() !== LOJA_ORIGEM.toLowerCase() && d.idLojaOrigem !== LOJA_ORIGEM) continue;
      if (!lojaDestinoIdFiltro && LOJA_DESTINO && LOJA_DESTINO !== "" && lDest.toLowerCase() !== LOJA_DESTINO.toLowerCase() && d.idLojaDestino !== LOJA_DESTINO) continue;

      if (d.itens) {
        transferenciasFiltradas.push({ d, lOrig, lDest });
        d.itens.forEach(it => produtoIds.push(it.idProduto));
      }
    }

    const prodDocs = await buscarProdutosPorIds(produtoIds);
    const prodMap = {};
    prodDocs.forEach(d => {
      prodMap[d.id] = d.data();
    });

    const list = [];
    for (const transferencia of transferenciasFiltradas) {
      const { d, lOrig, lDest } = transferencia;
      for (const it of d.itens) {
        const p = prodMap[it.idProduto];
        if (!p) continue;

        const catNome = catMap[p.idCategoria] || "";
        const fornNome = fornMap[p.idFornecedor] || "";

        if (categoriaId && p.idCategoria !== categoriaId) continue;
        if (fornecedorId && p.idFornecedor !== fornecedorId) continue;
        if (!textoContem(p.codigo, CODIGO)) continue;
        if (!fornecedorId && !textoContem(fornNome, FORNECEDOR)) continue;
        if (!categoriaId && !textoContem(catNome, CATEGORIA)) continue;

        list.push({
          data: d.data,
          origem: lOrig,
          destino: lDest,
          codigo: p.codigo,
          descricao: p.descricao,
          quantidade: it.quantidade || 0,
          custo: p.valorCusto || 0,
          venda: p.valorVenda || 0,
          fornecedor: fornNome,
          ordemFornecedor: fornOrdem[p.idFornecedor] || 999
        });
      }
    }

    list.sort((a, b) => {
      if (a.data !== b.data) return a.data.localeCompare(b.data);
      if (a.ordemFornecedor !== b.ordemFornecedor) return a.ordemFornecedor - b.ordemFornecedor;
      return a.codigo.localeCompare(b.codigo);
    });

    res.json({ results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// Helper para obter resumo financeiro/quantidade diário agrupado por loja
const obterResumoFinanceiro = async (DATA_INICIAL, DATA_FINAL) => {
  const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

  const snap = await db.collection("movimentacoes")
    .where("data", ">=", dataIStr)
    .where("data", "<=", dataFStr)
    .get();

  const financeiro = {}; // { data: { idLoja: { movimentoTotal, etc } } }
  snap.forEach(doc => {
    const d = doc.data();
    if (!financeiro[d.data]) financeiro[d.data] = {};
    financeiro[d.data][d.idLoja] = {
      movimentoTotal: d.movimentoTotal || 0,
      planos: d.planos || 0,
      criacoes: d.criacoes || 0,
      acessorios: d.acessorios || 0,
      costuras: d.costuras || 0,
      modaPraia: d.modaPraia || 0,
      visaCredito: d.visaCredito || 0,
      visaDebito: d.visaDebito || 0,
      masterCredito: d.masterCredito || 0,
      masterDebito: d.masterDebito || 0,
      amexCredito: d.amexCredito || 0,
      hipercardCredito: d.hipercardCredito || 0,
      depositoDinheiro: d.depositoDinheiro || 0,
      depositoCheque: d.depositoCheque || 0,
      qtdeBonesBordados: d.qtdeBonesBordados || 0,
      qtdeBonesLisos: d.qtdeBonesLisos || 0
    };
  });
  return financeiro;
};

// 8.7. Relatório de Resumo Mensal
app.post("/relatorios/resumo-mensal", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL } = req.body;
    const { lojasList } = await getMapeamentosRelatorios();
    const financeiro = await obterResumoFinanceiro(DATA_INICIAL, DATA_FINAL);

    // Listar datas ordenadas
    const datas = Object.keys(financeiro).sort();
    const results = [];
    datas.forEach(d => {
      const row = { data: d, lojas: {} };
      lojasList.forEach(l => {
        row.lojas[l.nome] = financeiro[d][l.id] || {
          movimentoTotal: 0, plans: 0, criacoes: 0, acessorios: 0, costuras: 0, modaPraia: 0,
          qtdeBonesBordados: 0, qtdeBonesLisos: 0
        };
      });
      results.push(row);
    });

    res.json({ lojas: lojasList, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.8. Relatório de Resumo Mensal por Loja
app.post("/relatorios/resumo-mensal-loja", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA } = req.body;
    const { lojaMap } = await getMapeamentosRelatorios();
    
    let idLoja = LOJA;
    // Se LOJA for nome amigável, resolve
    if (LOJA && !lojaMap[LOJA]) {
      const lSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
      if (!lSnap.empty) idLoja = lSnap.docs[0].id;
    }

    if (!idLoja) return res.json({ success: false, errors: { reason: "Selecione uma loja." } });

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    // Consulta otimizada utilizando filtro de data no banco via índice composto
    const snap = await db.collection("movimentacoes")
      .where("idLoja", "==", idLoja)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr)
      .get();

    const results = [];
    snap.forEach(doc => {
      const d = doc.data();
      const dataDoc = d.data || "";
      results.push({
        data: dataDoc,
        movimentoTotal: d.movimentoTotal || 0,
        planos: d.planos || 0,
        criacoes: d.criacoes || 0,
        acessorios: d.acessorios || 0,
        costuras: d.costuras || 0,
        modaPraia: d.modaPraia || 0,
        qtdeBonesBordados: d.qtdeBonesBordados || 0,
        qtdeBonesLisos: d.qtdeBonesLisos || 0,
        depositoDinheiro: d.depositoDinheiro || 0,
        depositoCheque: d.depositoCheque || 0,
        observacoes: d.observacoes || ""
      });
    });

    results.sort((a, b) => (a.data || "").localeCompare(b.data || ""));
    res.json({ lojaNome: lojaMap[idLoja] || "", results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.9. Relatório de Cartões
app.post("/relatorios/cartoes", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL } = req.body;
    const { lojasList } = await getMapeamentosRelatorios();
    const financeiro = await obterResumoFinanceiro(DATA_INICIAL, DATA_FINAL);

    const datas = Object.keys(financeiro).sort();
    const results = [];
    datas.forEach(d => {
      const row = { data: d, lojas: {} };
      lojasList.forEach(l => {
        row.lojas[l.nome] = financeiro[d][l.id] || {
          visaCredito: 0, visaDebito: 0, masterCredito: 0, masterDebito: 0, amexCredito: 0, hipercardCredito: 0
        };
      });
      results.push(row);
    });

    res.json({ lojas: lojasList, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.10. Relatório de Cartões por Loja
app.post("/relatorios/cartoes-loja", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA } = req.body;
    const { lojaMap } = await getMapeamentosRelatorios();

    let idLoja = LOJA;
    if (LOJA && !lojaMap[LOJA]) {
      const lSnap = await db.collection("loja").where("nome", "==", LOJA).limit(1).get();
      if (!lSnap.empty) idLoja = lSnap.docs[0].id;
    }

    if (!idLoja) return res.json({ success: false, errors: { reason: "Selecione uma loja." } });

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    const snap = await db.collection("movimentacoes")
      .where("idLoja", "==", idLoja)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr)
      .get();

    const results = [];
    snap.forEach(doc => {
      const d = doc.data();
      results.push({
        data: d.data,
        visaCredito: d.visaCredito || 0,
        visaDebito: d.visaDebito || 0,
        masterCredito: d.masterCredito || 0,
        masterDebito: d.masterDebito || 0,
        amexCredito: d.amexCredito || 0,
        hipercardCredito: d.hipercardCredito || 0,
        total: (d.visaCredito || 0) + (d.visaDebito || 0) + (d.masterCredito || 0) + (d.masterDebito || 0) + (d.amexCredito || 0) + (d.hipercardCredito || 0)
      });
    });

    results.sort((a, b) => a.data.localeCompare(b.data));
    res.json({ lojaNome: lojaMap[idLoja] || "", results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// Alterar Senha
app.post("/usuarios/alterar-senha", async (req, res) => {
  const { username, currentPassword, newPassword } = req.body;
  if (!username || !currentPassword || !newPassword) {
    return res.json({ success: false, errors: { reason: "Todos os campos são obrigatórios." } });
  }
  try {
    const snapshot = await db.collection("usuario")
      .where("username", "==", username)
      .where("password", "==", currentPassword)
      .limit(1)
      .get();
    
    if (snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Senha atual incorreta." } });
    }
    
    const docId = snapshot.docs[0].id;
    await db.collection("usuario").doc(docId).update({ password: newPassword });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// Histórico de Acessos
app.get("/usuarios/acessos", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    let query = db.collection("usuario_acesso");

    query = query
      .where("data", ">=", dataIStr + "T00:00:00")
      .where("data", "<=", dataFStr + "T23:59:59");

    const snapshot = await query.orderBy("data", "desc").limit(300).get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        USERNAME: d.username || d.USERNAME || "",
        DATA: d.data || d.DATA || "",
        SISTEMA: d.sistema || d.SISTEMA || "",
        IP: d.ip || d.IP || ""
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

exports.api = functions.https.onRequest(app);
