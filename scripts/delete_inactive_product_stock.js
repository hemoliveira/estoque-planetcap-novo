/**
 * Faz backup e remove documentos de estoque com produto inativo e quantidade positiva.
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

async function backupDocs(items) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `estoques-produtos-inativos-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    collection: 'estoques',
    reason: 'produto inativo com quantidade positiva',
    total: items.length,
    docs: items.map(item => ({
      id: item.stockDoc.id,
      data: serialize(item.stockDoc.data()),
      produto: {
        id: item.productDoc.id,
        data: serialize(item.productDoc.data())
      }
    }))
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`Backup gerado: ${outPath}`);
}

async function main() {
  const [stocksSnap, productsSnap] = await Promise.all([
    db.collection('estoques').get(),
    db.collection('produto').get()
  ]);

  const inactiveProducts = new Map();
  productsSnap.forEach(doc => {
    const data = doc.data();
    if (data.ativo === false) inactiveProducts.set(doc.id, doc);
  });

  const targets = [];
  stocksSnap.forEach(doc => {
    const data = doc.data();
    const productDoc = inactiveProducts.get(String(data.idProduto));
    if (productDoc && Number(data.quantidade || 0) > 0) {
      targets.push({ stockDoc: doc, productDoc });
    }
  });

  console.log(`Documentos encontrados para exclusao: ${targets.length}`);
  if (targets.length === 0) {
    console.log('Nada a deletar.');
    return;
  }

  await backupDocs(targets);

  let batch = db.batch();
  let count = 0;
  let total = 0;
  for (const item of targets) {
    batch.delete(item.stockDoc.ref);
    count += 1;
    total += 1;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();

  console.log(`OK: ${total} documentos de estoque removidos.`);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
