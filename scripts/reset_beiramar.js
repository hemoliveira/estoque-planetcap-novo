/**
 * reset_beiramar.js
 *
 * FASE 1 (--dry-run): apenas conta e exibe o que seria afetado, SEM alterar nada.
 * FASE 2 (sem flag):  executa as deleções/zeramentos aprovados.
 *
 * Coleções afetadas:
 *   - estoques      → documentos onde idLoja === lojaId  (zera quantidade → 0)
 *   - entradas      → documentos onde idLoja === lojaId  (DELETE)
 *   - transferencias→ documentos onde idLojaOrigem === lojaId OU idLojaDestino === lojaId (DELETE)
 *
 * Coleções PRESERVADAS:
 *   - movimentacoes  (registros financeiros de movimento — NÃO tocados)
 *   - produto, loja, usuario, categorias, fornecedores, contagens, danificados, trocas, etc.
 *
 * Uso:
 *   node scripts/reset_beiramar.js --dry-run    <- relatório
 *   node scripts/reset_beiramar.js              <- execução real
 */

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

const DRY_RUN = process.argv.includes('--dry-run');

// Credenciais
let credentialPath = null;
const possiblePaths = [
  path.join(__dirname, '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  path.join(__dirname, './estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  './estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json',
];
for (const p of possiblePaths) {
  if (fs.existsSync(p)) { credentialPath = p; break; }
}
if (!credentialPath) {
  console.error('Erro: credencial Firebase Admin SDK nao encontrada!');
  process.exit(1);
}

initializeApp({ credential: cert(credentialPath), projectId: 'estoque-planetcap' });
const db = getFirestore();

async function deletarEmLotes(docs, label) {
  let batch = db.batch();
  let count = 0;
  let total = 0;
  for (const doc of docs) {
    batch.delete(doc.ref);
    count++;
    total++;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
  return total;
}

async function zerarEstoquesEmLotes(docs) {
  let batch = db.batch();
  let count = 0;
  let total = 0;
  for (const doc of docs) {
    batch.update(doc.ref, { quantidade: 0 });
    count++;
    total++;
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
  return total;
}

async function main() {
  console.log('');
  console.log('===========================================================');
  console.log(DRY_RUN
    ? '  MODO DRY-RUN -- nenhuma alteracao sera feita'
    : '  MODO EXECUCAO -- alteracoes PERMANENTES no banco!');
  console.log('===========================================================');
  console.log('');

  // 1. Localizar a loja "Beiramar"
  console.log('Localizando loja Beiramar...');
  const lojaSnap = await db.collection('loja').get();
  let lojaId = null;
  let lojaNome = null;
  lojaSnap.forEach(doc => {
    const d = doc.data();
    const nome = String(d.nome || d.descricao || '').toLowerCase();
    if (nome.includes('beiramar') || nome.includes('beira mar') || nome.includes('beira-mar')) {
      lojaId = doc.id;
      lojaNome = d.nome || d.descricao || doc.id;
    }
  });

  if (!lojaId) {
    console.error('Loja "Beiramar" nao encontrada! Verifique o nome no Firestore.');
    process.exit(1);
  }
  console.log('Loja encontrada: "' + lojaNome + '" (id: ' + lojaId + ')');
  console.log('');

  // 2. Consultar estoques
  console.log('Consultando colecao "estoques"...');
  const estoquesSnap = await db.collection('estoques').where('idLoja', '==', lojaId).get();
  const estoqueDocs = estoquesSnap.docs;
  const estoquesComQtd = estoqueDocs.filter(d => (d.data().quantidade || 0) > 0);
  const totalEstoqueItens = estoqueDocs.reduce((s, d) => s + (d.data().quantidade || 0), 0);

  // 3. Consultar entradas
  console.log('Consultando colecao "entradas"...');
  const entradasSnap = await db.collection('entradas').where('idLoja', '==', lojaId).get();
  const entradasDocs = entradasSnap.docs;

  // 4. Consultar transferencias
  console.log('Consultando colecao "transferencias"...');
  const [transOrigSnap, transDestSnap] = await Promise.all([
    db.collection('transferencias').where('idLojaOrigem', '==', lojaId).get(),
    db.collection('transferencias').where('idLojaDestino', '==', lojaId).get()
  ]);
  const transIds = new Set();
  const transDocs = [];
  for (const doc of [...transOrigSnap.docs, ...transDestSnap.docs]) {
    if (!transIds.has(doc.id)) { transIds.add(doc.id); transDocs.push(doc); }
  }

  // 5. Movimentacoes (preservadas — so contar)
  console.log('Consultando "movimentacoes" (serao preservadas)...');
  const movsSnap = await db.collection('movimentacoes').where('idLoja', '==', lojaId).get();

  // Relatorio
  console.log('');
  console.log('===========================================================');
  console.log('       RELATORIO DE IMPACTO -- LOJA ' + lojaNome.toUpperCase());
  console.log('===========================================================');
  console.log('');
  console.log('  ACAO: Zerar quantidade -> 0');
  console.log('  estoques (total de docs)  : ' + estoqueDocs.length);
  console.log('  estoques com qtd > 0      : ' + estoquesComQtd.length);
  console.log('  total de unidades a zerar : ' + totalEstoqueItens);
  console.log('');
  console.log('  ACAO: Deletar documentos');
  console.log('  entradas                  : ' + entradasDocs.length + ' docs');
  console.log('  transferencias            : ' + transDocs.length + ' docs');
  console.log('');
  console.log('  PRESERVADO (sem alteracao)');
  console.log('  movimentacoes             : ' + movsSnap.size + ' docs -- OK');
  console.log('');

  // Detalhar produtos com estoque > 0
  if (estoquesComQtd.length > 0) {
    console.log('  Produtos com estoque > 0 que serao zerados:');
    for (const doc of estoquesComQtd) {
      const e = doc.data();
      let nome = e.idProduto;
      try {
        const prod = await db.collection('produto').doc(e.idProduto).get();
        if (prod.exists) nome = prod.data().codigo + ' -- ' + prod.data().descricao;
      } catch(_) {}
      console.log('    - ' + nome + ': ' + e.quantidade + ' un');
    }
    console.log('');
  }

  if (DRY_RUN) {
    console.log('===========================================================');
    console.log('  DRY-RUN concluido. Nenhuma alteracao foi feita.');
    console.log('  Para executar: node scripts/reset_beiramar.js');
    console.log('===========================================================');
    console.log('');
    return;
  }

  // Execucao real
  console.log('===========================================================');
  console.log('  Iniciando execucao...');
  console.log('===========================================================');
  console.log('');

  if (estoqueDocs.length > 0) {
    const zerados = await zerarEstoquesEmLotes(estoqueDocs);
    console.log('OK: ' + zerados + ' documentos de estoque zerados.');
  } else {
    console.log('Nenhum documento de estoque para zerar.');
  }

  if (entradasDocs.length > 0) {
    const deletadas = await deletarEmLotes(entradasDocs, 'entradas');
    console.log('OK: ' + deletadas + ' entradas deletadas.');
  } else {
    console.log('Nenhuma entrada encontrada.');
  }

  if (transDocs.length > 0) {
    const deletadas = await deletarEmLotes(transDocs, 'transferencias');
    console.log('OK: ' + deletadas + ' transferencias deletadas.');
  } else {
    console.log('Nenhuma transferencia encontrada.');
  }

  console.log('');
  console.log('===========================================================');
  console.log('  EXECUCAO CONCLUIDA COM SUCESSO');
  console.log('===========================================================');
  console.log('');
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Erro durante execucao:', err);
    process.exit(1);
  });
