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

async function checkInactiveStocks() {
  console.log('Buscando estoques e produtos...');
  const [stocksSnap, productsSnap] = await Promise.all([
    db.collection('estoques').get(),
    db.collection('produto').get()
  ]);

  const inactiveProducts = new Map();
  productsSnap.forEach(doc => {
    const data = doc.data();
    if (data.ativo === false) {
      inactiveProducts.set(doc.id, data);
    }
  });

  console.log(`Produtos inativos carregados: ${inactiveProducts.size}`);

  const positiveInactiveStocks = [];
  stocksSnap.forEach(doc => {
    const data = doc.data();
    const productId = String(data.idProduto);
    const product = inactiveProducts.get(productId);
    
    if (product && Number(data.quantidade || 0) > 0) {
      positiveInactiveStocks.push({
        stockId: doc.id,
        productId: productId,
        quantidade: data.quantidade,
        idLoja: data.idLoja,
        descricao: product.descricao
      });
    }
  });

  console.log('\n=== Resultados ===');
  console.log(`Documentos de estoque com produto inativo e quantidade positiva: ${positiveInactiveStocks.length}`);
  if (positiveInactiveStocks.length > 0) {
    console.log('Amostra de itens encontrados:');
    positiveInactiveStocks.slice(0, 10).forEach(item => {
      console.log(`- Estoque Doc ID: ${item.stockId} | Produto ID: ${item.productId} (${item.descricao}) | Loja ID: ${item.idLoja} | Qtd: ${item.quantidade}`);
    });
  } else {
    console.log('Nenhum item encontrado no banco de dados ativo!');
  }
}

checkInactiveStocks().catch(console.error);
