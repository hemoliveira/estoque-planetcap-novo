const fs = require('fs');
const readline = require('readline');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

// Inicializa o Firebase Admin local (utilize a chave do seu projeto para rodar em produção)
// Para testar localmente contra o Firebase Emulator, configure a variável de ambiente:
// process.env.FIRESTORE_EMULATOR_HOST = "localhost:8080";
let credential;
if (fs.existsSync('./estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json')) {
  credential = cert('./estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json');
} else if (fs.existsSync('../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json')) {
  credential = cert('../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json');
}

initializeApp({
  credential,
  projectId: "estoque-planetcap"
});
const db = getFirestore();

const SQL_FILE = './planetcap3 20260623 0823.sql';

// Helper para parsear valores de uma linha SQL
function parseSQLValues(line) {
  // Regex simples para capturar blocos entre parênteses
  const values = [];
  let current = '';
  let inString = false;
  let escape = false;
  let inParenthesis = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (escape) {
      current += char;
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '\'') {
      inString = !inString;
      current += char;
      continue;
    }
    if (!inString) {
      if (char === '(') {
        inParenthesis = true;
        current = '';
        continue;
      }
      if (char === ')') {
        inParenthesis = false;
        values.push(current);
        current = '';
        continue;
      }
    }
    if (inParenthesis) {
      current += char;
    }
  }
  return values.map(v => {
    return v.split(',').map(item => {
      let trimmed = item.trim();
      if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
        let val = trimmed.slice(1, -1).replace(/\\'/g, "'");
        // Substituições mapeadas dos Mojibakes gerados por dupla codificação UTF-8
        val = val.replace(/VERÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚ÂO/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹/g, "")
                 .replace(/VERÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹/g, "")
                 .replace(/VERÃƒÂ£o/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‚Â£o/g, "VERÃO")
                 .replace(/VERÃƒÂ£O/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‚Â£O/g, "VERÃO")
                 .replace(/VERÃƒO/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã¢â‚¬Å¾O/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã¢â‚¬Â¹O/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã¢â‚¬Â¹o/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã¢â‚¬Å¾o/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‚ÂO/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‚Âo/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‹â€ O/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‹â€ o/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã¢â‚¬Å¾/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã¢â‚¬Â¹/g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‹â€ /g, "VERÃO")
                 .replace(/VERÃƒÆ’Ã‚Â/g, "VERÃO")
                 .replace(/VERÃ/g, "VERÃO")
                 .replace(/VERÃÒo/g, "VERÃO")
                 .replace(/VERÒO/g, "VERÃO")
                 .replace(/VERÒo/g, "VERÃO")
                 .replace(/CHAPÃƒâ€°US/g, "CHAPÉUS")
                 .replace(/CHAPÃƒâ€°us/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÂ‰US/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÂ‰us/g, "CHAPÉUS")
                 .replace(/CHAPÃ‰US/g, "CHAPÉUS")
                 .replace(/CHAPÃ‰us/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã¢â‚¬Â°US/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã¢â‚¬Â°us/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¹US/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¹us/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹US/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹us/g, "CHAPÉUS")
                 .replace(/CHAPÃƒâ‚¬US/g, "CHAPÉUS")
                 .replace(/CHAPÃƒâ‚¬us/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã¢â‚¬Â°/g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â /g, "CHAPÉUS")
                 .replace(/CHAPÃƒÆ’Ã¢â‚¬Â /g, "CHAPÉUS")
                 .replace(/CHAPÃƒâ€/g, "CHAPÉUS")
                 .replace(/CHAPÃ‰/g, "CHAPÉUS")
                 .replace(/CHAP0US/g, "CHAPÉUS")
                 .replace(/CHAP0us/g, "CHAPÉUS")
                 .replace(/CHAP0/g, "CHAPÉUS")
                 .replace(/COLEÃƒâ€¡Ãƒâ€¢ES/g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€¡Ãƒâ€¢es/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã¢â‚¬ÂµES/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã¢â‚¬Âµes/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ES/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢es/g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€¡ÃƒÆ’Ã¢â‚¬Âµes/g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€¡ÃƒÆ’Ã¢â‚¬ÂµES/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã‚Âµes/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã‚ÂµES/g, "COLEÇÕES")
                 .replace(/COLEÃ‡Ã•ES/g, "COLEÇÕES")
                 .replace(/COLEÃ‡Ã•es/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¹ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¹ES/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¹ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¹es/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Âµ/g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€¡/g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€/g, "COLEÇÕES")
                 .replace(/COLEÃ‡/g, "COLEÇÕES")
                 .replace(/COLEÃ/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã‚Âµes/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã‚ÂµES/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â /g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â /g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€/g, "COLEÇÕES")
                 .replace(/COLEÃ‰/g, "COLEÇÕES")
                 .replace(/COLE0/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¹/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Âµ/g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€¡/g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€/g, "COLEÇÕES")
                 .replace(/COLEÃ‡/g, "COLEÇÕES")
                 .replace(/COLEÃ/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã‚Âµes/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â¹ÃƒÆ’Ã‚ÂµES/g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â /g, "COLEÇÕES")
                 .replace(/COLEÃƒÆ’Ã¢â‚¬Â /g, "COLEÇÕES")
                 .replace(/COLEÃƒâ€/g, "COLEÇÕES")
                 .replace(/COLEÃ‰/g, "COLEÇÕES")
                 .replace(/SAÃDA/g, "SAÍDA")
                 .replace(/SAÃda/g, "SAÍDA")
                 .replace(/DENDÃŠ/g, "DENDÊ")
                 .replace(/DENDÃª/g, "DENDÊ")
                 .replace(/COLE0/g, "COLEÇÕES");

        // Substituição final genérica para caracteres isolados
        val = val.replace(/ÃƒÆ’Ã¢â‚¬Å¾/g, "Ã")
                 .replace(/ÃƒÆ’Ã¢â‚¬Â°/g, "É")
                 .replace(/Ãƒâ€¹/g, "Ë")
                 .replace(/Ãƒâ€¡/g, "Ç")
                 .replace(/Ãƒâ€¢/g, "Õ")
                 .replace(/Ãƒâ€š/g, "Â")
                 .replace(/Ãƒâ€œ/g, "Ó")
                 .replace(/ÃƒÆ’Ã¢â‚¬Âµ/g, "Õ")
                 .replace(/ÃƒÆ’Ã‚Â§/g, "ç")
                 .replace(/ÃƒÆ’Ã‚Â£/g, "ã")
                 .replace(/ÃƒÆ’Ã‚Âµ/g, "õ")
                 .replace(/ÃƒÆ’Ã‚Â¡/g, "á")
                 .replace(/ÃƒÆ’Ã‚Â©/g, "é")
                 .replace(/ÃƒÆ’Ã‚Â³/g, "ó")
                 .replace(/ÃƒÆ’Ã‚Âº/g, "ú")
                 .replace(/ÃƒÆ’Ã‚Â¢/g, "â")
                 .replace(/ÃƒÆ’Ã‚Âª/g, "ê")
                 .replace(/ÃƒÆ’Ã‚Â´/g, "ô")
                 .replace(/ÃƒÆ’Ã‚Â/g, "á")
                 .replace(/ÃƒÂ§/g, "ç")
                 .replace(/ÃƒÂ£/g, "ã")
                 .replace(/ÃƒÂµ/g, "õ")
                 .replace(/ÃƒÂ¡/g, "á")
                 .replace(/ÃƒÂ©/g, "é")
                 .replace(/ÃƒÂ³/g, "ó")
                 .replace(/ÃƒÂº/g, "ú")
                 .replace(/ÃƒÂ¢/g, "â")
                 .replace(/ÃƒÂª/g, "ê")
                 .replace(/ÃƒÂ´/g, "ô")
                 .replace(/ÃƒÂ/g, "á")
                 .replace(/Ã‡/g, "Ç")
                 .replace(/Ã•/g, "Õ")
                 .replace(/Ã‰/g, "É")
                 .replace(/Ã“/g, "Ó")
                 .replace(/Ãš/g, "Ú")
                 .replace(/Ã‚/g, "Â")
                 .replace(/Ãª/g, "ê")
                 .replace(/Ã´/g, "ô")
                 .replace(/Ã¡/g, "á")
                 .replace(/Ã©/g, "é")
                 .replace(/Ã³/g, "ó")
                 .replace(/Ãº/g, "ú")
                 .replace(/Ã§/g, "ç")
                 .replace(/Ãã/g, "ã")
                 .replace(/Ãõ/g, "õ")
                 .replace(/Ã¢/g, "â");

        return val;
      }
      if (trimmed === 'NULL') return null;
      if (!isNaN(trimmed)) return Number(trimmed);
      return trimmed;
    });
  });
}

