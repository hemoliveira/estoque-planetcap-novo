/**
 * Faz backup e remove usuarios sem acesso ha mais de 90 dias, mantendo Brisa.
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

const USERS_TO_DELETE = new Set([
  'samira',
  'saleti',
  'lilian',
  'erica',
  'ghesika',
  'priscilla',
  'esteffany'
]);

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

async function backupUsers(users) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `usuarios-inativos-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    reason: 'exclusao de usuarios sem acesso ha mais de 90 dias, mantendo Brisa',
    total: users.length,
    docs: users.map(doc => ({ id: doc.id, data: serialize(doc.data()) }))
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`Backup gerado: ${outPath}`);
}

async function main() {
  const snap = await db.collection('usuario').get();
  const targets = snap.docs.filter(doc => USERS_TO_DELETE.has(String(doc.data().username || '').toLowerCase()));

  console.log(`Usuarios encontrados para exclusao: ${targets.length}`);
  targets.forEach(doc => console.log(`- ${doc.id}: ${doc.data().username}`));

  if (targets.length === 0) {
    console.log('Nada a deletar.');
    return;
  }

  await backupUsers(targets);

  let batch = db.batch();
  for (const doc of targets) {
    batch.delete(doc.ref);
  }
  await batch.commit();
  console.log(`OK: ${targets.length} usuarios removidos.`);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
