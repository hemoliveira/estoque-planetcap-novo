const { onRequest } = require("firebase-functions/v2/https");
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const { sql } = require("./db");

const REGION = "southamerica-east1";
let authSchemaReady = false;

async function ensureAuthSchema() {
  if (authSchemaReady) return;
  await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS session_version INTEGER DEFAULT 0`;
  authSchemaReady = true;
}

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

function base64UrlDecode(value) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function signAuthPayload(payload, passwordHash) {
  return crypto.createHmac("sha256", passwordHash).update(payload).digest("base64url");
}

async function validateAuthToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  let data;
  try {
    data = JSON.parse(base64UrlDecode(payload));
  } catch (e) {
    return null;
  }

  if (!data.username || !data.exp || Date.now() > Number(data.exp)) return null;
  if (!Number.isInteger(data.sv)) return null;

  await ensureAuthSchema();

  const rows = await sql`
    SELECT username, password, perfil, session_version FROM usuarios
    WHERE username = ${data.username} LIMIT 1
  `;
  if (rows.length === 0) return null;

  const user = rows[0];
  const expected = signAuthPayload(payload, user.password || "");
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== actualBuffer.length || !crypto.timingSafeEqual(expectedBuffer, actualBuffer)) return null;
  if (Number(user.session_version || 0) !== data.sv) return null;

  return { username: user.username, perfil: user.perfil };
}

const categoriaRouter = require("./api/categoria");
const fornecedorRouter = require("./api/fornecedor");
const lojaRouter = require("./api/loja");
const produtoRouter = require("./api/produto");
const usuarioRouter = require("./api/usuario");
const movimentoRouter = require("./api/movimento");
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
app.use("/relatorios", relatoriosRouter);

exports.api = onRequest({ region: REGION, timeoutSeconds: 60 }, app);
