/**
 * Faz backup e remove produtos que:
 * - nao possuem documento na colecao estoques
 * - nao aparecem em movimentacoes.itens[].idProduto
 *
 * Observacao: o backup tambem registra referencias em outras colecoes historicas
 * para auditoria posterior.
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

function valueKey(value) {
  if (value === undefined || value === null) return '';
  return String(value);
}

async function loadDocs(collectionName) {
  const snap = await db.collection(collectionName).get();
  return snap.docs;
}

function collectProductRefsFromItems(docs, targetSet) {
  const refs = new Map();
  for (const doc of docs) {
    const data = doc.data();
    const itens = Array.isArray(data.itens) ? data.itens : [];
    for (const item of itens) {
      const idProduto = valueKey(item && item.idProduto);
      if (!idProduto || !targetSet.has(idProduto)) continue;
      const current = refs.get(idProduto) || [];
      current.push({ docId: doc.id, data: data.data || '', idLoja: data.idLoja || '' });
      refs.set(idProduto, current);
    }
  }
  return refs;
}

async function backupTargets(targets, extraRefs) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `produtos-sem-estoque-sem-movimentacao-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    reason: 'exclusao de produtos sem documento em estoques e sem referencia em movimentacoes',
    total: targets.length,
    extraRefsSummary: Object.fromEntries(
      Object.entries(extraRefs).map(([collection, refs]) => [
        collection,
        [...refs.values()].reduce((sum, items) => sum + items.length, 0)
      ])
    ),
    docs: targets.map(doc => {
      const id = doc.id;
      return {
        id,
        data: serialize(doc.data()),
        extraRefs: Object.fromEntries(
          Object.entries(extraRefs).map(([collection, refs]) => [collection, refs.get(id) || []])
        )
      };
    })
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`Backup gerado: ${outPath}`);
  return outPath;
}

async function deleteTargets(targets) {
  let batch = db.batch();
  let pending = 0;
  let total = 0;

  for (const doc of targets) {
    batch.delete(doc.ref);
    pending += 1;
    total += 1;
    if (pending >= 400) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }

  if (pending > 0) await batch.commit();
  console.log(`OK: ${total} produtos removidos.`);
}

async function main() {
  const [
    products,
    stocks,
    movements,
    entradas,
    danificados,
    contagens,
    transferencias
  ] = await Promise.all([
    loadDocs('produto'),
    loadDocs('estoques'),
    loadDocs('movimentacoes'),
    loadDocs('entradas'),
    loadDocs('danificados'),
    loadDocs('contagens'),
    loadDocs('transferencias')
  ]);

  const productsWithStock = new Set();
  for (const doc of stocks) {
    const idProduto = valueKey(doc.data().idProduto);
    if (idProduto) productsWithStock.add(idProduto);
  }

  const productIdsWithoutStock = new Set(
    products
      .map(doc => doc.id)
      .filter(id => !productsWithStock.has(id))
  );

  const movementRefs = collectProductRefsFromItems(movements, productIdsWithoutStock);
  const targets = products.filter(doc => (
    productIdsWithoutStock.has(doc.id) && !movementRefs.has(doc.id)
  ));

  const targetSet = new Set(targets.map(doc => doc.id));
  const extraRefs = {
    entradas: collectProductRefsFromItems(entradas, targetSet),
    danificados: collectProductRefsFromItems(danificados, targetSet),
    contagens: collectProductRefsFromItems(contagens, targetSet),
    transferencias: collectProductRefsFromItems(transferencias, targetSet)
  };

  console.log(`Produtos totais: ${products.length}`);
  console.log(`Produtos sem estoque: ${productIdsWithoutStock.size}`);
  console.log(`Produtos sem estoque e sem movimentacoes: ${targets.length}`);

  if (targets.length === 0) {
    console.log('Nada a deletar.');
    return;
  }

  await backupTargets(targets, extraRefs);
  await deleteTargets(targets);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