async function clearCollection(collectionName) {
  console.log(`Limpando coleção '${collectionName}'...`);
  const snapshot = await db.collection(collectionName).limit(500).get();
  if (snapshot.empty) return;
  
  let batch = db.batch();
  let count = 0;
  for (const doc of snapshot.docs) {
    batch.delete(doc.ref);
    count++;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) {
    await batch.commit();
  }
  // Continua limpando caso tenha mais de 500 docs
  const snapCheck = await db.collection(collectionName).limit(1).get();
  if (!snapCheck.empty) {
    await clearCollection(collectionName);
  }
}

async function writeBatch(collectionName, items, idField = null) {
  console.log(`Escrevendo ${items.length} itens na coleção '${collectionName}'...`);
  let batch = db.batch();
  let count = 0;
  let total = 0;
  
  for (const item of items) {
    let docRef;
    if (idField && item[idField] !== undefined && item[idField] !== null) {
      docRef = db.collection(collectionName).doc(String(item[idField]));
    } else {
      docRef = db.collection(collectionName).doc();
    }
    batch.set(docRef, item);
    count++;
    total++;
    
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
      console.log(`  Progresso: ${total}/${items.length}...`);
    }
  }
  
  if (count > 0) {
    await batch.commit();
  }
  console.log(`Concluído: ${total} itens escritos na coleção '${collectionName}'.`);
}

