const pino = require("pino");
const { sql } = require("./db");

// Log de requisição (info) continua no stdout — na Vercel (e em produção)
// isso já é capturado como log estruturado; localmente (server.js) usamos
// pino-pretty para leitura humana. Só os ERROS vão para o banco (log_erro).
const isProd = process.env.NODE_ENV === "production" || !!process.env.VERCEL;

const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  ...(isProd
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" }
        }
      })
});

async function persistirLogErro({ metodo, rota, usuario, mensagem, stack }) {
  try {
    await sql`
      INSERT INTO log_erro (metodo, rota, usuario, mensagem, stack)
      VALUES (${metodo || null}, ${rota || null}, ${usuario || null}, ${mensagem || null}, ${stack || null})
    `;
  } catch (dbError) {
    // Se a própria gravação do log falhar (ex.: banco indisponível — o
    // cenário que mais precisa ficar visível), cai para o console como
    // último recurso para não perder o erro original silenciosamente.
    console.error("Falha ao gravar log_erro no banco:", dbError);
    console.error("Erro original:", mensagem, stack);
  }
}

// Log padronizado de erro de rota: extrai contexto da requisição (método,
// path, usuário autenticado) para não repetir isso em cada catch.
async function logRouteError(req, error) {
  await persistirLogErro({
    metodo: req?.method,
    rota: req?.originalUrl || req?.url,
    usuario: req?.user?.username || null,
    mensagem: error?.message || String(error),
    stack: error?.stack || null
  });
}

// Mesma gravação, para erros capturados fora de uma rota Express (sem req),
// como as funções de validação em validation.js.
async function logErro(error, contexto) {
  await persistirLogErro({
    metodo: null,
    rota: contexto || null,
    usuario: null,
    mensagem: error?.message || String(error),
    stack: error?.stack || null
  });
}

module.exports = { logger, logRouteError, logErro };
