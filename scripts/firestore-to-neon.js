#!/usr/bin/env node
/**
 * firestore-to-neon.js
 * Migra dados do Firestore para o Neon (PostgreSQL).
 *
 * Pré-requisitos:
 *   1. Rodar functions/schema.sql no Neon para criar as tabelas
 *   2. DATABASE_URL disponível (via .env.local na raiz ou variável de ambiente)
 *   3. Credenciais do Firebase em ../estoque-planetcap-firebase-adminsdk-*.json
 *
 * Uso:
 *   node scripts/firestore-to-neon.js               # migra tudo
 *   node scripts/firestore-to-neon.js categorias    # migra só categorias
 *   node scripts/firestore-to-neon.js --dry-run     # mostra contagens sem gravar
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env.local") });

const path   = require("path");
const admin  = require("firebase-admin");
const { neon } = require("@neondatabase/serverless");

// ── Inicialização ─────────────────────────────────────────────────────────────

const keyPath = path.join(__dirname, "../estoque-planetcap-firebase-adminsdk-fbsvc-c314e622c7.json");
process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;
admin.initializeApp();
const db = admin.firestore();

if (!process.env.DATABASE_URL) {
  console.error("ERRO: DATABASE_URL não encontrada. Configure em .env.local ou como variável de ambiente.");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);

const args    = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const ONLY    = args.filter(a => !a.startsWith("--"));

if (DRY_RUN) console.log("⚠️  DRY RUN — nada será gravado no banco.\n");

// ── Helpers ───────────────────────────────────────────────────────────────────

async function readAll(collectionName) {
  const docs = [];
  let lastSnap = null;
  process.stdout.write(`  Firestore/${collectionName}...`);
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

function v(val)      { return val !== undefined && val !== null ? val : null; }
function vf(val)     { return parseFloat(val) || 0; }
function vi(val)     { return parseInt(val) || 0; }
function vdate(val)  { return val ? String(val).split("T")[0] : null; }
function vjson(val)  { return JSON.stringify(val || []); }

async function inserir(tabela, docs, mapper, opcoes = {}) {
  const { conflito = "DO NOTHING", label } = opcoes;
  const nome = label || tabela;
  if (docs.length === 0) {
    console.log(`  ${nome}: 0 docs — pulado`);
    return;
  }
  if (DRY_RUN) {
    console.log(`  ${nome}: ${docs.length} docs (dry-run)`);
    return;
  }

  let ok = 0, erros = 0;
  for (const doc of docs) {
    try {
      await mapper(doc);
      ok++;
    } catch (e) {
      erros++;
      if (erros <= 5) console.error(`\n  ERRO em ${nome}/${doc.id}: ${e.message}`);
    }
  }
  const sufixo = erros ? ` (${erros} erros)` : "";
  console.log(`  ${nome}: ${ok} inseridos${sufixo}`);
}

// ── Migrações por coleção ─────────────────────────────────────────────────────

async function migrarCategorias() {
  const docs = await readAll("categoria");
  await inserir("categorias", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO categorias (id, nome)
      VALUES (${doc.id}, ${v(d.nome)})
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarFornecedores() {
  const docs = await readAll("fornecedor");
  await inserir("fornecedores", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO fornecedores (id, nome, ordem)
      VALUES (${doc.id}, ${v(d.nome)}, ${vi(d.ordem)})
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarLojas() {
  const docs = await readAll("loja");
  await inserir("lojas", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO lojas (id, nome, ordem, email)
      VALUES (${doc.id}, ${v(d.nome)}, ${vi(d.ordem)}, ${v(d.email) || ""})
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarUsuarios() {
  const docs = await readAll("usuario");
  await inserir("usuarios", docs, async doc => {
    const d = doc.data();
    const lojas = Array.isArray(d.lojas) ? d.lojas : [];
    await sql`
      INSERT INTO usuarios (id, username, password, perfil, lojas, ativo)
      VALUES (
        ${doc.id},
        ${v(d.username)},
        ${v(d.password)},
        ${v(d.perfil)},
        ${lojas},
        ${d.ativo !== false}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

function utcParaSp(str) {
  const utc = new Date(str.replace(" ", "T") + "Z");
  const p = {};
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false
  }).formatToParts(utc).forEach(({ type, value }) => { p[type] = value; });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

async function migrarUsuarioAcessos() {
  const docs = await readAll("usuario_acesso");
  await inserir("usuario_acessos", docs, async doc => {
    const d = doc.data();
    // Firestore armazena em UTC (Firebase Functions = UTC) → converte para SP
    const dataVal = d.data ? utcParaSp(d.data) : null;
    await sql`
      INSERT INTO usuario_acessos (username, data, ip)
      VALUES (${v(d.username)}, ${dataVal}::timestamp, ${v(d.ip)})
    `;
  }, { label: "usuario_acessos" });
}

async function migrarProdutos() {
  const docs = await readAll("produto");
  await inserir("produtos", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO produtos (
        id, codigo, descricao,
        valor_custo, valor_venda,
        id_categoria, id_fornecedor,
        ativo, data_atualizacao
      )
      VALUES (
        ${doc.id},
        ${v(d.codigo)},
        ${v(d.descricao)},
        ${vf(d.valorCusto)},
        ${vf(d.valorVenda)},
        ${v(d.idCategoria) || null},
        ${v(d.idFornecedor) || null},
        ${d.ativo !== false},
        ${vdate(d.dataAtualizacao)}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarEstoques() {
  const docs = await readAll("estoques");
  await inserir("estoques", docs, async doc => {
    const d = doc.data();
    if (!d.idLoja || !d.idProduto) return;
    await sql`
      INSERT INTO estoques (id_loja, id_produto, quantidade)
      VALUES (${d.idLoja}, ${d.idProduto}, ${vi(d.quantidade)})
      ON CONFLICT (id_loja, id_produto) DO NOTHING
    `;
  });
}

async function migrarMovimentacoes() {
  const docs = await readAll("movimentacoes");
  await inserir("movimentacoes", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO movimentacoes (
        id, id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito,
        deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos,
        despesas, observacoes, itens
      )
      VALUES (
        ${doc.id}, ${v(d.idLoja)}, ${vdate(d.data)},
        ${v(d.usuario)}, ${vdate(d.dataAtualizacao)},
        ${vf(d.movimentoTotal)}, ${vf(d.planos)}, ${vf(d.criacoes)},
        ${vf(d.acessorios)}, ${vf(d.costuras)}, ${vf(d.modaPraia)},
        ${vf(d.visaCredito)}, ${vf(d.visaDebito)},
        ${vf(d.masterCredito)}, ${vf(d.masterDebito)},
        ${vf(d.amexCredito)}, ${vf(d.hipercardCredito)},
        ${vf(d.depositoDinheiro)}, ${vf(d.depositoCheque)},
        ${vi(d.qtdeBonesBordados)}, ${vi(d.qtdeBonesLisos)},
        ${v(d.despesas) || ""}, ${v(d.observacoes) || ""},
        ${vjson(d.itens)}::jsonb
      )
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarTrocas() {
  const docs = await readAll("trocas");

  // Carrega IDs válidos de produtos para evitar FK violations
  // (produtos deletados no Firestore ainda podem ser referenciados em trocas antigas)
  const prodRows = await sql`SELECT id FROM produtos`;
  const prodIds  = new Set(prodRows.map(r => r.id));

  let nullados = 0;
  await inserir("trocas", docs, async doc => {
    const d = doc.data();

    const idEntrada = prodIds.has(d.idProdutoEntrada) ? d.idProdutoEntrada : null;
    const idSaida   = prodIds.has(d.idProdutoSaida)   ? d.idProdutoSaida   : null;
    if (!idEntrada || !idSaida) nullados++;

    await sql`
      INSERT INTO trocas (
        id, id_loja, data,
        id_produto_entrada, codigo_entrada, quantidade_entrada,
        id_produto_saida, codigo_saida, quantidade_saida,
        data_atualizacao, usuario
      )
      VALUES (
        ${doc.id}, ${v(d.idLoja)}, ${vdate(d.data)},
        ${idEntrada},
        ${v(d.codigoEntrada)},
        ${vi(d.quantidadeEntrada)},
        ${idSaida},
        ${v(d.codigoSaida)},
        ${vi(d.quantidadeSaida)},
        ${vdate(d.dataAtualizacao)},
        ${v(d.usuario)}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  });

  if (nullados > 0) {
    console.log(`  ⚠ ${nullados} trocas com produto deletado — id_produto_* gravado como NULL (código preservado)`);
  }
}

async function migrarColecaoComItens(colecaoFirestore, tabelaSql) {
  const docs = await readAll(colecaoFirestore);
  await inserir(tabelaSql, docs, async doc => {
    const d = doc.data();

    if (tabelaSql === "transferencias") {
      await sql`
        INSERT INTO transferencias (
          id, id_loja_origem, id_loja_destino, data, usuario, itens
        )
        VALUES (
          ${doc.id}, ${v(d.idLojaOrigem)}, ${v(d.idLojaDestino)},
          ${vdate(d.data)}, ${v(d.usuario)},
          ${vjson(d.itens)}::jsonb
        )
        ON CONFLICT (id) DO NOTHING
      `;
    } else {
      // sql() não suporta nomes de tabela dinâmicos via template — usa chamada direta
      await sql(
        `INSERT INTO ${tabelaSql} (id, id_loja, data, usuario, itens)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [doc.id, v(d.idLoja), vdate(d.data), v(d.usuario), vjson(d.itens)]
      );
    }
  }, { label: `${tabelaSql} (← ${colecaoFirestore})` });
}

// ── Orquestração ──────────────────────────────────────────────────────────────

const ETAPAS = [
  { nome: "categorias",      fn: migrarCategorias     },
  { nome: "fornecedores",    fn: migrarFornecedores   },
  { nome: "lojas",           fn: migrarLojas          },
  { nome: "usuarios",        fn: migrarUsuarios       },
  { nome: "usuario_acessos", fn: migrarUsuarioAcessos },
  { nome: "produtos",        fn: migrarProdutos       },
  { nome: "estoques",        fn: migrarEstoques       },
  { nome: "movimentacoes",   fn: migrarMovimentacoes  },
  { nome: "trocas",          fn: migrarTrocas         },
  { nome: "danificados",     fn: () => migrarColecaoComItens("danificados",   "danificados")   },
  { nome: "entradas",        fn: () => migrarColecaoComItens("entradas",      "entradas")      },
  { nome: "transferencias",  fn: () => migrarColecaoComItens("transferencias","transferencias") },
  { nome: "contagens",       fn: () => migrarColecaoComItens("contagens",     "contagens")     },
  { nome: "previsoes",       fn: () => migrarColecaoComItens("previsoes",     "previsoes")     },
];

async function main() {
  const inicio = Date.now();
  console.log("=== Migração Firestore → Neon ===");
  console.log(`Banco: ${process.env.DATABASE_URL.replace(/:[^@]+@/, ":***@")}`);
  console.log(`Modo:  ${DRY_RUN ? "DRY RUN" : "GRAVAÇÃO"}`);
  if (ONLY.length) console.log(`Etapas: ${ONLY.join(", ")}`);
  console.log("");

  const etapas = ONLY.length
    ? ETAPAS.filter(e => ONLY.includes(e.nome))
    : ETAPAS;

  if (etapas.length === 0) {
    console.error(`Nenhuma etapa encontrada para: ${ONLY.join(", ")}`);
    console.error(`Etapas disponíveis: ${ETAPAS.map(e => e.nome).join(", ")}`);
    process.exit(1);
  }

  for (const etapa of etapas) {
    console.log(`\n[${etapa.nome}]`);
    try {
      await etapa.fn();
    } catch (e) {
      console.error(`  ERRO fatal em [${etapa.nome}]: ${e.message}`);
    }
  }

  const seg = ((Date.now() - inicio) / 1000).toFixed(1);
  console.log(`\n=== Concluído em ${seg}s ===`);
  process.exit(0);
}

main().catch(err => {
  console.error("\nErro fatal:", err);
  process.exit(1);
});
