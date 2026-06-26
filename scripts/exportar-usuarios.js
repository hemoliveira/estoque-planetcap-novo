/**
 * Exporta usuários e senhas em texto puro para um arquivo local.
 * Executar ANTES de aplicar o hash bcrypt.
 *
 * Uso:
 *   GOOGLE_APPLICATION_CREDENTIALS=./estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json \
 *   node scripts/exportar-usuarios.js
 *
 * O arquivo gerado: scripts/usuarios-export.txt
 */

const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

const credPath = path.join(__dirname, "..", "estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
if (fs.existsSync(credPath)) {
  process.env.GOOGLE_APPLICATION_CREDENTIALS = credPath;
}

admin.initializeApp();
const db = admin.firestore();

async function exportar() {
  console.log("Buscando usuários...");
  const snap = await db.collection("usuario").orderBy("username").get();

  if (snap.empty) {
    console.log("Nenhum usuário encontrado.");
    process.exit(0);
  }

  const linhas = [
    "=".repeat(60),
    `EXPORTAÇÃO DE USUÁRIOS — ${new Date().toLocaleString("pt-BR")}`,
    `Total: ${snap.size} usuário(s)`,
    "=".repeat(60),
    ""
  ];

  snap.forEach(doc => {
    const d = doc.data();
    linhas.push(`ID:       ${doc.id}`);
    linhas.push(`Username: ${d.username || ""}`);
    linhas.push(`Senha:    ${d.password || ""}`);
    linhas.push(`Perfil:   ${d.perfil || ""}`);
    linhas.push("-".repeat(40));
  });

  const outputPath = path.join(__dirname, "usuarios-export.txt");
  fs.writeFileSync(outputPath, linhas.join("\n"), "utf8");
  console.log(`Exportado com sucesso: ${outputPath}`);
  console.log(`${snap.size} usuário(s) exportado(s).`);
}

exportar().catch(err => {
  console.error("Erro:", err);
  process.exit(1);
});
