/**
 * analyze_usuario_acesso.js
 * Faz a contagem de documentos da colecao usuario_acesso com mais de 1 ano.
 */

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

let credentialPath = null;
const possiblePaths = [
  path.join(__dirname, '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  './estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json',
];
for (const p of possiblePaths) {
  if (fs.existsSync(p)) { credentialPath = p; break; }
}
if (!credentialPath) {
  console.error('Erro: credencial Firebase Admin SDK nao encontrada!');
  process.exit(1);
}

initializeApp({ credential: cert(credentialPath), projectId: 'estoque-planetcap' });
const db = getFirestore();

async function main() {
  console.log('=== ANALISANDO HISTORICO DE ACESSOS (usuario_acesso) ===\n');

  // Calcular a data limite (1 ano atras)
  const hoje = new Date();
  const limite = new Date(hoje.setFullYear(hoje.getFullYear() - 1));
  
  // Formatando para YYYY-MM-DD HH:mm:ss
  const year = limite.getFullYear();
  const month = String(limite.getMonth() + 1).padStart(2, '0');
  const day = String(limite.getDate()).padStart(2, '0');
  const hours = String(limite.getHours()).padStart(2, '0');
  const minutes = String(limite.getMinutes()).padStart(2, '0');
  const seconds = String(limite.getSeconds()).padStart(2, '0');
  
  const dataLimiteStr = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  console.log(`Data limite (1 ano atras): ${dataLimiteStr}`);

  console.log('Consultando Firestore...');
  const snap = await db.collection('usuario_acesso').get();
  
  let totalDocs = snap.size;
  let docsParaDeletar = [];
  
  snap.forEach(doc => {
    const d = doc.data();
    // Verifica campo 'data' ou 'DATA' (por seguranca caso tenha variado na migracao)
    const dataVal = d.data || d.DATA || '';
    if (dataVal && dataVal < dataLimiteStr) {
      docsParaDeletar.push({ id: doc.id, data: dataVal, user: d.username || d.USERNAME || 'desconhecido' });
    }
  });

  console.log(`\nResultados:`);
  console.log(`- Total de documentos na colecao: ${totalDocs}`);
  console.log(`- Documentos com mais de 1 ano para deletar: ${docsParaDeletar.length}`);
  
  if (docsParaDeletar.length > 0) {
    console.log('\nAmostra dos primeiros 5 itens a deletar:');
    docsParaDeletar.slice(0, 5).forEach(item => {
      console.log(`  * ID: ${item.id} | Data: ${item.data} | Usuario: ${item.user}`);
    });
  }
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
