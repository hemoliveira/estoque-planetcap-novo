const express = require("express");
const router = express.Router();
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const { sql } = require("../db");
const { resolveDateRange, getMapeamentosRelatorios } = require("./helpers");

const SALT_ROUNDS = 10;
const AUTH_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
let authSchemaReady = false;
let accessLogIndexReady = false;

async function ensureAuthSchema() {
  if (authSchemaReady) return;
  await sql`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS session_version INTEGER DEFAULT 0`;
  authSchemaReady = true;
}

async function ensureAccessLogIndex() {
  if (accessLogIndexReady) return;
  await sql`CREATE INDEX IF NOT EXISTS idx_usuario_acessos_data_desc ON usuario_acessos (data DESC) INCLUDE (id, username, ip)`;
  accessLogIndexReady = true;
}
function base64UrlEncode(value) {
  return Buffer.from(value).toString("base64url");
}

function base64UrlDecode(value) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function signAuthPayload(payload, passwordHash) {
  return crypto.createHmac("sha256", passwordHash).update(payload).digest("base64url");
}

function createAuthToken(user) {
  const payload = base64UrlEncode(JSON.stringify({
    username: user.username,
    perfil: user.perfil,
    exp: Date.now() + AUTH_TOKEN_TTL_MS,
    sv: user.session_version || 0
  }));
  const signature = signAuthPayload(payload, user.password || "");
  return `${payload}.${signature}`;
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

function normalizeClientIp(value) {
  if (!value) return "";
  let ip = String(value).split(",")[0].trim();
  
  if (ip.toLowerCase().startsWith("for=")) {
    ip = ip.substring(4);
  }
  
  ip = ip.replace(/^"|"$/g, "");
  
  if (ip.startsWith("[") && ip.includes("]")) {
    const endBracket = ip.indexOf("]");
    ip = ip.substring(1, endBracket);
  } else {
    if (ip.includes(".") && ip.includes(":")) {
      if (ip.toLowerCase().startsWith("::ffff:")) {
        ip = ip.substring(7);
        if (ip.includes(":")) {
          ip = ip.split(":")[0];
        }
      } else {
        ip = ip.split(":")[0];
      }
    }
  }

  if (ip.toLowerCase().startsWith("::ffff:")) {
    ip = ip.substring(7);
  }

  if (ip === "::1") {
    ip = "127.0.0.1";
  }

  return ip.trim();
}

function parseForwardedIp(value) {
  if (!value) return "";
  const part = String(value).split(",")[0].split(";").find(item => item.trim().toLowerCase().startsWith("for="));
  return normalizeClientIp(part || "");
}

function getClientIp(req) {
  const headers = req.headers || {};
  const candidates = [
    headers["x-forwarded-for"],
    headers["x-real-ip"],
    headers["x-client-ip"],
    headers["x-appengine-user-ip"],
    headers["cf-connecting-ip"],
    headers["fastly-client-ip"],
    parseForwardedIp(headers.forwarded),
    Array.isArray(req.ips) && req.ips.length ? req.ips[0] : "",
    req.ip,
    req.connection && req.connection.remoteAddress,
    req.socket && req.socket.remoteAddress
  ];

  for (const candidate of candidates) {
    const ip = normalizeClientIp(candidate);
    if (ip) return ip;
  }
  return "IP_NAO_IDENTIFICADO";
}
function isBcryptHash(str) {
  return typeof str === "string" && (str.startsWith("$2b$") || str.startsWith("$2a$"));
}

function splitLojas(lojas) {
  if (!lojas) return [];
  if (Array.isArray(lojas)) return lojas.filter(x => x !== "");
  return String(lojas).split(",").filter(x => x !== "");
}

// Converte Date do PostgreSQL para "YYYY-MM-DD HH:MM:SS" em UTC (igual ao valor armazenado)
function formatTs(val) {
  if (!val) return "";
  const d = val instanceof Date ? val : new Date(val);
  return d.toISOString().replace("T", " ").substring(0, 19);
}

// ── Login ─────────────────────────────────────────────────────────────────────

router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.json({ success: false, errors: { reason: "Usuário e senha são obrigatórios." } });
  }
  try {
    await ensureAuthSchema();

    const rows = await sql`
      SELECT id, username, password, perfil, session_version FROM usuarios
      WHERE username = ${username} LIMIT 1
    `;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Usuário ou Senha inválida. Tente novamente!" } });
    }

    const user = rows[0];
    const storedPassword = user.password || "";
    let senhaValida = false;

    if (isBcryptHash(storedPassword)) {
      senhaValida = await bcrypt.compare(password, storedPassword);
    } else {
      senhaValida = password === storedPassword;
      if (senhaValida) {
        const hash = await bcrypt.hash(storedPassword, SALT_ROUNDS);
        await sql`UPDATE usuarios SET password = ${hash} WHERE id = ${user.id}`;
        user.password = hash;
      }
    }

    if (!senhaValida) {
      return res.json({ success: false, errors: { reason: "Usuário ou Senha inválida. Tente novamente!" } });
    }

    try {
      const ip = getClientIp(req);
      await sql`
        INSERT INTO usuario_acessos (username, data, ip)
        VALUES (${user.username}, NOW() AT TIME ZONE 'America/Sao_Paulo', ${ip})
      `;
    } catch (e) {
      console.error("Erro ao gravar histórico de acesso:", e);
    }

    res.json({ success: true, user: { username: user.username, perfil: user.perfil }, token: createAuthToken(user) });
  } catch (error) {
    console.error("Erro ao processar login:", error);
    res.json({ success: false, errors: { reason: "Erro interno ao processar login. Tente novamente." } });
  }
});

