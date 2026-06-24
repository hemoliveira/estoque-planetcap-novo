const admin = require("firebase-admin");

function createReportHelpers(db) {

const RELATORIOS_MAPEAMENTOS_CACHE_TTL_MS = 5 * 60 * 1000;
let relatoriosMapeamentosCache = null;
let relatoriosMapeamentosCacheExpiresAt = 0;

function cloneMapeamentosRelatorios(mapeamentos) {
  return {
    catMap: { ...mapeamentos.catMap },
    fornMap: { ...mapeamentos.fornMap },
    fornOrdem: { ...mapeamentos.fornOrdem },
    lojasList: mapeamentos.lojasList.map(l => ({ ...l })),
    lojaMap: { ...mapeamentos.lojaMap }
  };
}

// helper para resolver nomes de categorias e fornecedores
async function getMapeamentosRelatorios() {
  const now = Date.now();
  if (relatoriosMapeamentosCache && relatoriosMapeamentosCacheExpiresAt > now) {
    return cloneMapeamentosRelatorios(relatoriosMapeamentosCache);
  }

  const cats = await db.collection("categoria").get();
  const catMap = {};
  cats.forEach(d => { catMap[d.id] = d.data().nome; });

  const forns = await db.collection("fornecedor").get();
  const fornMap = {};
  const fornOrdem = {};
  forns.forEach(d => {
    fornMap[d.id] = d.data().nome;
    fornOrdem[d.id] = d.data().ordem || 0;
  });

  const lojas = await db.collection("loja").orderBy("nome").get();
  const lojasList = [];
  const lojaMap = {};
  lojas.forEach(d => {
    lojasList.push({ id: d.id, nome: d.data().nome });
    lojaMap[d.id] = d.data().nome;
  });

  relatoriosMapeamentosCache = { catMap, fornMap, fornOrdem, lojasList, lojaMap };
  relatoriosMapeamentosCacheExpiresAt = now + RELATORIOS_MAPEAMENTOS_CACHE_TTL_MS;

  return cloneMapeamentosRelatorios(relatoriosMapeamentosCache);
}

function normalizeFiltroId(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function textoContem(valor, filtro) {
  if (!filtro) return true;
  return String(valor || "").toLowerCase().includes(String(filtro).toLowerCase());
}

function formatDateOnly(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateFilter(value) {
  if (!value) return "";
  const dateValue = String(value);
  return dateValue.includes("/") ? dateValue.split("/").reverse().join("-") : dateValue.split("T")[0];
}

function resolveDateRange(dataInicial, dataFinal) {
  const dataFinalPadrao = new Date();
  const dataInicialPadrao = new Date();
  dataInicialPadrao.setDate(dataInicialPadrao.getDate() - 30);
  return {
    dataIStr: parseDateFilter(dataInicial) || formatDateOnly(dataInicialPadrao),
    dataFStr: parseDateFilter(dataFinal) || formatDateOnly(dataFinalPadrao)
  };
}

function resolveLojaIdFilter(loja, lojaMap) {
  const lojaId = normalizeFiltroId(loja);
  return lojaId && lojaMap[lojaId] ? lojaId : "";
}

function filtrarProdutoPorCadastro(query, filtros) {
  if (filtros.categoriaId) {
    query = query.where("idCategoria", "==", filtros.categoriaId);
  }
  if (filtros.fornecedorId) {
    query = query.where("idFornecedor", "==", filtros.fornecedorId);
  }
  if (filtros.ativo !== undefined) {
    query = query.where("ativo", "==", filtros.ativo);
  }
  return query;
}

async function buscarEstoquesPorProdutos(produtoIds) {
  if (produtoIds.length === 0) return [];

  const docs = [];
  for (let i = 0; i < produtoIds.length; i += 30) {
    const chunk = produtoIds.slice(i, i + 30);
    const snap = await db.collection("estoques")
      .where("idProduto", "in", chunk)
      .get();
    docs.push(...snap.docs);
  }
  return docs;
}

async function buscarProdutosPorIds(produtoIds) {
  const ids = [...new Set(produtoIds.filter(Boolean))];
  if (ids.length === 0) return [];

  const docs = [];
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    const snap = await db.collection("produto")
      .where(admin.firestore.FieldPath.documentId(), "in", chunk)
      .get();
    docs.push(...snap.docs);
  }
  return docs;
}

  return {
    getMapeamentosRelatorios,
    normalizeFiltroId,
    textoContem,
    formatDateOnly,
    parseDateFilter,
    resolveDateRange,
    resolveLojaIdFilter,
    filtrarProdutoPorCadastro,
    buscarEstoquesPorProdutos,
    buscarProdutosPorIds
  };
}

module.exports = { createReportHelpers };


