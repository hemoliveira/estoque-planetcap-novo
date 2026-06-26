/**
 * Restaura as permissoes de loja dos usuarios a partir da tabela MySQL USUARIO_LOJA.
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

const sqlPath = path.join(process.cwd(), 'planetcap3 20260623 0823.sql');
if (!fs.existsSync(sqlPath)) {
  console.error(`Dump SQL nao encontrado: ${sqlPath}`);
  process.exit(1);
}

initializeApp({ credential: cert(credentialPath), projectId: 'estoque-planetcap' });
const db = getFirestore();

function timestampForFilename() {
  return new Date().toISOString().replace(/[:.]/g, '-');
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

function parseUsuarioLoja(sql) {
  const match = sql.match(/INSERT INTO `USUARIO_LOJA`[\s\S]*?VALUES\s*([\s\S]*?);/);
  if (!match) return [];

  return [...match[1].matchAll(/\((\d+),\s*(\d+),\s*(\d+)\)/g)].map(row => ({
    id: row[1],
    idUsuario: row[2],
    idLoja: row[3]
  }));
}

async function backupUsers(docs, updates) {
  const backupDir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const outPath = path.join(backupDir, `usuarios-lojas-backup-${timestampForFilename()}.json`);
  const payload = {
    generatedAt: new Date().toISOString(),
    collection: 'usuario',
    reason: 'restauracao do campo lojas a partir da tabela MySQL USUARIO_LOJA',
    total: docs.length,
    docs: docs.map(doc => ({
      id: doc.id,
      before: serialize(doc.data()),
      update: updates[doc.id] || { lojas: [] }
    }))
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`Backup gerado: ${outPath}`);
}

async function main() {
  const [usersSnap, lojasSnap] = await Promise.all([
    db.collection('usuario').get(),
    db.collection('loja').get()
  ]);

  const lojaIdsAtivas = new Set(lojasSnap.docs.map(doc => doc.id));
  const rows = parseUsuarioLoja(fs.readFileSync(sqlPath, 'utf8'));
  const lojasPorUsuario = new Map();

  for (const row of rows) {
    if (!lojaIdsAtivas.has(row.idLoja)) continue;
    if (!lojasPorUsuario.has(row.idUsuario)) lojasPorUsuario.set(row.idUsuario, new Set());
    lojasPorUsuario.get(row.idUsuario).add(row.idLoja);
  }

  const updates = {};
  for (const doc of usersSnap.docs) {
    const idMysql = String(doc.data().id_mysql || doc.id);
    const lojas = [...(lojasPorUsuario.get(idMysql) || [])].sort((a, b) => Number(a) - Number(b));
    updates[doc.id] = { lojas };
  }

  console.log(`Usuarios atuais: ${usersSnap.size}`);
  console.log(`Lojas ativas: ${[...lojaIdsAtivas].sort((a, b) => Number(a) - Number(b)).join(', ')}`);
  usersSnap.docs.forEach(doc => {
    const d = doc.data();
    console.log(`- ${doc.id} ${d.username}: ${updates[doc.id].lojas.join(',') || '(sem lojas historicas)'}`);
  });

  await backupUsers(usersSnap.docs, updates);

  let batch = db.batch();
  let count = 0;
  for (const doc of usersSnap.docs) {
    batch.update(doc.ref, updates[doc.id]);
    count++;
    if (count % 450 === 0) {
      await batch.commit();
      batch = db.batch();
    }
  }
  if (count % 450 !== 0) await batch.commit();

  console.log(`OK: campo lojas atualizado em ${count} usuarios.`);
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
