/**
 * Manutencao pos-auditoria Firestore.
 *
 * Operacoes:
 * - backup: exporta todas as colecoes raiz para JSON local.
 * - cleanup: remove o produto invalido `ID` e estoques das lojas 5/6.
 * - backfill-usuario-acesso-ttl: preenche deleteAt em usuario_acesso.
 * - run-all: executa backup, cleanup e backfill nessa ordem.
 */
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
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

const BACKUP_DIR = path.join(process.cwd(), 'backups');
const RETENTION_DAYS = 90;

function timestampForFilename() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function serialize(value) {
  if (value instanceof Date) {
    return { __type: 'Date', value: value.toISOString() };
  }
  if (value && typeof value.toDate === 'function') {
    return { __type: 'Timestamp', value: value.toDate().toISOString() };
  }
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialize(v)]));
  }
  return value;
}

function parseAccessDate(value) {
  if (!value) return null;
  if (value && typeof value.toDate === 'function') return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === 'string') {
    const normalized = value.includes('T') ? value : value.replace(' ', 'T');
    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function addDays(date, days) {
  const result = new Date(date.getTime());
  result.setDate(result.getDate() + days);
  return result;
}

async function commitBatch(batch, count) {
  if (count > 0) await batch.commit();
}

async function backupCollections() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const outPath = path.join(BACKUP_DIR, `firestore-backup-${timestampForFilename()}.json`);
  const collectionRefs = await db.listCollections();
  const collectionNames = collectionRefs.map(ref => ref.id).sort();
  const backup = {
    generatedAt: new Date().toISOString(),
    projectId: 'estoque-planetcap',
    collections: {}
  };

  for (const name of collectionNames) {
    process.stderr.write(`Exportando ${name}...\n`);
    const snap = await db.collection(name).get();
    backup.collections[name] = snap.docs.map(doc => ({
      id: doc.id,
      data: serialize(doc.data())
    }));
  }

  fs.writeFileSync(outPath, JSON.stringify(backup, null, 2));
  console.log(`Backup gerado: ${outPath}`);
  return outPath;
}

async function deleteInvalidProduct() {
  const ref = db.collection('produto').doc('`ID`');
  const snap = await ref.get();
  if (!snap.exists) {
    console.log('Produto invalido `ID` nao encontrado. Nada a remover.');
    return 0;
  }
  await ref.delete();
  console.log('Produto invalido `ID` removido.');
  return 1;
}

async function deleteInvalidStoreStocks() {
  const invalidStores = ['5', '6'];
  let total = 0;

  for (const lojaId of invalidStores) {
    const snap = await db.collection('estoques').where('idLoja', '==', lojaId).get();
    let batch = db.batch();
    let count = 0;
    for (const doc of snap.docs) {
      batch.delete(doc.ref);
      count += 1;
      total += 1;
      if (count >= 400) {
        await batch.commit();
        batch = db.batch();
        count = 0;
      }
    }
    await commitBatch(batch, count);
    console.log(`Estoques da loja ${lojaId} removidos: ${snap.size}`);
  }

  return total;
}

async function cleanup() {
  const removedProduct = await deleteInvalidProduct();
  const removedStocks = await deleteInvalidStoreStocks();
  console.log(`Cleanup concluido. Produtos removidos: ${removedProduct}. Estoques removidos: ${removedStocks}.`);
}

async function backfillUsuarioAcessoTtl() {
  const snap = await db.collection('usuario_acesso').get();
  let batch = db.batch();
  let count = 0;
  let updated = 0;
  let skippedWithoutDate = 0;

  for (const doc of snap.docs) {
    const data = doc.data();
    if (data.deleteAt !== undefined) continue;

    const accessDate = parseAccessDate(data.data || data.DATA);
    if (!accessDate) {
      skippedWithoutDate += 1;
      continue;
    }

    batch.update(doc.ref, {
      deleteAt: Timestamp.fromDate(addDays(accessDate, RETENTION_DAYS))
    });
    count += 1;
    updated += 1;

    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }

  await commitBatch(batch, count);
  console.log(`Backfill usuario_acesso concluido. Atualizados: ${updated}. Ignorados sem data valida: ${skippedWithoutDate}.`);
}

async function main() {
  const action = process.argv[2] || 'run-all';
  if (action === 'backup') {
    await backupCollections();
    return;
  }
  if (action === 'cleanup') {
    await cleanup();
    return;
  }
  if (action === 'backfill-usuario-acesso-ttl') {
    await backfillUsuarioAcessoTtl();
    return;
  }
  if (action === 'run-all') {
    await backupCollections();
    await cleanup();
    await backfillUsuarioAcessoTtl();
    return;
  }

  console.error(`Acao invalida: ${action}`);
  process.exit(1);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
