#!/usr/bin/env node
// migrate.js — Script de migração única para corrigir documentos existentes no Firestore
// Execução: node functions/migrate.js
//
// M1: embute `descricao` nos itens[] de todas as coleções transacionais
// M2: embute `codigoEntrada` e `codigoSaida` nas trocas existentes
// M4: adiciona ordem, conserto, planet, email nos documentos de loja

const path = require("path");
const keyPath = path.join(__dirname, "..", "estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;

const admin = require("firebase-admin");
admin.initializeApp();
const db = admin.firestore();

// ── Dados das lojas extraídos do SQL ──────────────────────────────────────────
// Mapeamento por NOME (chave usada no Firestore) → campos ausentes
const LOJA_META = {
  "Beiramar":         { ordem: 2, email: "beiramar@planetcap.com.br" },
  "Villa Romana":     { ordem: 5, email: "" },
  "Mueller":          { ordem: 4, email: "mueller@planetcap.com.br" },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

async function getAllDocs(collectionName) {
  const docs = [];
  let lastSnap = null;
  process.stdout.write(`  Lendo ${collectionName}...`);
  while (true) {
    let q = db.collection(collectionName)
      .orderBy(admin.firestore.FieldPath.documentId())
      .limit(500);
    if (lastSnap) q = q.startAfter(lastSnap);
    const snap = await q.get();
    if (snap.empty) break;
    snap.docs.forEach(d => docs.push(d));
    lastSnap = snap.docs[snap.docs.length - 1];
    process.stdout.write(` ${docs.length}`);
    if (snap.docs.length < 500) break;
  }
  console.log(` → ${docs.length} docs`);
  return docs;
}

async function fetchProdutosByIds(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const map = {};
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    const snap = await db.collection("produto")
      .where(admin.firestore.FieldPath.documentId(), "in", chunk)
      .get();
    snap.forEach(d => { map[d.id] = d.data(); });
  }
  return map;
}

async function commitBatches(writes) {
  let done = 0;
  for (let i = 0; i < writes.length; i += 500) {
    const batch = db.batch();
    writes.slice(i, i + 500).forEach(({ ref, data }) => batch.update(ref, data));
    await batch.commit();
    done += Math.min(500, writes.length - i);
    console.log(`    Gravados ${done}/${writes.length}`);
  }
}

// ── M4: Lojas ─────────────────────────────────────────────────────────────────
async function migrateLoja() {
  console.log("\n[M4] Atualizando lojas (ordem, conserto, planet, email)...");
  const snap = await db.collection("loja").get();
  const writes = [];

  snap.forEach(doc => {
    const d = doc.data();
    if (d.ordem !== undefined) {
      console.log(`  Pulando '${d.nome}' — já migrado`);
      return;
    }
    const meta = LOJA_META[d.nome];
    if (!meta) {
      console.warn(`  AVISO: loja '${d.nome}' sem mapeamento no SQL — ignorada`);
      return;
    }
    writes.push({ ref: doc.ref, data: meta });
    console.log(`  Preparando '${d.nome}' → ordem=${meta.ordem}`);
  });

  if (writes.length === 0) {
    console.log("  Nenhuma loja precisa de atualização.");
    return;
  }
  await commitBatches(writes);
  console.log(`  [M4] ${writes.length} lojas atualizadas.`);
}

// ── M2: Trocas ────────────────────────────────────────────────────────────────
async function migrateTrocas() {
  console.log("\n[M2] Embutindo codigoEntrada/codigoSaida nas trocas...");
  const docs = await getAllDocs("trocas");

  const needLookup = new Set();
  docs.forEach(doc => {
    const d = doc.data();
    if (!d.codigoEntrada && d.idProdutoEntrada) needLookup.add(d.idProdutoEntrada);
    if (!d.codigoSaida  && d.idProdutoSaida)  needLookup.add(d.idProdutoSaida);
  });

  if (needLookup.size === 0) {
    console.log("  Nenhuma troca precisa de atualização.");
    return;
  }

  console.log(`  Buscando ${needLookup.size} produtos...`);
  const prodMap = await fetchProdutosByIds([...needLookup]);

  const writes = [];
  docs.forEach(doc => {
    const d = doc.data();
    const update = {};
    if (!d.codigoEntrada && d.idProdutoEntrada && prodMap[d.idProdutoEntrada]) {
      update.codigoEntrada = prodMap[d.idProdutoEntrada].codigo || "";
    }
    if (!d.codigoSaida && d.idProdutoSaida && prodMap[d.idProdutoSaida]) {
      update.codigoSaida = prodMap[d.idProdutoSaida].codigo || "";
    }
    if (Object.keys(update).length > 0) {
      writes.push({ ref: doc.ref, data: update });
    }
  });

  console.log(`  ${writes.length} trocas para atualizar`);
  if (writes.length > 0) await commitBatches(writes);
  console.log("  [M2] trocas concluído.");
}

// ── M1: itens[] com descricao ─────────────────────────────────────────────────
async function migrateItens(collectionName) {
  console.log(`\n[M1] Embutindo descricao nos itens de '${collectionName}'...`);
  const docs = await getAllDocs(collectionName);

  const needLookup = new Set();
  docs.forEach(doc => {
    (doc.data().itens || []).forEach(it => {
      if (it.idProduto && it.descricao === undefined) {
        needLookup.add(it.idProduto);
      }
    });
  });

  if (needLookup.size === 0) {
    console.log("  Nenhum item precisa de atualização.");
    return;
  }

  console.log(`  Buscando ${needLookup.size} produtos distintos...`);
  const prodMap = await fetchProdutosByIds([...needLookup]);

  const writes = [];
  let skipped = 0;
  docs.forEach(doc => {
    const itens = doc.data().itens || [];
    let changed = false;
    const newItens = itens.map(it => {
      if (it.idProduto && it.descricao === undefined) {
        const prod = prodMap[it.idProduto];
        if (prod) {
          changed = true;
          return { ...it, descricao: prod.descricao || "" };
        } else {
          skipped++;
        }
      }
      return it;
    });
    if (changed) {
      writes.push({ ref: doc.ref, data: { itens: newItens } });
    }
  });

  if (skipped > 0) {
    console.warn(`  AVISO: ${skipped} itens com idProduto não encontrado na coleção produto.`);
  }
  console.log(`  ${writes.length} documentos com itens para atualizar`);
  if (writes.length > 0) await commitBatches(writes);
  console.log(`  [M1] '${collectionName}' concluído.`);
}

// ── M5: Estoques ──────────────────────────────────────────────────────────────
async function migrateEstoques() {
  console.log("\n[M5] Normalizando IDs dos estoques para 'idLoja_idProduto'...");
  const docs = await getAllDocs("estoques");
  
  const correctIdMap = new Map();

  docs.forEach(doc => {
    const d = doc.data();
    const idLoja = d.idLoja;
    const idProduto = d.idProduto;
    if (!idLoja || !idProduto) {
      console.log(`  Pula doc inválido ${doc.id}`);
      return;
    }

    const correctId = `${idLoja}_${idProduto}`;
    const qty = Number(d.quantidade) || 0;

    if (!correctIdMap.has(correctId)) {
      correctIdMap.set(correctId, {
        idLoja,
        idProduto,
        quantidade: 0,
        toDelete: []
      });
    }

    const entry = correctIdMap.get(correctId);
    
    if (doc.id === correctId) {
      entry.quantidade += qty;
    } else {
      entry.quantidade += qty;
      entry.toDelete.push(doc.ref);
    }
  });

  let migratedCount = 0;
  let deletedCount = 0;
  const batchWrites = [];
  
  for (const [correctId, entry] of correctIdMap.entries()) {
    const correctRef = db.collection("estoques").doc(correctId);
    
    if (entry.toDelete.length > 0) {
      batchWrites.push({ action: 'set', ref: correctRef, data: { idLoja: entry.idLoja, idProduto: entry.idProduto, quantidade: entry.quantidade } });
      migratedCount++;
      
      entry.toDelete.forEach(oldRef => {
        batchWrites.push({ action: 'delete', ref: oldRef });
        deletedCount++;
      });
    }
  }

  if (batchWrites.length === 0) {
    console.log("  Todos os estoques já estão normalizados.");
    return;
  }

  console.log(`  Preparados ${migratedCount} novos/mesclados estoques e ${deletedCount} deleções de estoques antigos.`);
  
  let done = 0;
  for (let i = 0; i < batchWrites.length; i += 500) {
    const batch = db.batch();
    const chunk = batchWrites.slice(i, i + 500);
    chunk.forEach(op => {
      if (op.action === 'set') {
        batch.set(op.ref, op.data, { merge: true });
      } else if (op.action === 'delete') {
        batch.delete(op.ref);
      }
    });
    await batch.commit();
    done += chunk.length;
    console.log(`    Gravados ${done}/${batchWrites.length} operações`);
  }

  console.log(`  [M5] normalização concluída. ${migratedCount} estoques normalizados, ${deletedCount} obsoletos deletados.`);
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const runAll = args.length === 0;
  const run = tag => runAll || args.includes(tag);

  console.log("=== Migração Firestore — estoque-planetcap ===");
  console.log(`Credenciais: ${keyPath}\n`);

  if (run("m4")) await migrateLoja();
  if (run("m2")) await migrateTrocas();

  if (run("m1")) {
    for (const col of ["movimentacoes", "danificados", "entradas", "contagens", "transferencias", "previsoes"]) {
      await migrateItens(col);
    }
  }

  if (run("m5")) await migrateEstoques();

  console.log("\n=== Migração concluída ===");
  process.exit(0);
}

main().catch(err => {
  console.error("\nErro fatal:", err);
  process.exit(1);
});
