const { onRequest } = require("firebase-functions/v2/https");
const express = require("express");
const cors = require("cors");
const { validateAuthToken } = require("./api/auth");

const REGION = "southamerica-east1";

function getCookieFromHeader(header, name) {
  if (!header) return null;
  const prefix = `${name}=`;
  const cookie = String(header).split("; ").find(item => item.startsWith(prefix));
  if (!cookie) return null;

  try {
    return decodeURIComponent(cookie.substring(prefix.length));
  } catch (e) {
    return null;
  }
}

const categoriaRouter = require("./api/categoria");
const fornecedorRouter = require("./api/fornecedor");
const lojaRouter = require("./api/loja");
const produtoRouter = require("./api/produto");
const usuarioRouter = require("./api/usuario");
const movimentoRouter = require("./api/movimento");
const trocaRouter = require("./api/troca");
const entradaRouter = require("./api/entrada");
const danificadoRouter = require("./api/danificado");
const contagemRouter = require("./api/contagem");
const relatoriosRouter = require("./api/relatorios");

const app = express();
app.set("trust proxy", true);
app.use(cors({ origin: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Remove o prefixo /api enviado pelo Firebase Hosting ou emulador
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

// Rotas públicas de autenticação ficam fora deste bloqueio.
app.use(async (req, res, next) => {
  if (req.method === "OPTIONS" || req.path === "/login" || req.path === "/logout" || req.path === "/session/validate") {
    return next();
  }

  try {
    const token = getCookieFromHeader(req.headers.cookie, "auth_token");
    const user = await validateAuthToken(token);
    if (!user) {
      return res.status(401).json({ success: false, errors: { reason: "Sessão inválida ou expirada." } });
    }
    req.user = user;
    next();
  } catch (error) {
    console.error("Erro ao validar autenticação:", error);
    res.status(500).json({ success: false, errors: { reason: "Erro interno ao validar autenticação." } });
  }
});
app.use("/", usuarioRouter);
app.use("/categorias", categoriaRouter);
app.use("/fornecedores", fornecedorRouter);
app.use("/lojas", lojaRouter);
app.use("/produtos", produtoRouter);
app.use("/", movimentoRouter);
app.use("/", trocaRouter);
app.use("/", entradaRouter);
app.use("/", danificadoRouter);
app.use("/", contagemRouter);
app.use("/relatorios", relatoriosRouter);

exports.api = onRequest({ region: REGION, timeoutSeconds: 60 }, app);
