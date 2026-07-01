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
 *   node scripts/firestore-to-neon.js categoria    # migra só categoria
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
      .orderBy(admin.firestore.FieldPath.documentId());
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

function toBigIntId(val) {
  if (val === null || val === undefined || val === '') return null;
  const s = String(val).trim();
  if (/^-?\d+$/.test(s)) {
    return BigInt(s);
  }
  let hash = 0xcbf29ce484222325n;
  const prime = 0x00000100000001b3n;
  for (let i = 0; i < s.length; i++) {
    const code = BigInt(s.charCodeAt(i));
    hash = hash ^ code;
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  if (hash >= 0x8000000000000000n) {
    hash = hash - 0x10000000000000000n;
  }
  return hash;
}

function toInt32Id(val) {
  if (val === null || val === undefined || val === '') return null;
  const s = String(val).trim();
  if (/^-?\d+$/.test(s)) {
    return parseInt(s, 10);
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash;
}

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

async function migrarCategoria() {
  const docs = await readAll("categoria");
  await inserir("categoria", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO categoria (id, nome)
      VALUES (${toInt32Id(doc.id)}, ${v(d.nome)})
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarFornecedor() {
  const docs = await readAll("fornecedor");
  await inserir("fornecedor", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO fornecedor (id, nome, ordem)
      VALUES (${toBigIntId(doc.id)}, ${v(d.nome)}, ${vi(d.ordem)})
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarLoja() {
  const docs = await readAll("loja");
  await inserir("loja", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO loja (id, nome, ordem, email)
      VALUES (${toBigIntId(doc.id)}, ${v(d.nome)}, ${vi(d.ordem)}, ${v(d.email) || ""})
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarUsuario() {
  const docs = await readAll("usuario");
  await inserir("usuario", docs, async doc => {
    const d = doc.data();
    const lojas = (Array.isArray(d.lojas) ? d.lojas : [])
      .map(l => toBigIntId(l))
      .filter(l => l !== null);
    await sql`
      INSERT INTO usuario (id, username, password, perfil, lojas)
      VALUES (
        ${toBigIntId(doc.id)},
        ${v(d.username)},
        ${v(d.password)},
        ${v(d.perfil)},
        ${lojas}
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

async function migrarUsuarioAcesso() {
  const docs = await readAll("usuario_acesso");
  await inserir("usuario_acesso", docs, async doc => {
    const d = doc.data();
    // Firestore armazena em UTC (Firebase Functions = UTC) → converte para SP
    const dataVal = d.data ? utcParaSp(d.data) : null;
    await sql`
      INSERT INTO usuario_acesso (id, username, data_hora, ip)
      VALUES (${toBigIntId(doc.id)}, ${v(d.username)}, ${dataVal}::timestamp, ${v(d.ip)})
      ON CONFLICT (id) DO NOTHING
    `;
  }, { label: "usuario_acesso" });
}

async function migrarProduto() {
  const docs = await readAll("produto");
  await inserir("produto", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO produto (
        id, codigo, descricao,
        valor_custo, valor_venda,
        id_categoria, id_fornecedor,
        data_atualizacao
      )
      VALUES (
        ${toBigIntId(doc.id)},
        ${v(d.codigo)},
        ${v(d.descricao)},
        ${vf(d.valorCusto)},
        ${vf(d.valorVenda)},
        ${toInt32Id(d.idCategoria) || null},
        ${toBigIntId(d.idFornecedor) || null},
        ${vdate(d.dataAtualizacao)}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

async function migrarEstoque() {
  const docs = await readAll("estoques");
  await inserir("estoque", docs, async doc => {
    const d = doc.data();
    if (!d.idLoja || !d.idProduto) return;
    await sql`
      INSERT INTO estoque (id_loja, id_produto, quantidade)
      VALUES (${toBigIntId(d.idLoja)}, ${toBigIntId(d.idProduto)}, ${vi(d.quantidade)})
      ON CONFLICT (id_loja, id_produto) DO NOTHING
    `;
  });
}

async function migrarMovimento() {
  const docs = await readAll("movimentacoes");
  await inserir("movimento", docs, async doc => {
    const d = doc.data();
    await sql`
      INSERT INTO movimento (
        id, id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito,
        deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos,
        despesas, observacoes, itens
      )
      VALUES (
        ${toBigIntId(doc.id)}, ${toBigIntId(d.idLoja)}, ${vdate(d.data)},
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

async function migrarTroca() {
  const docs = await readAll("trocas");

  // Carrega IDs válidos de produtos para evitar FK violations
  // (produtos deletados no Firestore ainda podem ser referenciados em trocas antigas)
  const prodRows = await sql`SELECT id FROM produto`;
  const prodIds  = new Set(prodRows.map(r => r.id.toString()));

  let nullados = 0;
  await inserir("troca", docs, async doc => {
    const d = doc.data();

    const bidEntrada = toBigIntId(d.idProdutoEntrada);
    const bidSaida   = toBigIntId(d.idProdutoSaida);

    const idEntrada = (bidEntrada && prodIds.has(bidEntrada.toString())) ? bidEntrada : null;
    const idSaida   = (bidSaida   && prodIds.has(bidSaida.toString()))   ? bidSaida   : null;
    if (!idEntrada || !idSaida) nullados++;

    await sql`
      INSERT INTO troca (
        id, id_loja, data,
        id_produto_entrada, codigo_entrada, quantidade_entrada,
        id_produto_saida, codigo_saida, quantidade_saida,
        data_atualizacao, usuario
      )
      VALUES (
        ${toBigIntId(doc.id)}, ${toBigIntId(d.idLoja)}, ${vdate(d.data)},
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

    if (tabelaSql === "transferencia") {
      await sql`
        INSERT INTO transferencia (
          id, id_loja_origem, id_loja_destino, data, usuario, itens
        )
        VALUES (
          ${toBigIntId(doc.id)}, ${toBigIntId(d.idLojaOrigem)}, ${toBigIntId(d.idLojaDestino)},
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
        [toBigIntId(doc.id), toBigIntId(d.idLoja), vdate(d.data), v(d.usuario), vjson(d.itens)]
      );
    }
  }, { label: `${tabelaSql} (← ${colecaoFirestore})` });
}

// ── Orquestração ──────────────────────────────────────────────────────────────

const ETAPAS = [
  { nome: "categoria",       fn: migrarCategoria     },
  { nome: "fornecedor",      fn: migrarFornecedor   },
  { nome: "loja",            fn: migrarLoja          },
  { nome: "usuario",         fn: migrarUsuario       },
  { nome: "usuario_acesso",  fn: migrarUsuarioAcesso },
  { nome: "produto",         fn: migrarProduto       },
  { nome: "estoque",         fn: migrarEstoque       },
  { nome: "movimento",       fn: migrarMovimento  },
  { nome: "troca",           fn: migrarTroca         },
  { nome: "danificado",      fn: () => migrarColecaoComItens("danificados",   "danificado")   },
  { nome: "entrada",         fn: () => migrarColecaoComItens("entradas",      "entrada")      },
  { nome: "transferencia",   fn: () => migrarColecaoComItens("transferencias","transferencia") },
  { nome: "contagem",        fn: () => migrarColecaoComItens("contagens",     "contagem")     },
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
