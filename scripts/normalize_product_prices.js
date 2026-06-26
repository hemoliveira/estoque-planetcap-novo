/**
 * Faz backup e normaliza campos de preco de produto para number.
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

const SQL_CORRECTIONS = {
  '4409': { codigo: '1689', descricao: '1689 - DIVERSOS DE R$20,00', valorCusto: 6, valorVenda: 20, idFornecedor: '16', ativo: true, idCategoria: '13' },
  '6485': { codigo: '2505', descricao: 'FLORES DIVERSAS A 12,00', valorCusto: 4, valorVenda: 12, idFornecedor: '15', ativo: true, idCategoria: '15' },
  '6486': { codigo: '2506', descricao: 'FLORES DIVERSAS A 19,00', valorCusto: 7, valorVenda: 19, idFornecedor: '15', ativo: true, idCategoria: '15' },
  '6561': { codigo: '1225', descricao: 'BONES DIVERSOS 39,00', valorCusto: 14, valorVenda: 39, idFornecedor: '31', ativo: true, idCategoria: '1' },
  '9056': { codigo: '2362', descricao: '8367 - VISEIRA BRANCA C/ FIOS DOURADOS, ILHOS E DUAS FAIXAS', valorCusto: 57.9, valorVenda: 129, idFornecedor: '69', ativo: true, idCategoria: '22' },
  '9616': { codigo: '13141', descricao: '65528,007 CALCINHA ASA DELTA ESTAMPADA COMPOSE M/G', valorCusto: 62.9, valorVenda: 159, idFornecedor: '186', ativo: true, idCategoria: '3' }
};

function timestampForFilename() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function parseMoney(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/['"]/g, '').replace(/\./g, '').replace(',', '.');
  if (normalized === '') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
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

async function backupDocs(items) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `produto-precos-string-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    collection: 'produto',
    reason: 'normalizacao de valorCusto/valorVenda string para number',
    total: items.length,
    docs: items.map(item => ({
      id: item.doc.id,
      before: serialize(item.before),
      update: item.update
    }))
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`Backup gerado: ${outPath}`);
}

async function main() {
  const [snap, categoriasSnap, fornecedoresSnap] = await Promise.all([
    db.collection('produto').get(),
    db.collection('categoria').get(),
    db.collection('fornecedor').get()
  ]);
  const categoriaMap = {};
  const fornecedorMap = {};
  categoriasSnap.forEach(doc => { categoriaMap[doc.id] = doc.data().nome || ''; });
  fornecedoresSnap.forEach(doc => { fornecedorMap[doc.id] = doc.data().nome || ''; });
  const targets = [];

  snap.forEach(doc => {
    const data = doc.data();
    const update = {};

    if (SQL_CORRECTIONS[doc.id]) {
      Object.assign(update, SQL_CORRECTIONS[doc.id]);
      update.categoriaNome = categoriaMap[update.idCategoria] || '';
      update.fornecedorNome = fornecedorMap[update.idFornecedor] || '';
    } else if (typeof data.valorCusto === 'string') {
      const parsed = parseMoney(data.valorCusto);
      if (parsed === null) throw new Error(`valorCusto invalido em produto ${doc.id}: ${data.valorCusto}`);
      update.valorCusto = parsed;
    }

    if (typeof data.valorVenda === 'string') {
      const parsed = parseMoney(data.valorVenda);
      if (parsed === null) throw new Error(`valorVenda invalido em produto ${doc.id}: ${data.valorVenda}`);
      update.valorVenda = parsed;
    }

    if (Object.keys(update).length > 0) {
      targets.push({ doc, before: data, update });
    }
  });

  console.log(`Produtos encontrados para normalizacao: ${targets.length}`);
  if (targets.length === 0) {
    console.log('Nada a normalizar.');
    return;
  }

  await backupDocs(targets);

  let batch = db.batch();
  let count = 0;
  let total = 0;
  for (const item of targets) {
    batch.update(item.doc.ref, item.update);
    count += 1;
    total += 1;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();

  console.log(`OK: ${total} produtos normalizados.`);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
