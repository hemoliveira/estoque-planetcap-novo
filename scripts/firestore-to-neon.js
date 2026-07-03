#!/usr/bin/env node
/**
 * firestore-to-neon.js
 * Migra dados do Firestore para o Neon (PostgreSQL).
 *
 * Pré-requisitos:
 *   1. Rodar schema.sql (na raiz) no Neon para criar as tabelas
 *   2. DATABASE_URL disponível (via .env.local na raiz ou variável de ambiente)
 *   3. Credenciais do Firebase em ../estoque-planetcap-firebase-adminsdk-*.json
 *
 * Uso:
 *   node scripts/firestore-to-neon.js               # migra tudo
 *   node scripts/firestore-to-neon.js categoria    # migra só categoria
 *   node scripts/firestore-to-neon.js --dry-run     # mostra contagens sem gravar
 *   node scripts/firestore-to-neon.js --dias=30     # migra só os últimos 30 dias das
 *                                                    # coleções com data (usuario_acesso,
 *                                                    # movimentacoes, trocas, danificados,
 *                                                    # entradas, transferencias, contagens).
 *                                                    # Dados mestres (categoria, fornecedor,
 *                                                    # loja, usuario, produto, estoque) sempre
 *                                                    # migram por completo.
 *   node scripts/firestore-to-neon.js --dias        # idem, com padrão de 30 dias
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env.local") });

const path   = require("path");
const readline = require("readline");
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore, FieldPath } = require("firebase-admin/firestore");
const { neon } = require("@neondatabase/serverless");

// ── Inicialização ─────────────────────────────────────────────────────────────

const keyPath = path.join(__dirname, "../estoque-planetcap-firebase-adminsdk-fbsvc-6fbf17e71d.json");
initializeApp({ credential: cert(keyPath) });
const db = getFirestore();

if (!process.env.DATABASE_URL) {
  console.error("ERRO: DATABASE_URL não encontrada. Configure em .env.local ou como variável de ambiente.");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);

const args    = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const ONLY    = args.filter(a => !a.startsWith("--"));

const DIAS_ARG = args.find(a => a === "--dias" || a.startsWith("--dias="));
let DIAS = null;
if (DIAS_ARG) {
  const [, valor] = DIAS_ARG.split("=");
  DIAS = valor ? parseInt(valor, 10) : 30;
  if (!Number.isFinite(DIAS) || DIAS <= 0) DIAS = 30;
}

if (DRY_RUN) console.log("⚠️  DRY RUN — nada será gravado no banco.\n");

// ── Helpers ───────────────────────────────────────────────────────────────────

// Corta N dias de trás de "agora" (UTC) e formata como data ("YYYY-MM-DD")
// ou data+hora ("YYYY-MM-DD HH:MM:SS"), conforme o campo "data" gravado pela coleção.
function cutoffData(dias) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().split("T")[0];
}
function cutoffDataHora(dias) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

// filtro = { field, value } → aplica where(field, ">=", value); Firestore exige que o
// orderBy comece pelo mesmo campo do filtro de intervalo.
async function readAll(collectionName, filtro = null) {
  const docs = [];
  let lastSnap = null;
  process.stdout.write(`  Firestore/${collectionName}...`);
  while (true) {
    let q = filtro
      ? db.collection(collectionName).where(filtro.field, ">=", filtro.value).orderBy(filtro.field)
      : db.collection(collectionName).orderBy(FieldPath.documentId());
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

function normalizeIp(value) {
  if (!value) return null;
  let ip = String(value).split(",")[0].trim();

  if (ip.toLowerCase().startsWith("for=")) {
    ip = ip.substring(4);
  }

  ip = ip.replace(/^"|"$/g, "");

  if (ip.startsWith("[") && ip.includes("]")) {
    const endBracket = ip.indexOf("]");
    ip = ip.substring(1, endBracket);
  } else {
    if (ip.includes(".") && ip.includes(":")) {
      if (ip.toLowerCase().startsWith("::ffff:")) {
        ip = ip.substring(7);
        if (ip.includes(":")) {
          ip = ip.split(":")[0];
        }
      } else {
        ip = ip.split(":")[0];
      }
    }
  }

  if (ip.toLowerCase().startsWith("::ffff:")) {
    ip = ip.substring(7);
  }

  if (ip === "::1") {
    ip = "127.0.0.1";
  }

  ip = ip.trim();

  const isIpv4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip);

  if (isIpv4) {
    return ip;
  }
  return null;
}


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
  return hash & 0x7fffffffffffffffn; // Always positive and fits in signed BIGINT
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
  return hash & 0x7fffffff; // Always positive and fits in signed INT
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
  const filtro = DIAS ? { field: "data", value: cutoffDataHora(DIAS) } : null;
  const docs = await readAll("usuario_acesso", filtro);
  await inserir("usuario_acesso", docs, async doc => {
    const d = doc.data();
    // Firestore armazena em UTC (Firebase Functions = UTC) → converte para SP
    const dataVal = d.data ? utcParaSp(d.data) : null;
    await sql`
      INSERT INTO usuario_acesso (id, username, data_hora, ip)
      VALUES (${toBigIntId(doc.id)}, ${v(d.username)}, ${dataVal}::timestamp, ${normalizeIp(d.ip)})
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
  const filtro = DIAS ? { field: "data", value: cutoffData(DIAS) } : null;
  const docs = await readAll("movimentacoes", filtro);

  // Load products to map code -> id
  const prodRows = await sql`SELECT id, codigo FROM produto`;
  const prodMap = {};
  prodRows.forEach(p => { prodMap[p.codigo] = p.id; });

  await inserir("movimento", docs, async doc => {
    const d = doc.data();
    const parentId = toBigIntId(doc.id);
    const idLoja = toBigIntId(d.idLoja);

    await sql`
      INSERT INTO movimento (
        id, id_loja, data, usuario, data_atualizacao,
        movimento_total, planos, criacoes, acessorios, costuras, moda_praia,
        visa_credito, visa_debito, master_credito, master_debito,
        amex_credito, hipercard_credito,
        deposito_dinheiro, deposito_cheque,
        qtde_bones_bordados, qtde_bones_lisos,
        despesas, observacoes
      )
      VALUES (
        ${parentId}, ${idLoja}, ${vdate(d.data)},
        ${v(d.usuario)}, ${vdate(d.dataAtualizacao)},
        ${vf(d.movimentoTotal)}, ${vf(d.planos)}, ${vf(d.criacoes)},
        ${vf(d.acessorios)}, ${vf(d.costuras)}, ${vf(d.modaPraia)},
        ${vf(d.visaCredito)}, ${vf(d.visaDebito)},
        ${vf(d.masterCredito)}, ${vf(d.masterDebito)},
        ${vf(d.amexCredito)}, ${vf(d.hipercardCredito)},
        ${vf(d.depositoDinheiro)}, ${vf(d.depositoCheque)},
        ${vi(d.qtdeBonesBordados)}, ${vi(d.qtdeBonesLisos)},
        ${v(d.despesas) || ""}, ${v(d.observacoes) || ""}
      )
      ON CONFLICT (id) DO NOTHING
    `;

    // Insert child items
    const itens = Array.isArray(d.itens) ? d.itens : [];
    if (itens.length > 0) {
      const validItens = [];
      for (const item of itens) {
        const idProduto = prodMap[item.codigo];
        if (idProduto && vi(item.quantidade) > 0) {
          validItens.push({ idProduto, quantidade: vi(item.quantidade) });
        }
      }

      if (validItens.length > 0) {
        const valueStrings = [];
        const params = [];
        let paramIndex = 1;
        for (const item of validItens) {
          valueStrings.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2})`);
          params.push(parentId, item.idProduto, item.quantidade);
          paramIndex += 3;
        }
        await sql(`
          INSERT INTO movimento_produto (id_movimento, id_produto, quantidade) 
          VALUES ${valueStrings.join(", ")}
          ON CONFLICT (id_movimento, id_produto) DO NOTHING
        `, params);
      }
    }
  });
}

async function migrarTroca() {
  const filtro = DIAS ? { field: "data", value: cutoffData(DIAS) } : null;
  const docs = await readAll("trocas", filtro);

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
  const filtro = DIAS ? { field: "data", value: cutoffData(DIAS) } : null;
  const docs = await readAll(colecaoFirestore, filtro);

  // Load products to map code -> id
  const prodRows = await sql`SELECT id, codigo FROM produto`;
  const prodMap = {};
  prodRows.forEach(p => { prodMap[p.codigo] = p.id; });

  await inserir(tabelaSql, docs, async doc => {
    const d = doc.data();
    const parentId = toBigIntId(doc.id);

    if (tabelaSql === "transferencia") {
      await sql`
        INSERT INTO transferencia (
          id, id_loja_origem, id_loja_destino, data, usuario, itens
        )
        VALUES (
          ${parentId}, ${toBigIntId(d.idLojaOrigem)}, ${toBigIntId(d.idLojaDestino)},
          ${vdate(d.data)}, ${v(d.usuario)},
          ${vjson(d.itens)}::jsonb
        )
        ON CONFLICT (id) DO NOTHING
      `;
    } else {
      // For normalized tables: contagem, danificado, entrada
      // Insert parent record (without the "itens" column)
      await sql(
        `INSERT INTO ${tabelaSql} (id, id_loja, data, usuario)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [parentId, toBigIntId(d.idLoja), vdate(d.data), v(d.usuario)]
      );

      // Insert child records
      const itens = Array.isArray(d.itens) ? d.itens : [];
      if (itens.length > 0) {
        const childTable = `${tabelaSql}_produto`;
        const parentIdColumn = `id_${tabelaSql}`;
        const validItens = [];
        for (const item of itens) {
          const idProduto = prodMap[item.codigo];
          if (idProduto) {
            const qty = vi(item.quantidade);
            // contagem permits any quantity (including negative corrections), others require > 0
            if (tabelaSql === "contagem" || qty > 0) {
              validItens.push({ idProduto, quantidade: qty });
            }
          }
        }

        if (validItens.length > 0) {
          const valueStrings = [];
          const params = [];
          let paramIndex = 1;
          for (const item of validItens) {
            valueStrings.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2})`);
            params.push(parentId, item.idProduto, item.quantidade);
            paramIndex += 3;
          }
          await sql(
            `INSERT INTO ${childTable} (${parentIdColumn}, id_produto, quantidade) 
             VALUES ${valueStrings.join(", ")}
             ON CONFLICT (${parentIdColumn}, id_produto) DO NOTHING`,
            params
          );
        }
      }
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

async function resetSequences() {
  console.log('\n[sequence_reset]');
  console.log('Resetting database auto-increment sequences...');


  const identityCols = await sql`
    SELECT table_name, column_name 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND is_identity = 'YES'
  `;

  for (const col of identityCols) {
    const table = col.table_name;
    const column = col.column_name;
    try {
      const query = `
        SELECT setval(
          pg_get_serial_sequence('${table}', '${column}'), 
          COALESCE(MAX(${column}), 0) + 1, 
          false
        ) FROM ${table}
      `;
      const res = await sql([query]);
      console.log(`  Reset sequence for "${table}"."${column}". Next value: ${res[0].setval}`);
    } catch (e) {
      console.error(`  Error resetting sequence for table "${table}": ${e.message}`);
    }
  }
}

function promptUserForEtapas() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    console.log("Selecione as etapas que deseja migrar:");
    ETAPAS.forEach((e, idx) => {
      console.log(`  ${String(idx + 1).padStart(2, " ")}. ${e.nome}`);
    });
    console.log(`  ${String(ETAPAS.length + 1).padStart(2, " ")}. todas (Migrar tudo)`);
    console.log(`   0. cancelar`);

    rl.question("\nDigite os números desejados separados por vírgula (ex: 1,3,6) ou 'todas': ", (answer) => {
      rl.close();
      const trimmed = answer.trim().toLowerCase();
      if (trimmed === "0" || trimmed === "cancelar" || trimmed === "c") {
        console.log("Migração cancelada pelo usuário.");
        process.exit(0);
      }
      if (trimmed === "todas" || trimmed === "todos" || trimmed === String(ETAPAS.length + 1) || trimmed === "") {
        resolve(ETAPAS);
        return;
      }

      const indices = trimmed.split(",").map(s => parseInt(s.trim(), 10) - 1);
      const selecionadas = ETAPAS.filter((_, idx) => indices.includes(idx));
      if (selecionadas.length === 0) {
        console.log("Seleção inválida. Migrando tudo por padrão.");
        resolve(ETAPAS);
      } else {
        resolve(selecionadas);
      }
    });
  });
}

async function main() {
  console.log("=== Migração Firestore → Neon ===");
  console.log(`Banco: ${process.env.DATABASE_URL.replace(/:[^@]+@/, ":***@")}`);
  console.log(`Modo:  ${DRY_RUN ? "DRY RUN" : "GRAVAÇÃO"}`);
  if (DIAS) {
    console.log(`Filtro: últimos ${DIAS} dias (desde ${cutoffData(DIAS)}) — aplicado a usuario_acesso, movimento, troca, danificado, entrada, transferencia, contagem`);
  }

  let etapas;
  const isNonInteractive = ONLY.length > 0 || args.includes("--all");

  if (isNonInteractive) {
    etapas = ONLY.length
      ? ETAPAS.filter(e => ONLY.includes(e.nome))
      : ETAPAS;

    if (etapas.length === 0) {
      console.error(`Nenhuma etapa encontrada para: ${ONLY.join(", ")}`);
      console.error(`Etapas disponíveis: ${ETAPAS.map(e => e.nome).join(", ")}`);
      process.exit(1);
    }
  } else {
    etapas = await promptUserForEtapas();
  }

  const inicio = Date.now();
  console.log(`\nIniciando migração de: ${etapas.map(e => e.nome).join(", ")}`);
  console.log("");

  for (const etapa of etapas) {
    console.log(`\n[${etapa.nome}]`);
    try {
      await etapa.fn();
    } catch (e) {
      console.error(`  ERRO fatal em [${etapa.nome}]: ${e.message}`);
    }
  }

  if (!DRY_RUN) {
    await resetSequences();
  }

  const seg = ((Date.now() - inicio) / 1000).toFixed(1);
  console.log(`\n=== Concluído em ${seg}s ===`);
  process.exit(0);
}

main().catch(err => {
  console.error("\nErro fatal:", err);
  process.exit(1);
});
