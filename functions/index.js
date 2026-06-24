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

// Importação de Helpers e Módulos de Rotas (após inicialização do Firebase Admin)
const { updateStock, setStockAbsolute } = require("./api/helpers");

const categoriaRouter = require("./api/categoria");
const fornecedorRouter = require("./api/fornecedor");
const lojaRouter = require("./api/loja");
const produtoRouter = require("./api/produto");
const usuarioRouter = require("./api/usuario");
const movimentoRouter = require("./api/movimento");
const relatoriosRouter = require("./api/relatorios");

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

// Acoplamento de rotas modularizadas
app.use("/", usuarioRouter);
app.use("/categorias", categoriaRouter);
app.use("/fornecedores", fornecedorRouter);
app.use("/lojas", lojaRouter);
app.use("/produtos", produtoRouter);
app.use("/", movimentoRouter);
app.use("/relatorios", relatoriosRouter);

exports.api = functions.https.onRequest(app);
