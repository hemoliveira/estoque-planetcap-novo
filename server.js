/**
 * Servidor local para desenvolvimento.
 * Simula o ambiente da Vercel localmente.
 * 
 * Uso: node server.js
 * Acesse: http://localhost:3000
 */

require("dotenv").config({ path: ".env.local" });
require("dotenv").config({ path: ".env" });

const http = require("http");
const path = require("path");
const fs = require("fs/promises");
const app = require("./api/index");

const PORT = process.env.PORT || 3000;

// Mime types para arquivos estáticos
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css":  "text/css",
  ".js":   "application/javascript",
  ".json": "application/json",
  ".png":  "image/png",
  ".jpg":  "image/jpeg",
  ".ico":  "image/x-icon",
  ".svg":  "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const publicRoot = path.join(__dirname, "public");
const fallbackFile = path.join(publicRoot, "index.html");

async function resolveStaticPath(reqUrl) {
  const rawPath = decodeURIComponent((reqUrl || "/").split("?")[0]);
  let filePath = path.normalize(path.join(publicRoot, rawPath));

  if (!filePath.startsWith(publicRoot + path.sep) && filePath !== publicRoot) {
    return fallbackFile;
  }

  let stat;
  try {
    stat = await fs.stat(filePath);
  } catch (e) {
    if (e.code === "ENOENT") return fallbackFile;
    throw e;
  }

  if (stat.isFile()) return filePath;

  if (stat.isDirectory()) {
    const indexPath = path.join(filePath, "index.html");
    try {
      const indexStat = await fs.stat(indexPath);
      if (indexStat.isFile()) return indexPath;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }

  return fallbackFile;
}

async function serveStatic(req, res) {
  const filePath = await resolveStaticPath(req.url);
  const ext = path.extname(filePath);
  const contentType = MIME[ext] || "application/octet-stream";
  const data = await fs.readFile(filePath);
  res.writeHead(200, { "Content-Type": contentType });
  res.end(data);
}

const server = http.createServer((req, res) => {
  // Rotas da API vão para o handler Express
  if (req.url.startsWith("/api")) {
    return app(req, res);
  }

  serveStatic(req, res).catch((err) => {
    if (err instanceof URIError) {
      res.writeHead(400);
      res.end("Bad request");
      return;
    }
    if (err && err.code === "ENOENT") {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    console.error(err);
    res.writeHead(500);
    res.end("Internal server error");
  });
});

server.listen(PORT, () => {
  console.log(`\n✅ Servidor local rodando em: http://localhost:${PORT}`);
  console.log(`📦 API disponível em:        http://localhost:${PORT}/api`);
  console.log(`🌐 Frontend em:              http://localhost:${PORT}/index.html\n`);
});
