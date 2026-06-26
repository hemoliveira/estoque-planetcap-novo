/**
 * Faz backup e remove produtos sem documento em estoques cuja ultima aparicao em
 * movimentacoes.itens[].idProduto esteja dentro de um intervalo de anos.
 *
 * Uso:
 *   node scripts/delete_products_without_stock_by_last_movement_year.js 2020 2024
 */
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

const startYear = Number(process.argv[2]);
const endYear = Number(process.argv[3]);

if (!Number.isInteger(startYear) || !Number.isInteger(endYear) || startYear > endYear) {
  console.error('Uso: node scripts/delete_products_without_stock_by_last_movement_year.js ANO_INICIAL ANO_FINAL');
  process.exit(1);
}

const startDate = `${startYear}-01-01`;
const endDate = `${endYear}-12-31`;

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

function valueKey(value) {
  if (value === undefined || value === null) return '';
  return String(value);
}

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

async function loadDocs(collectionName) {
  const snap = await db.collection(collectionName).get();
  return snap.docs;
}

function collectItemRefs(docs, targetSet, includeSamples = true) {
  const refs = new Map();
  for (const doc of docs) {
    const data = doc.data();
    const itens = Array.isArray(data.itens) ? data.itens : [];
    for (const item of itens) {
      const idProduto = valueKey(item && item.idProduto);
      if (!idProduto || !targetSet.has(idProduto)) continue;

      const current = refs.get(idProduto) || {
        count: 0,
        firstDate: '',
        lastDate: '',
        samples: []
      };
      const dataMov = valueKey(data.data);
      current.count += 1;
      if (dataMov && (!current.firstDate || dataMov < current.firstDate)) current.firstDate = dataMov;
      if (dataMov && (!current.lastDate || dataMov > current.lastDate)) current.lastDate = dataMov;
      if (includeSamples && current.samples.length < 20) {
        current.samples.push({
          docId: doc.id,
          data: dataMov,
          idLoja: data.idLoja || '',
          codigo: item.codigo || '',
          descricao: item.descricao || '',
          quantidade: item.quantidade || 0
        });
      }
      refs.set(idProduto, current);
    }
  }
  return refs;
}

async function backupTargets(targets, refsByCollection, byYear) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(
    backupDir,
    `produtos-sem-estoque-ultima-mov-${startYear}-${endYear}-backup-${timestampForFilename()}.json`
  );

  const payload = {
    generatedAt: new Date().toISOString(),
    reason: 'exclusao de produtos sem estoque por faixa de ultima movimentacao',
    criteria: {
      withoutStock: true,
      lastMovementFrom: startDate,
      lastMovementTo: endDate
    },
    total: targets.length,
    byYear,
    docs: targets.map(({ doc, lastMovement }) => {
      const id = doc.id;
      return {
        id,
        data: serialize(doc.data()),
        lastMovement,
        refs: Object.fromEntries(
          Object.entries(refsByCollection).map(([collection, refs]) => [collection, refs.get(id) || null])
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

  for (const { doc } of targets) {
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
    movimentacoes,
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

  const productsWithoutStock = products.filter(doc => !productsWithStock.has(doc.id));
  const withoutStockSet = new Set(productsWithoutStock.map(doc => doc.id));
  const movementRefs = collectItemRefs(movimentacoes, withoutStockSet);

  const productById = new Map(productsWithoutStock.map(doc => [doc.id, doc]));
  const targets = [];
  const byYear = {};

  for (const [id, ref] of movementRefs.entries()) {
    if (!ref.lastDate || ref.lastDate < startDate || ref.lastDate > endDate) continue;
    const doc = productById.get(id);
    if (!doc) continue;
    const year = ref.lastDate.slice(0, 4);
    byYear[year] = (byYear[year] || 0) + 1;
    targets.push({
      doc,
      lastMovement: {
        date: ref.lastDate,
        firstDate: ref.firstDate,
        occurrences: ref.count,
        samples: ref.samples
      }
    });
  }

  targets.sort((a, b) => {
    const dateCompare = a.lastMovement.date.localeCompare(b.lastMovement.date);
    if (dateCompare !== 0) return dateCompare;
    return a.doc.id.localeCompare(b.doc.id);
  });

  console.log(`Produtos totais: ${products.length}`);
  console.log(`Produtos sem estoque: ${productsWithoutStock.length}`);
  console.log(`Intervalo de ultima movimentacao: ${startDate} a ${endDate}`);
  console.log(`Produtos selecionados: ${targets.length}`);
  console.log(`Por ano: ${JSON.stringify(byYear)}`);

  if (targets.length === 0) {
    console.log('Nada a deletar.');
    return;
  }

  const targetSet = new Set(targets.map(item => item.doc.id));
  const refsByCollection = {
    movimentacoes: collectItemRefs(movimentacoes, targetSet),
    entradas: collectItemRefs(entradas, targetSet),
    danificados: collectItemRefs(danificados, targetSet),
    contagens: collectItemRefs(contagens, targetSet),
    transferencias: collectItemRefs(transferencias, targetSet)
  };

  await backupTargets(targets, refsByCollection, byYear);
  await deleteTargets(targets);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