router.post("/logout", async (req, res) => {
  try {
    await ensureAuthSchema();
    const sessionUser = (req.user && req.user.username) ? req.user : await validateAuthToken(req.body && req.body.token);
    const username = sessionUser && sessionUser.username;
    if (!username) {
      return res.status(401).json({ success: false, errors: { reason: "Sessão inválida ou expirada." } });
    }

    await sql`
      UPDATE usuarios
      SET session_version = COALESCE(session_version, 0) + 1
      WHERE username = ${username}
    `;
    res.json({ success: true });
  } catch (error) {
    console.error("Erro ao encerrar sessão:", error);
    res.status(500).json({ success: false, errors: { reason: "Erro interno ao encerrar sessão." } });
  }
});

router.post("/session/validate", async (req, res) => {
  try {
    const user = await validateAuthToken(req.body && req.body.token);
    if (!user) {
      return res.status(401).json({ success: false, errors: { reason: "Sessão inválida ou expirada." } });
    }
    res.json({ success: true, user });
  } catch (error) {
    console.error("Erro ao validar sessão:", error);
    res.status(500).json({ success: false, errors: { reason: "Erro interno ao validar sessão." } });
  }
});
// ── CRUD de Usuários ──────────────────────────────────────────────────────────

router.get("/usuarios", async (req, res) => {
  try {
    const rows = await sql`
      SELECT id, username, perfil, lojas FROM usuarios ORDER BY username LIMIT 500
    `;
    res.json({
      total: rows.length,
      results: rows.map(r => ({ id: r.id, username: r.username, perfil: r.perfil, lojas: r.lojas || [] }))
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/usuarios/novo", async (req, res) => {
  const { username, password, perfil, lojas } = req.body;
  if (!username || !password) return res.json({ success: false, errors: { reason: "Usuário e Senha são obrigatórios" } });
  try {
    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    const arrayLojas = splitLojas(lojas);

    const rows = await sql`
      INSERT INTO usuarios (id, username, password, perfil, lojas)
      VALUES (gen_random_uuid()::text, ${username}, ${hash}, ${perfil || null}, ${arrayLojas})
      ON CONFLICT (username) DO NOTHING
      RETURNING id
    `;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Usuário já cadastrado!" } });
    }
    res.json({ success: true, id: rows[0].id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/usuarios/editar", async (req, res) => {
  const { id, username, password, perfil, lojas } = req.body;
  if (!id || !username) return res.json({ success: false, errors: { reason: "ID e Usuário são obrigatórios" } });
  try {
    const arrayLojas = splitLojas(lojas);

    if (password && password.trim() !== "") {
      const hash = isBcryptHash(password) ? password : await bcrypt.hash(password, SALT_ROUNDS);
      const rows = await sql`
        UPDATE usuarios
        SET username = ${username}, password = ${hash}, perfil = ${perfil || null}, lojas = ${arrayLojas}
        WHERE id = ${id}
        RETURNING id
      `;
      if (rows.length === 0) return res.json({ success: false, errors: { reason: "Usuário não encontrado!" } });
    } else {
      const rows = await sql`
        UPDATE usuarios
        SET username = ${username}, perfil = ${perfil || null}, lojas = ${arrayLojas}
        WHERE id = ${id}
        RETURNING id
      `;
      if (rows.length === 0) return res.json({ success: false, errors: { reason: "Usuário não encontrado!" } });
    }

    res.json({ success: true });
  } catch (error) {
    if (error.message.includes("unique") || error.message.includes("duplicate")) {
      return res.json({ success: false, errors: { reason: "Nome de Usuário já está sendo utilizado!" } });
    }
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/usuarios/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    await sql`DELETE FROM usuarios WHERE id = ${id}`;
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// ── Lojas permitidas por usuário ──────────────────────────────────────────────

router.get("/usuario/lojas", async (req, res) => {
  const { username } = req.query;
  if (!username) return res.json({ total: 0, results: [] });
  try {
    const [rows, { lojasList }] = await Promise.all([
      sql`SELECT perfil, lojas FROM usuarios WHERE username = ${username} LIMIT 1`,
      getMapeamentosRelatorios()
    ]);
    if (rows.length === 0) return res.json({ total: 0, results: [] });

    const { perfil, lojas } = rows[0];
    const isSpecial = perfil === "ADMINISTRADOR";
    const lojasPermitidas = lojas || [];

    const list = lojasList
      .filter(l => isSpecial || lojasPermitidas.includes(l.id))
      .map(l => ({ id: l.id, nome: l.nome }));

    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// ── Alterar Senha ─────────────────────────────────────────────────────────────

router.post("/usuarios/alterar-senha", async (req, res) => {
  const { username, currentPassword, newPassword } = req.body;
  if (!username || !currentPassword || !newPassword) {
    return res.json({ success: false, errors: { reason: "Todos os campos são obrigatórios." } });
  }
  try {
    const rows = await sql`SELECT id, password FROM usuarios WHERE username = ${username} LIMIT 1`;
    if (rows.length === 0) {
      return res.json({ success: false, errors: { reason: "Usuário não encontrado." } });
    }

    const { id, password: stored } = rows[0];
    const storedPassword = stored || "";
    let senhaValida = isBcryptHash(storedPassword)
      ? await bcrypt.compare(currentPassword, storedPassword)
      : currentPassword === storedPassword;

    if (!senhaValida) {
      return res.json({ success: false, errors: { reason: "Senha atual incorreta." } });
    }

    const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await sql`UPDATE usuarios SET password = ${hash} WHERE id = ${id}`;
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// ── Histórico de Acessos ──────────────────────────────────────────────────────

router.get("/usuarios/acessos", async (req, res) => {
  try {
    const { dataInicial, dataFinal } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(dataInicial, dataFinal);
    await ensureAccessLogIndex();

    const rows = await sql`
      SELECT id, username, data, ip
      FROM usuario_acessos
      WHERE data >= ${dataIStr + " 00:00:00"}::timestamp
        AND data <= ${dataFStr + " 23:59:59"}::timestamp
      ORDER BY data DESC
      LIMIT 300
    `;

    res.json({
      total: rows.length,
      results: rows.map(r => ({
        id:       r.id,
        username: r.username || "",
        data:     formatTs(r.data),
        sistema:  "ESTOQUE",
        ip:       r.ip || ""
      }))
    });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

module.exports = router;
