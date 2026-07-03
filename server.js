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
const fs = require("fs");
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

const server = http.createServer((req, res) => {
  // Rotas da API vão para o handler Express
  if (req.url.startsWith("/api")) {
    return app(req, res);
  }

  // Servir arquivos estáticos da pasta /public
  let filePath = path.join(__dirname, "public", req.url.split("?")[0]);

  // Se for uma pasta, tenta index.html
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }

  if (!fs.existsSync(filePath)) {
    // Fallback para index.html (SPA)
    filePath = path.join(__dirname, "public", "index.html");
  }

  const ext = path.extname(filePath);
  const contentType = MIME[ext] || "application/octet-stream";

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`\n✅ Servidor local rodando em: http://localhost:${PORT}`);
  console.log(`📦 API disponível em:        http://localhost:${PORT}/api`);
  console.log(`🌐 Frontend em:              http://localhost:${PORT}/index.html\n`);
});
