const express = require("express");
const router = express.Router();
const { 
  db, 
  getMapeamentosRelatorios, 
  normalizeFiltroId, 
  filtrarProdutoPorCadastro, 
  textoContem, 
  buscarEstoquesPorProdutos, 
  buscarProdutosPorIds, 
  resolveDateRange, 
  resolveLojaIdByNomeOuId,
  obterResumoFinanceiro 
} = require("./helpers");

// Helper para processar itens acumulados por produto em relatórios
const processAcumuladoPorProduto = async (collectionName, req, res) => {
  try {
    const { CODIGO, FORNECEDOR, FORNECEDOR_ID, CATEGORIA, CATEGORIA_ID, DATA_INICIAL, DATA_FINAL, LOJA } = req.body;
    const { catMap, fornMap, fornOrdem, lojasList, lojaMap } = await getMapeamentosRelatorios();
    const categoriaId = normalizeFiltroId(CATEGORIA_ID);
    const fornecedorId = normalizeFiltroId(FORNECEDOR_ID);
    const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    let query = db.collection(collectionName)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);

    if (lojaIdFiltro) {
      query = query.where("idLoja", "==", lojaIdFiltro);
    }

    const snap = await query
      .orderBy("data", "desc")
      .get();

    const acumulado = {}; // { idProduto: { idLoja: quantidade } }
    snap.forEach(doc => {
      const d = doc.data();
      const lNome = lojaMap[d.idLoja] || "";
      if (!lojaIdFiltro && LOJA && LOJA !== "" && lNome.toLowerCase() !== LOJA.toLowerCase() && d.idLoja !== LOJA) return;

      if (d.itens) {
        d.itens.forEach(it => {
          if (!acumulado[it.idProduto]) acumulado[it.idProduto] = {};
          acumulado[it.idProduto][d.idLoja] = (acumulado[it.idProduto][d.idLoja] || 0) + (it.quantidade || 0);
        });
      }
    });

    const prodDocs = await buscarProdutosPorIds(Object.keys(acumulado));
    const results = [];
    prodDocs.forEach(d => {
      const p = d.data();
      if (!acumulado[d.id]) return; // só produtos que tiveram movimentação no período

      const catNome = catMap[p.idCategoria] || "";
      const fornNome = fornMap[p.idFornecedor] || "";

      if (categoriaId && p.idCategoria !== categoriaId) return;
      if (fornecedorId && p.idFornecedor !== fornecedorId) return;
      if (!textoContem(p.codigo, CODIGO)) return;
      if (!fornecedorId && !textoContem(fornNome, FORNECEDOR)) return;
      if (!categoriaId && !textoContem(catNome, CATEGORIA)) return;

      const lojaValores = {};
      let total = 0;
      lojasList.forEach(l => {
        const val = acumulado[d.id][l.id] || 0;
        lojaValores[l.nome] = val;
        total += val;
      });

      if (total === 0) return;

      results.push({
        id: d.id,
        codigo: p.codigo,
        descricao: p.descricao,
        fornecedor: fornNome,
        ordemFornecedor: fornOrdem[p.idFornecedor] || 999,
        valorCusto: p.valorCusto || 0,
        valorVenda: p.valorVenda || 0,
        lojas: lojaValores,
        total
      });
    });

    results.sort((a, b) => {
      if (a.ordemFornecedor !== b.ordemFornecedor) return a.ordemFornecedor - b.ordemFornecedor;
      return a.codigo.localeCompare(b.codigo);
    });

    res.json({ lojas: lojasList, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
};

// 8.1. Relatório de Estoque Geral
router.post("/estoque-geral", async (req, res) => {
  try {
    const { CODIGO, DESCRICAO, CATEGORIA, CATEGORIA_ID, FORNECEDOR, FORNECEDOR_ID, ATIVO, PERIODO, LOJA_ID } = req.body;
    const categoriaId = normalizeFiltroId(CATEGORIA_ID);
    const fornecedorId = normalizeFiltroId(FORNECEDOR_ID);

    let produtosQuery = db.collection("produto");
    produtosQuery = filtrarProdutoPorCadastro(produtosQuery, {
      categoriaId,
      fornecedorId,
      ativo: ATIVO ? ATIVO === "Sim" : true
    });

    // Busca mapeamentos (com cache) e produtos em paralelo
    const [mapeamentos, prodSnap] = await Promise.all([
      getMapeamentosRelatorios(),
      produtosQuery.get()
    ]);
    const { catMap, fornMap, fornOrdem, lojasList, lojaMap } = mapeamentos;
    console.log("DEBUG: LOJA_ID received in body =", LOJA_ID);
    const lojaId = resolveLojaIdByNomeOuId(LOJA_ID, lojaMap);
    console.log("DEBUG: lojaId resolved =", lojaId);
    const lojasFiltered = lojaId ? lojasList.filter(l => l.id === lojaId) : lojasList;
    console.log("DEBUG: lojasFiltered =", lojasFiltered.map(l => l.nome));

    let produtos = [];
    prodSnap.forEach(d => {
      const p = d.data();
      const catNome = catMap[p.idCategoria] || "";
      const fornNome = fornMap[p.idFornecedor] || "";
      const ativoSimNao = p.ativo ? "Sim" : "Não";

      if (!textoContem(p.codigo, CODIGO)) return;
      if (!textoContem(p.descricao, DESCRICAO)) return;
      if (!categoriaId && !textoContem(catNome, CATEGORIA)) return;
      if (!fornecedorId && !textoContem(fornNome, FORNECEDOR)) return;
      if (ATIVO && ativoSimNao !== ATIVO) return;
      if (!ATIVO && !p.ativo) return; // por padrão no PHP mostra apenas os ativos se não filtrado

      produtos.push({
        id: d.id,
        codigo: p.codigo,
        descricao: p.descricao,
        valorCusto: p.valorCusto || 0,
        valorVenda: p.valorVenda || 0,
        categoria: catNome,
        fornecedor: fornNome,
        ordemFornecedor: fornOrdem[p.idFornecedor] || 999
      });
    });

    // Buscar estoque e vendas do período (opcional) de forma concorrente
    const promises = [buscarEstoquesPorProdutos(produtos.map(p => p.id))];
    if (PERIODO) {
      const meses = parseInt(PERIODO) || 3;
      const dataF = new Date();
      const dataI = new Date();
      dataI.setMonth(dataI.getMonth() - meses);
      const dataIStr = dataI.toISOString().split('T')[0];
      const dataFStr = dataF.toISOString().split('T')[0];

      let movsQuery = db.collection("movimentacoes")
        .where("data", ">=", dataIStr)
        .where("data", "<=", dataFStr);
      if (lojaId) movsQuery = movsQuery.where("idLoja", "==", lojaId);
      promises.push(movsQuery.get());
    }

    const [estoqueDocs, movsSnap] = await Promise.all(promises);

    const estoqueMap = {}; // { idProduto: { idLoja: quantidade } }
    estoqueDocs.forEach(d => {
      const e = d.data();
      if (!estoqueMap[e.idProduto]) estoqueMap[e.idProduto] = {};
      estoqueMap[e.idProduto][e.idLoja] = e.quantidade || 0;
    });

    // Calcular vendas no período se o snapshot existe
    const vendasPeriodoMap = {};
    if (PERIODO && movsSnap) {
      movsSnap.forEach(doc => {
        const m = doc.data();
        if (m.itens) {
          m.itens.forEach(it => {
            vendasPeriodoMap[it.idProduto] = (vendasPeriodoMap[it.idProduto] || 0) + (it.quantidade || 0);
          });
        }
      });
    }

    // Montar resultado final (apenas produtos com estoque > 0)
    const results = produtos.reduce((acc, p) => {
      const lojaEstoque = {};
      let totalEstoque = 0;
      lojasFiltered.forEach(l => {
        const qtd = (estoqueMap[p.id] && estoqueMap[p.id][l.id]) || 0;
        lojaEstoque[l.nome] = qtd;
        totalEstoque += qtd;
      });

      // Inclui o produto se ele tem estoque > 0 ou se possui registro explícito (mesmo que quantidade = 0) nas lojas do filtro
      const temRegistroEstoque = lojasFiltered.some(l => estoqueMap[p.id] && estoqueMap[p.id][l.id] !== undefined);
      if (totalEstoque === 0 && !temRegistroEstoque) return acc; // omite produtos sem nenhum registro de estoque nas lojas filtradas

      acc.push({
        ...p,
        lojas: lojaEstoque,
        total: totalEstoque,
        vendasPeriodo: vendasPeriodoMap[p.id] || 0
      });
      return acc;
    }, []);

    // Ordenar por fornecedor e código
    results.sort((a, b) => {
      if (a.ordemFornecedor !== b.ordemFornecedor) return a.ordemFornecedor - b.ordemFornecedor;
      return a.codigo.localeCompare(b.codigo);
    });

    res.json({ lojas: lojasFiltered, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.2. Relatório de Movimentos (Vendas)
router.post("/movimentos", (req, res) => processAcumuladoPorProduto("movimentacoes", req, res));

// 8.3. Relatório de Entradas
router.post("/entradas", (req, res) => processAcumuladoPorProduto("entradas", req, res));

// 8.4. Relatório de Danificados
router.post("/danificados", (req, res) => processAcumuladoPorProduto("danificados", req, res));

// 8.5. Relatório de Contagens
router.post("/contagens", (req, res) => processAcumuladoPorProduto("contagens", req, res));

// 8.6. Relatório de Transferências
router.post("/transferencias", async (req, res) => {
  try {
    const { CODIGO, FORNECEDOR, FORNECEDOR_ID, CATEGORIA, CATEGORIA_ID, DATA_INICIAL, DATA_FINAL, LOJA_ORIGEM, LOJA_DESTINO } = req.body;
    const { catMap, fornMap, fornOrdem, lojaMap } = await getMapeamentosRelatorios();
    const categoriaId = normalizeFiltroId(CATEGORIA_ID);
    const fornecedorId = normalizeFiltroId(FORNECEDOR_ID);
    const lojaOrigemIdFiltro = resolveLojaIdByNomeOuId(LOJA_ORIGEM, lojaMap);
    const lojaDestinoIdFiltro = resolveLojaIdByNomeOuId(LOJA_DESTINO, lojaMap);

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    let query = db.collection("transferencias")
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr);

    if (lojaOrigemIdFiltro) {
      query = query.where("idLojaOrigem", "==", lojaOrigemIdFiltro);
    }
    if (lojaDestinoIdFiltro) {
      query = query.where("idLojaDestino", "==", lojaDestinoIdFiltro);
    }

    const snap = await query
      .orderBy("data", "asc")
      .get();

    // Busca apenas os produtos envolvidos nas transferências filtradas.
    const transferenciasFiltradas = [];
    const produtoIds = [];
    for (const doc of snap.docs) {
      const d = doc.data();
      const lOrig = lojaMap[d.idLojaOrigem] || "";
      const lDest = lojaMap[d.idLojaDestino] || "";

      if (!lojaOrigemIdFiltro && LOJA_ORIGEM && LOJA_ORIGEM !== "" && lOrig.toLowerCase() !== LOJA_ORIGEM.toLowerCase() && d.idLojaOrigem !== LOJA_ORIGEM) continue;
      if (!lojaDestinoIdFiltro && LOJA_DESTINO && LOJA_DESTINO !== "" && lDest.toLowerCase() !== LOJA_DESTINO.toLowerCase() && d.idLojaDestino !== LOJA_DESTINO) continue;

      if (d.itens) {
        transferenciasFiltradas.push({ d, lOrig, lDest });
        d.itens.forEach(it => produtoIds.push(it.idProduto));
      }
    }

    const prodDocs = await buscarProdutosPorIds(produtoIds);
    const prodMap = {};
    prodDocs.forEach(d => {
      prodMap[d.id] = d.data();
    });

    const list = [];
    for (const transferencia of transferenciasFiltradas) {
      const { d, lOrig, lDest } = transferencia;
      for (const it of d.itens) {
        const p = prodMap[it.idProduto];
        if (!p) continue;

        const catNome = catMap[p.idCategoria] || "";
        const fornNome = fornMap[p.idFornecedor] || "";

        if (categoriaId && p.idCategoria !== categoriaId) continue;
        if (fornecedorId && p.idFornecedor !== fornecedorId) continue;
        if (!textoContem(p.codigo, CODIGO)) continue;
        if (!fornecedorId && !textoContem(fornNome, FORNECEDOR)) continue;
        if (!categoriaId && !textoContem(catNome, CATEGORIA)) continue;

        list.push({
          data: d.data,
          origem: lOrig,
          destino: lDest,
          codigo: p.codigo,
          descricao: p.descricao,
          quantidade: it.quantidade || 0,
          custo: p.valorCusto || 0,
          venda: p.valorVenda || 0,
          fornecedor: fornNome,
          ordemFornecedor: fornOrdem[p.idFornecedor] || 999
        });
      }
    }

    list.sort((a, b) => {
      if (a.data !== b.data) return a.data.localeCompare(b.data);
      if (a.ordemFornecedor !== b.ordemFornecedor) return a.ordemFornecedor - b.ordemFornecedor;
      return a.codigo.localeCompare(b.codigo);
    });

    res.json({ results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.7. Relatório de Resumo Mensal
router.post("/resumo-mensal", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL } = req.body;
    const [{ lojasList }, financeiro] = await Promise.all([
      getMapeamentosRelatorios(),
      obterResumoFinanceiro(DATA_INICIAL, DATA_FINAL)
    ]);

    // Listar datas ordenadas
    const datas = Object.keys(financeiro).sort();
    const results = [];
    datas.forEach(d => {
      const row = { data: d, lojas: {} };
      lojasList.forEach(l => {
        row.lojas[l.nome] = financeiro[d][l.id] || {
          movimentoTotal: 0, plans: 0, criacoes: 0, acessorios: 0, costuras: 0, modaPraia: 0,
          qtdeBonesBordados: 0, qtdeBonesLisos: 0
        };
      });
      results.push(row);
    });

    res.json({ lojas: lojasList, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.8. Relatório de Resumo Mensal por Loja
router.post("/resumo-mensal-loja", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA } = req.body;
    const { lojaMap } = await getMapeamentosRelatorios();
    
    let idLoja = LOJA;
    // Se LOJA for nome amigável, resolve
    if (LOJA) {
      idLoja = resolveLojaIdByNomeOuId(LOJA, lojaMap) || LOJA;
    }

    if (!idLoja) return res.json({ success: false, errors: { reason: "Selecione uma loja." } });

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    // Consulta otimizada utilizando filtro de data no banco via índice composto
    const snap = await db.collection("movimentacoes")
      .where("idLoja", "==", idLoja)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr)
      .get();

    const results = [];
    snap.forEach(doc => {
      const d = doc.data();
      const dataDoc = d.data || "";
      results.push({
        data: dataDoc,
        movimentoTotal: d.movimentoTotal || 0,
        planos: d.planos || 0,
        criacoes: d.criacoes || 0,
        acessorios: d.acessorios || 0,
        costuras: d.costuras || 0,
        modaPraia: d.modaPraia || 0,
        qtdeBonesBordados: d.qtdeBonesBordados || 0,
        qtdeBonesLisos: d.qtdeBonesLisos || 0,
        depositoDinheiro: d.depositoDinheiro || 0,
        depositoCheque: d.depositoCheque || 0,
        observacoes: d.observacoes || ""
      });
    });

    results.sort((a, b) => (a.data || "").localeCompare(b.data || ""));
    res.json({ lojaNome: lojaMap[idLoja] || "", results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.9. Relatório de Cartões
router.post("/cartoes", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL } = req.body;
    const [{ lojasList }, financeiro] = await Promise.all([
      getMapeamentosRelatorios(),
      obterResumoFinanceiro(DATA_INICIAL, DATA_FINAL)
    ]);

    const datas = Object.keys(financeiro).sort();
    const results = [];
    datas.forEach(d => {
      const row = { data: d, lojas: {} };
      lojasList.forEach(l => {
        row.lojas[l.nome] = financeiro[d][l.id] || {
          visaCredito: 0, visaDebito: 0, masterCredito: 0, masterDebito: 0, amexCredito: 0, hipercardCredito: 0
        };
      });
      results.push(row);
    });

    res.json({ lojas: lojasList, results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// 8.10. Relatório de Cartões por Loja
router.post("/cartoes-loja", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, LOJA } = req.body;
    const { lojaMap } = await getMapeamentosRelatorios();

    let idLoja = LOJA;
    if (LOJA) {
      idLoja = resolveLojaIdByNomeOuId(LOJA, lojaMap) || LOJA;
    }

    if (!idLoja) return res.json({ success: false, errors: { reason: "Selecione uma loja." } });

    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    const snap = await db.collection("movimentacoes")
      .where("idLoja", "==", idLoja)
      .where("data", ">=", dataIStr)
      .where("data", "<=", dataFStr)
      .get();

    const results = [];
    snap.forEach(doc => {
      const d = doc.data();
      results.push({
        data: d.data,
        visaCredito: d.visaCredito || 0,
        visaDebito: d.visaDebito || 0,
        masterCredito: d.masterCredito || 0,
        masterDebito: d.masterDebito || 0,
        amexCredito: d.amexCredito || 0,
        hipercardCredito: d.hipercardCredito || 0,
        total: (d.visaCredito || 0) + (d.visaDebito || 0) + (d.masterCredito || 0) + (d.masterDebito || 0) + (d.amexCredito || 0) + (d.hipercardCredito || 0)
      });
    });

    results.sort((a, b) => a.data.localeCompare(b.data));
    res.json({ lojaNome: lojaMap[idLoja] || "", results });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

module.exports = router;
