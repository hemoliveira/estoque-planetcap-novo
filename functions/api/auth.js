const crypto = require("crypto");
const { sql } = require("../db");

const AUTH_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
let authSchemaReady = false;

async function ensureAuthSchema() {
    if (authSchemaReady) return;
    await sql`ALTER TABLE usuario ADD COLUMN IF NOT EXISTS session_version INTEGER DEFAULT 0`;
    authSchemaReady = true;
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
    SELECT username, password, perfil, session_version FROM usuario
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

module.exports = {
    ensureAuthSchema,
    createAuthToken,
    validateAuthToken
};
