/**
 * Faz backup e remove categorias/fornecedores nao vinculados a nenhum produto.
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

async function backupDocs(unlinkedCategories, unlinkedSuppliers) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `categorias-fornecedores-sem-vinculo-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    reason: 'exclusao de categorias e fornecedores sem vinculo com produtos',
    categorias: {
      total: unlinkedCategories.length,
      docs: unlinkedCategories.map(doc => ({ id: doc.id, data: serialize(doc.data()) }))
    },
    fornecedores: {
      total: unlinkedSuppliers.length,
      docs: unlinkedSuppliers.map(doc => ({ id: doc.id, data: serialize(doc.data()) }))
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
  const [productsSnap, categoriesSnap, suppliersSnap] = await Promise.all([
    db.collection('produto').get(),
    db.collection('categoria').get(),
    db.collection('fornecedor').get()
  ]);

  const usedCategories = new Set();
  const usedSuppliers = new Set();
  productsSnap.forEach(doc => {
    const data = doc.data();
    if (data.idCategoria) usedCategories.add(String(data.idCategoria));
    if (data.idFornecedor) usedSuppliers.add(String(data.idFornecedor));
  });

  const unlinkedCategories = categoriesSnap.docs.filter(doc => !usedCategories.has(doc.id));
  const unlinkedSuppliers = suppliersSnap.docs.filter(doc => !usedSuppliers.has(doc.id));

  console.log(`Categorias sem vinculo: ${unlinkedCategories.length}`);
  console.log(`Fornecedores sem vinculo: ${unlinkedSuppliers.length}`);

  if (unlinkedCategories.length === 0 && unlinkedSuppliers.length === 0) {
    console.log('Nada a deletar.');
    return;
  }

  await backupDocs(unlinkedCategories, unlinkedSuppliers);
  await deleteDocs('categoria', unlinkedCategories);
  await deleteDocs('fornecedor', unlinkedSuppliers);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
