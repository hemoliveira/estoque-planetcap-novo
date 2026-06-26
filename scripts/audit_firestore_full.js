/**
 * Auditoria somente leitura do Firestore migrado.
 * Gera estatisticas de colecoes, campos, datas, valores vazios/zero e referencias.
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

const MS_DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const limits = {
  olderThan90d: new Date(now.getTime() - 90 * MS_DAY),
  olderThan180d: new Date(now.getTime() - 180 * MS_DAY),
  olderThan365d: new Date(now.getTime() - 365 * MS_DAY),
  olderThan730d: new Date(now.getTime() - 730 * MS_DAY),
  olderThan1825d: new Date(now.getTime() - 1825 * MS_DAY)
};

function typeOfValue(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (v && typeof v.toDate === 'function') return 'timestamp';
  return typeof v;
}

function asDate(v) {
  if (!v) return null;
  if (v && typeof v.toDate === 'function') return v.toDate();
  if (v instanceof Date) return v;
  if (typeof v === 'string') {
    const normalized = v.includes('T') ? v : v.replace(' ', 'T');
    const d = new Date(normalized);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function dateKey(d) {
  return d ? d.toISOString().slice(0, 10) : null;
}

function inc(obj, key, n = 1) {
  obj[key] = (obj[key] || 0) + n;
}

function addField(stats, key, value) {
  if (!stats.fields[key]) {
    stats.fields[key] = {
      count: 0,
      types: {},
      emptyString: 0,
      nulls: 0,
      zeros: 0,
      falseValues: 0,
      arrays: { totalItems: 0, maxItems: 0, emptyArrays: 0 },
      minDate: null,
      maxDate: null
    };
  }
  const f = stats.fields[key];
  f.count += 1;
  inc(f.types, typeOfValue(value));

  if (value === '') f.emptyString += 1;
  if (value === null) f.nulls += 1;
  if (value === 0) f.zeros += 1;
  if (value === false) f.falseValues += 1;
  if (Array.isArray(value)) {
    f.arrays.totalItems += value.length;
    f.arrays.maxItems = Math.max(f.arrays.maxItems, value.length);
    if (value.length === 0) f.arrays.emptyArrays += 1;
  }

  const d = asDate(value);
  if (d) {
    const currentMin = f.minDate ? new Date(f.minDate) : null;
    const currentMax = f.maxDate ? new Date(f.maxDate) : null;
    if (!currentMin || d < currentMin) f.minDate = dateKey(d);
    if (!currentMax || d > currentMax) f.maxDate = dateKey(d);
  }
}

async function loadCollection(name) {
  const snap = await db.collection(name).get();
  return snap.docs.map(doc => ({ id: doc.id, data: doc.data() }));
}

function summarizeCollection(name, docs) {
  const stats = {
    name,
    total: docs.length,
    estimatedKb: 0,
    fields: {},
    dateRanges: {},
    oldData: {},
    lojas: {},
    duplicateKeys: {},
    itemStats: { docsWithItens: 0, totalItens: 0, maxItens: 0, emptyItens: 0 },
    samples: docs.slice(0, 3).map(d => ({ id: d.id, ...d.data }))
  };

  let bytes = 0;
  const duplicateTrackers = {
    lojaData: {},
    transferencia: {},
    codigo: {},
    username: {}
  };

  for (const doc of docs) {
    const data = doc.data;
    bytes += JSON.stringify(data).length;
    for (const [key, value] of Object.entries(data)) addField(stats, key, value);

    const dataDate = asDate(data.data);
    if (dataDate) {
      stats.dateRanges.data = stats.dateRanges.data || { min: null, max: null };
      const min = stats.dateRanges.data.min ? new Date(stats.dateRanges.data.min) : null;
      const max = stats.dateRanges.data.max ? new Date(stats.dateRanges.data.max) : null;
      if (!min || dataDate < min) stats.dateRanges.data.min = dateKey(dataDate);
      if (!max || dataDate > max) stats.dateRanges.data.max = dateKey(dataDate);
      for (const [label, limit] of Object.entries(limits)) {
        if (dataDate < limit) inc(stats.oldData, label);
      }
    }

    if (data.idLoja !== undefined) inc(stats.lojas, String(data.idLoja));
    if (data.idLojaOrigem !== undefined) inc(stats.lojas, `origem:${data.idLojaOrigem}`);
    if (data.idLojaDestino !== undefined) inc(stats.lojas, `destino:${data.idLojaDestino}`);

    if (Array.isArray(data.itens)) {
      stats.itemStats.docsWithItens += 1;
      stats.itemStats.totalItens += data.itens.length;
      stats.itemStats.maxItens = Math.max(stats.itemStats.maxItens, data.itens.length);
      if (data.itens.length === 0) stats.itemStats.emptyItens += 1;
    }

    if (data.idLoja && data.data) inc(duplicateTrackers.lojaData, `${data.idLoja}|${data.data}`);
    if (data.idLojaOrigem && data.idLojaDestino && data.data) {
      inc(duplicateTrackers.transferencia, `${data.idLojaOrigem}|${data.idLojaDestino}|${data.data}`);
    }
    if (data.codigo) inc(duplicateTrackers.codigo, String(data.codigo).trim().toUpperCase());
    if (data.username) inc(duplicateTrackers.username, String(data.username).trim().toUpperCase());
  }

  stats.estimatedKb = Math.round(bytes / 1024);
  stats.avgDocBytes = docs.length ? Math.round(bytes / docs.length) : 0;
  for (const [nameKey, tracker] of Object.entries(duplicateTrackers)) {
    const dupes = Object.entries(tracker).filter(([, count]) => count > 1);
    if (dupes.length) stats.duplicateKeys[nameKey] = dupes.slice(0, 20);
  }
  for (const field of Object.values(stats.fields)) {
    field.presencePct = stats.total ? Math.round(field.count / stats.total * 10000) / 100 : 0;
    if (field.arrays.totalItems === 0 && field.arrays.maxItems === 0 && field.arrays.emptyArrays === 0) {
      delete field.arrays;
    }
  }
  return stats;
}

function collectReferences(collections) {
  const refs = {
    lojas: new Set((collections.loja || []).map(d => d.id)),
    produtos: new Set((collections.produto || []).map(d => d.id)),
    categorias: new Set((collections.categoria || []).map(d => d.id)),
    fornecedores: new Set((collections.fornecedor || []).map(d => d.id))
  };
  const result = {
    invalidLojaRefs: [],
    invalidProdutoRefs: [],
    invalidCategoriaRefs: [],
    invalidFornecedorRefs: [],
    produtosWithoutStock: 0,
    inactiveProductsWithStock: 0,
    zeroStockDocs: 0
  };

  const addInvalid = (target, collection, docId, field, value) => {
    target.push({ collection, docId, field, value });
  };

  for (const [collectionName, docs] of Object.entries(collections)) {
    for (const doc of docs) {
      const d = doc.data;
      if (d.idLoja && !refs.lojas.has(String(d.idLoja))) addInvalid(result.invalidLojaRefs, collectionName, doc.id, 'idLoja', d.idLoja);
      if (d.idLojaOrigem && !refs.lojas.has(String(d.idLojaOrigem))) addInvalid(result.invalidLojaRefs, collectionName, doc.id, 'idLojaOrigem', d.idLojaOrigem);
      if (d.idLojaDestino && !refs.lojas.has(String(d.idLojaDestino))) addInvalid(result.invalidLojaRefs, collectionName, doc.id, 'idLojaDestino', d.idLojaDestino);
      if (d.idProduto && !refs.produtos.has(String(d.idProduto))) addInvalid(result.invalidProdutoRefs, collectionName, doc.id, 'idProduto', d.idProduto);
      if (d.idProdutoEntrada && !refs.produtos.has(String(d.idProdutoEntrada))) addInvalid(result.invalidProdutoRefs, collectionName, doc.id, 'idProdutoEntrada', d.idProdutoEntrada);
      if (d.idProdutoSaida && !refs.produtos.has(String(d.idProdutoSaida))) addInvalid(result.invalidProdutoRefs, collectionName, doc.id, 'idProdutoSaida', d.idProdutoSaida);
      if (d.idCategoria && !refs.categorias.has(String(d.idCategoria))) addInvalid(result.invalidCategoriaRefs, collectionName, doc.id, 'idCategoria', d.idCategoria);
      if (d.idFornecedor && !refs.fornecedores.has(String(d.idFornecedor))) addInvalid(result.invalidFornecedorRefs, collectionName, doc.id, 'idFornecedor', d.idFornecedor);
      if (Array.isArray(d.itens)) {
        for (const item of d.itens) {
          if (item.idProduto && !refs.produtos.has(String(item.idProduto))) {
            addInvalid(result.invalidProdutoRefs, collectionName, doc.id, 'itens.idProduto', item.idProduto);
          }
        }
      }
    }
  }

  const productsWithStock = new Set();
  const activeProducts = new Map((collections.produto || []).map(d => [d.id, d.data.ativo]));
  for (const stock of collections.estoques || []) {
    if (stock.data.quantidade === 0) result.zeroStockDocs += 1;
    if (stock.data.idProduto) {
      productsWithStock.add(String(stock.data.idProduto));
      if (activeProducts.get(String(stock.data.idProduto)) === false && stock.data.quantidade > 0) {
        result.inactiveProductsWithStock += 1;
      }
    }
  }
  for (const product of collections.produto || []) {
    if (!productsWithStock.has(product.id)) result.produtosWithoutStock += 1;
  }

  result.invalidLojaRefs = result.invalidLojaRefs.slice(0, 100);
  result.invalidProdutoRefs = result.invalidProdutoRefs.slice(0, 100);
  result.invalidCategoriaRefs = result.invalidCategoriaRefs.slice(0, 100);
  result.invalidFornecedorRefs = result.invalidFornecedorRefs.slice(0, 100);
  return result;
}

async function main() {
  const collectionRefs = await db.listCollections();
  const names = collectionRefs.map(c => c.id).sort();
  const collections = {};
  for (const name of names) {
    process.stderr.write(`Lendo ${name}...\n`);
    collections[name] = await loadCollection(name);
  }

  const summary = {};
  for (const [name, docs] of Object.entries(collections)) {
    summary[name] = summarizeCollection(name, docs);
  }

  const output = {
    generatedAt: new Date().toISOString(),
    collections: summary,
    references: collectReferences(collections)
  };

  const outPath = path.join(process.cwd(), 'firestore-audit-full.json');
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.log(JSON.stringify(output, null, 2));
  process.stderr.write(`Arquivo gerado: ${outPath}\n`);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
