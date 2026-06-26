/**
 * Faz backup e remove produtos inativos e seus documentos de estoque associados.
 */
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

const credentialPath = [
  path.join(__dirname, '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  path.join(process.cwd(), 'estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json')
].find(p => fs.existsSync(p));

if (!credentialPath) {
  console.error('Credencial Firebase Admin SDK nao encontrada.');
  process.exit(1);
}

initializeApp({ credential: cert(credentialPath), projectId: 'estoque-planetcap' });
const db = getFirestore();

function serialize(value) {
  if (value instanceof Date) return { __type: 'Date', value: value.toISOString() };
  if (value && typeof value.toDate === 'function') return { __type: 'Timestamp', value: value.toDate().toISOString() };
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialize(v)]));
  }
  return value;
}

function timestampForFilename() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function backupData(products, stocks) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `produtos-inativos-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    reason: 'exclusao de produtos inativos e estoques associados',
    produtos: {
      total: products.length,
      docs: products.map(doc => ({ id: doc.id, data: serialize(doc.data()) }))
    },
    estoquesAssociados: {
      total: stocks.length,
      docs: stocks.map(doc => ({ id: doc.id, data: serialize(doc.data()) }))
    }
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`Backup gerado: ${outPath}`);
}

async function deleteDocs(label, docs) {
  let batch = db.batch();
  let count = 0;
  let total = 0;
  for (const doc of docs) {
    batch.delete(doc.ref);
    count += 1;
    total += 1;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
  console.log(`OK: ${total} documentos de ${label} removidos.`);
}

async function main() {
  const [productsSnap, stocksSnap] = await Promise.all([
    db.collection('produto').where('ativo', '==', false).get(),
    db.collection('estoques').get()
  ]);

  const inactiveProducts = productsSnap.docs;
  const inactiveIds = new Set(inactiveProducts.map(doc => doc.id));
  const associatedStocks = stocksSnap.docs.filter(doc => inactiveIds.has(String(doc.data().idProduto)));

  console.log(`Produtos inativos encontrados: ${inactiveProducts.length}`);
  console.log(`Estoques associados encontrados: ${associatedStocks.length}`);

  if (inactiveProducts.length === 0) {
    console.log('Nada a deletar.');
    return;
  }

  await backupData(inactiveProducts, associatedStocks);
  await deleteDocs('estoques associados', associatedStocks);
  await deleteDocs('produtos inativos', inactiveProducts);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
