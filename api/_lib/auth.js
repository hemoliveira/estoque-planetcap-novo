const crypto = require("crypto");
const { sql } = require("./db");

const AUTH_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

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

    const rows = await sql`
    SELECT username, password, perfil, session_version, lojas FROM usuario
    WHERE username = ${data.username} LIMIT 1
  `;
    if (rows.length === 0) return null;

    const user = rows[0];
    const expected = signAuthPayload(payload, user.password || "");
    const expectedBuffer = Buffer.from(expected);
    const actualBuffer = Buffer.from(signature);
    if (expectedBuffer.length !== actualBuffer.length || !crypto.timingSafeEqual(expectedBuffer, actualBuffer)) return null;
    if (Number(user.session_version || 0) !== data.sv) return null;

    // lojas/perfil vêm da mesma consulta já feita acima — evita que rotas
    // com getLojaAccessFromUser(req.user) precisem buscar de novo no banco.
    return { username: user.username, perfil: user.perfil, lojas: user.lojas || [] };
}

module.exports = {
    createAuthToken,
    validateAuthToken
};