async function runMigration() {
  console.log("Iniciando migração dos dados históricos...");
  
  const parsedData = {
    CATEGORIA: [],
    FORNECEDOR: [],
    LOJA: [],
    USUARIO: [],
    USUARIO_LOJA: [],
    USUARIO_ACESSO: [],
    PRODUTO: [],
    ESTOQUE: [],
    TROCA: [],
    
    ENTRADA: {},
    ENTRADA_PRODUTO: [],
    
    DANIFICADO: {},
    DANIFICADO_PRODUTO: [],
    
    CONTAGEM: {},
    CONTAGEM_PRODUTO: [],
    
    MOVIMENTO: {},
    MOVIMENTO_PRODUTO: [],
    
    TRANSFERENCIA: {},
    TRANSFERENCIA_PRODUTO: []
  };

  const fileStream = fs.createReadStream(SQL_FILE);
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity
  });

  let currentTable = null;
  let insertBuffer = [];
  let lineCount = 0;

  console.log("Lendo arquivo SQL do dump...");
  for await (const line of rl) {
    lineCount++;
    if (lineCount % 50000 === 0) {
      console.log(`  Linhas lidas: ${lineCount}...`);
    }
    const trimmedLine = line.trim();
    if (trimmedLine.startsWith('INSERT INTO')) {
      const match = trimmedLine.match(/INSERT INTO `([^`]+)`/);
      if (match) {
        const tempTable = match[1];
        if (parsedData.hasOwnProperty(tempTable) || 
            tempTable === 'ENTRADA_PRODUTO' || 
            tempTable === 'DANIFICADO_PRODUTO' || 
            tempTable === 'CONTAGEM_PRODUTO' || 
            tempTable === 'MOVIMENTO_PRODUTO' || 
            tempTable === 'TRANSFERENCIA_PRODUTO') {
          currentTable = tempTable;
        } else {
          currentTable = null;
        }
      }
    }

    if (currentTable && (trimmedLine.startsWith('(') || trimmedLine.includes('('))) {
      insertBuffer.push(trimmedLine);
    }

    if (currentTable && trimmedLine.endsWith(';')) {
      const allValues = parseSQLValues(insertBuffer.join('\n'));
      
      if (currentTable === 'ENTRADA_PRODUTO') {
        parsedData.ENTRADA_PRODUTO.push(...allValues);
      } else if (currentTable === 'DANIFICADO_PRODUTO') {
        parsedData.DANIFICADO_PRODUTO.push(...allValues);
      } else if (currentTable === 'CONTAGEM_PRODUTO') {
        parsedData.CONTAGEM_PRODUTO.push(...allValues);
      } else if (currentTable === 'MOVIMENTO_PRODUTO') {
        parsedData.MOVIMENTO_PRODUTO.push(...allValues);
      } else if (currentTable === 'TRANSFERENCIA_PRODUTO') {
        parsedData.TRANSFERENCIA_PRODUTO.push(...allValues);
      } else if (currentTable === 'ENTRADA') {
        for (const row of allValues) {
          parsedData.ENTRADA[row[0]] = row;
        }
      } else if (currentTable === 'DANIFICADO') {
        for (const row of allValues) {
          parsedData.DANIFICADO[row[0]] = row;
        }
      } else if (currentTable === 'CONTAGEM') {
        for (const row of allValues) {
          parsedData.CONTAGEM[row[0]] = row;
        }
      } else if (currentTable === 'MOVIMENTO') {
        for (const row of allValues) {
          parsedData.MOVIMENTO[row[0]] = row;
        }
      } else if (currentTable === 'TRANSFERENCIA') {
        for (const row of allValues) {
          parsedData.TRANSFERENCIA[row[0]] = row;
        }
      } else {
        parsedData[currentTable].push(...allValues);
      }
      
      currentTable = null;
      insertBuffer = [];
    }
  }

  console.log("Arquivo SQL lido completamente. Iniciando mapeamento dos dados...");

  // Cache de códigos de produto para associar nas movimentações
  const productCache = {};
  for (const row of parsedData.PRODUTO) {
    productCache[row[0]] = {
      codigo: String(row[1]).toUpperCase().trim(),
      descricao: row[2]
    };
  }

  // 1. Limpando coleções antigas no Firestore
  const collectionsToClear = [
    "categoria", "fornecedor", "loja", "usuario", "usuario_acesso", "produto",
    "entradas", "danificados", "contagens", "movimentacoes", "transferencias", "trocas", "estoques"
  ];
  for (const col of collectionsToClear) {
    await clearCollection(col);
  }

  // 2. Mapeamento das tabelas cadastrais
  const CATEGORIA_docs = parsedData.CATEGORIA.map(row => ({ id_mysql: row[0], nome: row[1] }));
  const FORNECEDOR_docs = parsedData.FORNECEDOR.map(row => ({ id_mysql: row[0], nome: row[1], ordem: row[2] }));
  const LOJA_docs = parsedData.LOJA
    .filter(row => row[0] !== 5 && row[0] !== 6 && row[0] !== 4)
    .map(row => ({ id_mysql: row[0], nome: row[1] === 'Iguatemi' ? 'Villa Romana' : row[1] }));
  const lojaIdsAtivas = new Set(LOJA_docs.map(loja => String(loja.id_mysql)));
  const userLojasMap = {};
  parsedData.USUARIO_LOJA.forEach(row => {
    const idUsuario = String(row[1]);
    const idLoja = String(row[2]);
    if (!lojaIdsAtivas.has(idLoja)) return;
    if (!userLojasMap[idUsuario]) userLojasMap[idUsuario] = new Set();
    userLojasMap[idUsuario].add(idLoja);
  });
  const USUARIO_docs = parsedData.USUARIO.map(row => ({
    id_mysql: row[0],
    username: row[1],
    password: row[2],
    perfil: row[3],
    lojas: [...(userLojasMap[String(row[0])] || [])].sort((a, b) => Number(a) - Number(b))
  }));
  const USUARIO_ACESSO_docs = parsedData.USUARIO_ACESSO.map(row => ({
    id_mysql: row[0],
    username: row[1],
    data: row[2],
    sistema: row[3],
    ip: row[4]
  }));
  // Mapeamento para desnormalização de nomes de Categoria e Fornecedor
  const catNamesMap = {};
  parsedData.CATEGORIA.forEach(row => { catNamesMap[String(row[0])] = row[1]; });

  const fornNamesMap = {};
  parsedData.FORNECEDOR.forEach(row => { fornNamesMap[String(row[0])] = row[1]; });

  const PRODUTO_docs = parsedData.PRODUTO.map(row => {
    const idFornecedor = row[5] !== null && row[5] !== undefined ? String(row[5]) : "";
    const idCategoria = row[9] !== null && row[9] !== undefined ? String(row[9]) : "";
    return {
      id_mysql: row[0],
      codigo: String(row[1]).toUpperCase().trim(),
      descricao: row[2],
      valorCusto: row[3],
      valorVenda: row[4],
      idFornecedor,
      fornecedorNome: fornNamesMap[idFornecedor] || "",
      ativo: row[8] === 1,
      idCategoria,
      categoriaNome: catNamesMap[idCategoria] || ""
    };
  });

  // Importa tabelas cadastrais
  await writeBatch("categoria", CATEGORIA_docs, "id_mysql");
  await writeBatch("fornecedor", FORNECEDOR_docs, "id_mysql");
  await writeBatch("loja", LOJA_docs, "id_mysql");
  await writeBatch("usuario", USUARIO_docs, "id_mysql");
  await writeBatch("usuario_acesso", USUARIO_ACESSO_docs, "id_mysql");
  await writeBatch("produto", PRODUTO_docs, "id_mysql");

  // 3. Mapeando e Combinando Entradas
  console.log("Processando ENTRADAS...");
  const combinedEntradas = {};
  for (const [id, row] of Object.entries(parsedData.ENTRADA)) {
    if (row[2] === 5 || row[2] === 6 || row[2] === 4) continue;
    combinedEntradas[id] = {
      data: row[1],
      idLoja: String(row[2]),
      dataAtualizacao: row[3],
      usuario: row[4] || "sistema",
      itens: [],
      isMigration: true
    };
  }
  for (const row of parsedData.ENTRADA_PRODUTO) {
    const entradaId = row[3];
    const prodId = row[1];
    const qty = row[2];
    const entrada = combinedEntradas[entradaId];
    if (entrada) {
      const prodInfo = productCache[prodId] || { codigo: `DESCONHECIDO_${prodId}` };
      entrada.itens.push({
        idProduto: String(prodId),
        codigo: prodInfo.codigo,
        quantidade: qty
      });
    }
  }
  const ENTRADAS_docs = Object.entries(combinedEntradas).map(([id, data]) => ({
    id_mysql: Number(id),
    ...data
  }));
  await writeBatch("entradas", ENTRADAS_docs, "id_mysql");

  // 4. Mapeando e Combinando Danificados
  console.log("Processando DANIFICADOS...");
  const combinedDanificados = {};
  for (const [id, row] of Object.entries(parsedData.DANIFICADO)) {
    if (row[2] === 5 || row[2] === 6 || row[2] === 4) continue;
    combinedDanificados[id] = {
      data: row[1],
      idLoja: String(row[2]),
      dataAtualizacao: row[3],
      usuario: row[4] || "sistema",
      itens: [],
      isMigration: true
    };
  }
  for (const row of parsedData.DANIFICADO_PRODUTO) {
    const danificadoId = row[3];
    const prodId = row[1];
    const qty = row[2];
    const danificado = combinedDanificados[danificadoId];
    if (danificado) {
      const prodInfo = productCache[prodId] || { codigo: `DESCONHECIDO_${prodId}` };
      danificado.itens.push({
        idProduto: String(prodId),
        codigo: prodInfo.codigo,
        quantidade: qty
      });
    }
  }
  const DANIFICADOS_docs = Object.entries(combinedDanificados).map(([id, data]) => ({
    id_mysql: Number(id),
    ...data
  }));
  await writeBatch("danificados", DANIFICADOS_docs, "id_mysql");

  // 5. Mapeando e Combinando Contagens
  console.log("Processando CONTAGENS...");
  const combinedContagens = {};
  for (const [id, row] of Object.entries(parsedData.CONTAGEM)) {
    if (row[2] === 5 || row[2] === 6 || row[2] === 4) continue;
    combinedContagens[id] = {
      data: row[1],
      idLoja: String(row[2]),
      dataAtualizacao: row[3],
      usuario: row[4] || "sistema",
      itens: [],
      isMigration: true
    };
  }
  for (const row of parsedData.CONTAGEM_PRODUTO) {
    const contagemId = row[3];
    const prodId = row[1];
    const qty = row[2];
    const contagem = combinedContagens[contagemId];
    if (contagem) {
      const prodInfo = productCache[prodId] || { codigo: `DESCONHECIDO_${prodId}` };
      contagem.itens.push({
        idProduto: String(prodId),
        codigo: prodInfo.codigo,
        quantidade: qty
      });
    }
  }
  const CONTAGENS_docs = Object.entries(combinedContagens).map(([id, data]) => ({
    id_mysql: Number(id),
    ...data
  }));
  await writeBatch("contagens", CONTAGENS_docs, "id_mysql");

  // 6. Mapeando e Combinando Movimentações (Movimento de Vendas)
  console.log("Processando MOVIMENTAÇÕES...");
  const combinedMovimentacoes = {};
  for (const [id, row] of Object.entries(parsedData.MOVIMENTO)) {
    if (row[2] === 5 || row[2] === 6 || row[2] === 4) continue;
    combinedMovimentacoes[id] = {
      data: row[1],
      idLoja: String(row[2]),
      dataAtualizacao: row[3],
      usuario: row[4] || "sistema",
      movimentoTotal: Number(row[5]) || 0,
      planos: Number(row[6]) || 0,
      criacoes: Number(row[7]) || 0,
      acessorios: Number(row[8]) || 0,
      costuras: Number(row[9]) || 0,
      modaPraia: Number(row[10]) || 0,
      visaCredito: Number(row[11]) || 0,
      visaDebito: Number(row[12]) || 0,
      masterCredito: Number(row[13]) || 0,
      masterDebito: Number(row[14]) || 0,
      depositoDinheiro: Number(row[15]) || 0,
      depositoCheque: Number(row[16]) || 0,
      qtdeBonesBordados: Number(row[17]) || 0,
      qtdeBonesLisos: Number(row[18]) || 0,
      despesas: row[19] || "",
      observacoes: row[20] || "",
      amexCredito: Number(row[21]) || 0,
      hipercardCredito: Number(row[22]) || 0,
      itens: [],
      isMigration: true
    };
  }
  for (const row of parsedData.MOVIMENTO_PRODUTO) {
    const movimentoId = row[3];
    const prodId = row[1];
    const qty = row[2];
    const movimento = combinedMovimentacoes[movimentoId];
    if (movimento) {
      const prodInfo = productCache[prodId] || { codigo: `DESCONHECIDO_${prodId}` };
      movimento.itens.push({
        idProduto: String(prodId),
        codigo: prodInfo.codigo,
        quantidade: qty
      });
    }
  }
  const MOVIMENTACOES_docs = Object.entries(combinedMovimentacoes).map(([id, data]) => ({
    id_mysql: Number(id),
    ...data
  }));
  await writeBatch("movimentacoes", MOVIMENTACOES_docs, "id_mysql");

  // 7. Mapeando e Combinando Transferências
  console.log("Processando TRANSFERÊNCIAS...");
  const combinedTransferencias = {};
  for (const [id, row] of Object.entries(parsedData.TRANSFERENCIA)) {
    if (row[2] === 5 || row[2] === 6 || row[2] === 4 || row[3] === 5 || row[3] === 6 || row[3] === 4) continue;
    combinedTransferencias[id] = {
      data: row[1],
      idLojaOrigem: String(row[2]),
      idLojaDestino: String(row[3]),
      dataAtualizacao: row[4],
      usuario: row[5] || "sistema",
      itens: [],
      isMigration: true
    };
  }
  for (const row of parsedData.TRANSFERENCIA_PRODUTO) {
    const transfId = row[3];
    const prodId = row[1];
    const qty = row[2];
    const transf = combinedTransferencias[transfId];
    if (transf) {
      const prodInfo = productCache[prodId] || { codigo: `DESCONHECIDO_${prodId}` };
      transf.itens.push({
        idProduto: String(prodId),
        codigo: prodInfo.codigo,
        quantidade: qty
      });
    }
  }
  const TRANSFERENCIAS_docs = Object.entries(combinedTransferencias).map(([id, data]) => ({
    id_mysql: Number(id),
    ...data
  }));
  await writeBatch("transferencias", TRANSFERENCIAS_docs, "id_mysql");

  // 8. Mapeando Trocas (Tabela direta sem tabela de itens)
  console.log("Processando TROCAS...");
  const TROCAS_docs = parsedData.TROCA
    .filter(row => row[2] !== 5 && row[2] !== 6 && row[2] !== 4)
    .map(row => ({
      id_mysql: row[0],
      data: row[1],
      idLoja: String(row[2]),
      idProdutoEntrada: String(row[3]),
      quantidadeEntrada: Number(row[4]) || 0,
      idProdutoSaida: String(row[5]),
      quantidadeSaida: Number(row[6]) || 0,
      dataAtualizacao: row[7],
      usuario: row[8] || "sistema",
      isMigration: true
    }));
  await writeBatch("trocas", TROCAS_docs, "id_mysql");

  // 9. Mapeando Estoques Finais (importando diretamente a tabela ESTOQUE)
  console.log("Processando ESTOQUES FINAIS...");
  const ESTOQUES_docs = parsedData.ESTOQUE
    .filter(row => row[1] !== 5 && row[1] !== 6 && row[1] !== 4)
    .map(row => ({
      id: `${String(row[1])}_${String(row[2])}`,
      idLoja: String(row[1]),
      idProduto: String(row[2]),
      quantidade: Number(row[3]) || 0
    }));
  await writeBatch("estoques", ESTOQUES_docs, "id");

  console.log("Migração concluída com sucesso no Firestore!");
}

runMigration().catch(console.error);
