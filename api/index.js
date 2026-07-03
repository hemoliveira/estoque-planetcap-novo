if (process.env.NODE_ENV !== "production") {
  require("dotenv").config();
}

const express = require("express");
const cors = require("cors");
const { validateAuthToken } = require("./_lib/auth");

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

const categoriaRouter = require("./_lib/categoria");
const fornecedorRouter = require("./_lib/fornecedor");
const lojaRouter = require("./_lib/loja");
const produtoRouter = require("./_lib/produto");
const usuarioRouter = require("./_lib/usuario");
const movimentoRouter = require("./_lib/movimento");
const trocaRouter = require("./_lib/troca");
const entradaRouter = require("./_lib/entrada");
const danificadoRouter = require("./_lib/danificado");
const contagemRouter = require("./_lib/contagem");
const relatoriosRouter = require("./_lib/relatorios");

const app = express();
app.set("trust proxy", true);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Remove o prefixo /api enviado pelo rewrite do Vercel
app.use((req, res, next) => {
  if (req.url.startsWith("/api")) {
    req.url = req.url.slice(4) || "/";
    if (!req.url.startsWith("/")) {
      req.url = "/" + req.url;
    }
  }
  next();
});

// Rotas públicas de autenticação ficam fora deste bloqueio.
app.use(async (req, res, next) => {
  if (
    req.method === "OPTIONS" ||
    req.path === "/login" ||
    req.path === "/logout" ||
    req.path === "/session/validate"
  ) {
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

module.exports = app;
