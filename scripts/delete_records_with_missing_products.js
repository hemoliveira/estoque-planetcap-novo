/**
 * Faz backup e remove registros que referenciam produtos inexistentes.
 *
 * Colecoes cobertas:
 * - estoques: idProduto
 * - contagens/danificados/entradas/transferencias: itens[].idProduto
 * - trocas: idProdutoEntrada/idProdutoSaida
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

const COLLECTIONS = [
  { name: 'estoques', fields: ['idProduto'] },
  { name: 'contagens', itemArray: 'itens' },
  { name: 'danificados', itemArray: 'itens' },
  { name: 'entradas', itemArray: 'itens' },
  { name: 'trocas', fields: ['idProdutoEntrada', 'idProdutoSaida'] },
  { name: 'transferencias', itemArray: 'itens' }
];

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

function missingRefsForDoc(data, config, productIds) {
  const missing = [];

  for (const field of config.fields || []) {
    const value = data[field];
    if (value !== undefined && value !== null && !productIds.has(String(value))) {
      missing.push({ field, idProduto: String(value) });
    }
  }

  if (config.itemArray && Array.isArray(data[config.itemArray])) {
    data[config.itemArray].forEach((item, index) => {
      const value = item && item.idProduto;
      if (value !== undefined && value !== null && !productIds.has(String(value))) {
        missing.push({ field: `${config.itemArray}[${index}].idProduto`, idProduto: String(value) });
      }
    });
  }

  return missing;
}

async function backupTargets(targets) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `registros-produtos-inexistentes-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    reason: 'exclusao de registros com referencia para produtos inexistentes',
    total: targets.length,
    byCollection: targets.reduce((acc, item) => {
      acc[item.collection] = (acc[item.collection] || 0) + 1;
      return acc;
    }, {}),
    docs: targets.map(item => ({
      collection: item.collection,
      id: item.doc.id,
      missingRefs: item.missingRefs,
      data: serialize(item.doc.data())
    }))
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`Backup gerado: ${outPath}`);
}

async function deleteTargets(targets) {
  let batch = db.batch();
  let count = 0;
  let total = 0;

  for (const item of targets) {
    batch.delete(item.doc.ref);
    count += 1;
    total += 1;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }

  if (count > 0) await batch.commit();
  console.log(`OK: ${total} documentos removidos.`);
}

async function main() {
  const productSnap = await db.collection('produto').get();
  const productIds = new Set(productSnap.docs.map(doc => doc.id));
  const targets = [];

  for (const config of COLLECTIONS) {
    const snap = await db.collection(config.name).get();
    let collectionTargets = 0;

    for (const doc of snap.docs) {
      const missingRefs = missingRefsForDoc(doc.data(), config, productIds);
      if (missingRefs.length > 0) {
        targets.push({ collection: config.name, doc, missingRefs });
        collectionTargets += 1;
      }
    }

    console.log(`${config.name}: ${collectionTargets} documentos com produto inexistente`);
  }

  console.log(`Total de documentos para exclusao: ${targets.length}`);
  if (targets.length === 0) {
    console.log('Nada a deletar.');
    return;
  }

  await backupTargets(targets);
  await deleteTargets(targets);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
