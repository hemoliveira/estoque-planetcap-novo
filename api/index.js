if (process.env.NODE_ENV !== "production") {
  require("dotenv").config();
}

const express = require("express");
const cors = require("cors");
const { validateAuthToken } = require("./_lib/auth");
const { rotaPermitida } = require("./_lib/permissoes");
const { logger, logRouteError } = require("./_lib/logger");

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

// Log técnico de cada requisição (método, rota, usuário, status, duração).
// Registrado no "finish" para já incluir req.user (setado pelo middleware de
// auth abaixo) e o status code final da resposta.
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    logger.info(
      {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - start,
        user: req.user?.username || null
      },
      "request"
    );
  });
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
    if (!rotaPermitida(user, req.method, req.path)) {
      return res.status(403).json({ success: false, errors: { reason: "Acesso não permitido para o seu perfil." } });
    }
    next();
  } catch (error) {
    await logRouteError(req, error);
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

// Rede de segurança: captura o que escapar dos try/catch de cada rota
// (erro síncrono, next(err) explícito, etc.) para nunca falhar sem log.
app.use(async (err, req, res, next) => {
  await logRouteError(req, err);
  if (res.headersSent) return next(err);
  res.status(500).json({ success: false, errors: { reason: "Erro interno no servidor." } });
});

module.exports = app;
