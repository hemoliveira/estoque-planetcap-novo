/**
 * analyze_firestore.js
 * Analisa estrutura e dados das colecoes do Firestore para relatorio de performance.
 */
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

let credentialPath = null;
const possiblePaths = [
  path.join(__dirname, '../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json'),
  './estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json',
];
for (const p of possiblePaths) {
  if (fs.existsSync(p)) { credentialPath = p; break; }
}
if (!credentialPath) { console.error('Credencial nao encontrada!'); process.exit(1); }

initializeApp({ credential: cert(credentialPath), projectId: 'estoque-planetcap' });
const db = getFirestore();

const COLECOES = ['estoques', 'entradas', 'transferencias', 'movimentacoes', 'produto', 'loja', 'usuario', 'categorias', 'fornecedores', 'contagens', 'danificados', 'trocas', 'previsao'];

function analisarCampos(docs) {
  const campos = {};
  const tiposCampos = {};
  for (const doc of docs) {
    const d = doc.data();
    for (const [k, v] of Object.entries(d)) {
      campos[k] = (campos[k] || 0) + 1;
      const tipo = v === null ? 'null' : v instanceof Date || (v && v.toDate) ? 'timestamp' : typeof v;
      if (!tiposCampos[k]) tiposCampos[k] = {};
      tiposCampos[k][tipo] = (tiposCampos[k][tipo] || 0) + 1;
    }
  }
  return { campos, tiposCampos };
}

async function analisarColecao(nome) {
  try {
    const snap = await db.collection(nome).get();
    const docs = snap.docs;
    const total = docs.length;
    if (total === 0) return { nome, total: 0, campos: {}, amostra: [] };

    // Analisa campos em amostra
    const amostra = docs.slice(0, Math.min(200, total));
    const { campos, tiposCampos } = analisarCampos(amostra);

    // Detectar documentos com campos nulos/vazios criticos
    let semIdLoja = 0, semIdProduto = 0, qtdZero = 0, qtdNegativa = 0;
    for (const doc of docs) {
      const d = doc.data();
      if ('idLoja' in d && !d.idLoja) semIdLoja++;
      if ('idProduto' in d && !d.idProduto) semIdProduto++;
      if ('quantidade' in d) {
        if ((d.quantidade || 0) === 0) qtdZero++;
        if ((d.quantidade || 0) < 0) qtdNegativa++;
      }
    }

    // Distribuicao por loja (se campo existir)
    let distribuicaoPorLoja = {};
    for (const doc of docs) {
      const d = doc.data();
      if (d.idLoja !== undefined) {
        distribuicaoPorLoja[d.idLoja] = (distribuicaoPorLoja[d.idLoja] || 0) + 1;
      }
      if (d.lojaId !== undefined) {
        distribuicaoPorLoja[d.lojaId] = (distribuicaoPorLoja[d.lojaId] || 0) + 1;
      }
    }

    // Tamanho medio do documento
    let totalBytes = 0;
    for (const doc of amostra) {
      totalBytes += JSON.stringify(doc.data()).length;
    }
    const bytesMediano = Math.round(totalBytes / amostra.length);

    return {
      nome,
      total,
      camposDetectados: Object.keys(campos).length,
      campos: Object.entries(campos).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([k,v])=>({campo:k, presenca: Math.round(v/amostra.length*100)+'%', tipos: tiposCampos[k]})),
      alertas: { semIdLoja, semIdProduto, qtdZero, qtdNegativa },
      distribuicaoPorLoja: Object.entries(distribuicaoPorLoja).sort((a,b)=>b[1]-a[1]).slice(0,10),
      bytesMediano,
      estimativaTamanhoKB: Math.round(total * bytesMediano / 1024),
    };
  } catch(e) {
    return { nome, erro: e.message };
  }
}

async function main() {
  console.log('\n=== ANALISE DO BANCO DE DADOS FIRESTORE ===\n');
  const resultado = {};
  for (const col of COLECOES) {
    process.stdout.write(`Analisando "${col}"... `);
    const r = await analisarColecao(col);
    resultado[col] = r;
    if (r.erro) {
      console.log(`ERRO: ${r.erro}`);
    } else {
      console.log(`${r.total} docs | ~${r.bytesMediano} bytes/doc | ~${r.estimativaTamanhoKB} KB total`);
    }
  }

  console.log('\n=== RELATORIO COMPLETO ===\n');
  console.log(JSON.stringify(resultado, null, 2));
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
