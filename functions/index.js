const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const REGION = "southamerica-east1";

if (process.env.FUNCTIONS_EMULATOR === "true") {
  const keyPath = path.join(__dirname, "..", "estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
  if (fs.existsSync(keyPath)) {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;
  }
}

admin.initializeApp();

const categoriaRouter = require("./api/categoria");
const fornecedorRouter = require("./api/fornecedor");
const lojaRouter = require("./api/loja");
const produtoRouter = require("./api/produto");
const usuarioRouter = require("./api/usuario");
const movimentoRouter = require("./api/movimento");
const relatoriosRouter = require("./api/relatorios");

// --- API Express para endpoints backend do ExtJS ---

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Middleware para remover o prefixo /api enviado pelo Firebase Hosting ou emulador
app.use((req, res, next) => {
  const apiIndex = req.url.indexOf('/api');
  if (apiIndex !== -1) {
    req.url = req.url.substring(apiIndex + 4);
    if (!req.url.startsWith('/')) {
      req.url = '/' + req.url;
    }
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

exports.api = onRequest({ region: REGION, timeoutSeconds: 60 }, app);
