const { sql } = require("./db");
const { logRouteError } = require("./logger");

// ── Utilitários puros ─────────────────────────────────────────────────────────

// Converte valor monetário digitado em número. Vírgula é sempre decimal; ponto
// é separador de milhar quando agrupa de 3 em 3 ("1.234" e "1.234,56") e
// decimal nos demais casos ("10.50"). Vazio vira 0; formato ambíguo ou
// inválido vira NaN, para quem chama recusar em vez de gravar valor errado.
const floatVal = (val) => {
    if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
    const texto = String(val ?? "").trim();
    if (!texto) return 0;
    if (/^-?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(texto)) {
        return Number(texto.replace(/\./g, "").replace(",", "."));
    }
    if (/^-?\d+([.,]\d{1,2})?$/.test(texto)) {
        return Number(texto.replace(",", "."));
    }
    return NaN;
};

function normalizeFiltroId(value) {
    if (value === undefined || value === null) return "";
    return String(value).trim();
}

function normalizeNome(nome) {
    return String(nome || "").trim().toUpperCase();
}

// Vazio/ausente vira 0; aceita milhar com ponto ("1.234", formato que a tela de
// edição exibe); qualquer outro texto não inteiro é rejeitado (null) em vez de
// zerado ou truncado silenciosamente.
function parseQtdField(val) {
    const texto = String(val ?? "").trim();
    if (!texto) return 0;
    if (/^-?\d{1,3}(\.\d{3})+$/.test(texto)) return Number(texto.replace(/\./g, ""));
    return /^-?\d+$/.test(texto) ? Number(texto) : null;
}

function parsePositiveInt(value) {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

// Valida um id de rota (:id / req.body.id) e já responde o erro padrão se
// inválido — uso: `const id = parseIdOrRespond(res, req.body.id); if (!id) return;`
function parseIdOrRespond(res, value) {
    const id = parsePositiveInt(value);
    if (!id) res.json({ success: false, errors: { reason: "ID inválido" } });
    return id;
}

function textoContem(valor, filtro) {
    if (!filtro) return true;
    return String(valor || "").toLowerCase().includes(String(filtro).toLowerCase());
}

// Resolve o filtro de soft-delete (?status=ativo|inativo|'') para tabelas com
// coluna `ativo`. Ausência do parâmetro (combos que ainda não conhecem o
// campo) cai no padrão "só ativos"; string vazia ('Selecione...' nas telas
// de listagem) significa "todos"; qualquer outro valor não reconhecido
// também cai no padrão seguro (só ativos).
// Retorno: true (filtra ativo=true), false (filtra ativo=false) ou null (sem filtro).
function parseStatusAtivo(status) {
    if (status === undefined) return true;
    if (status === "inativo") return false;
    if (status === "") return null;
    return true;
}

// Data de hoje (YYYY-MM-DD) no fuso America/Sao_Paulo — fonte única de
// "hoje" usada em toda validação/cálculo de intervalo de datas. Evita que
// cada lugar recalcule "hoje" à sua própria maneira (new Date() local do
// processo, toISOString() em UTC, etc.), o que gera resultados diferentes
// entre 21h e meia-noite no horário de Brasília quando o processo roda em UTC
// (ex.: Vercel).
function hojeSaoPauloStr() {
    return new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

// Soma/subtrai dias ou meses de uma data YYYY-MM-DD por aritmética pura de
// calendário, ancorada em meio-dia UTC para nunca sofrer virada de dia por
// fuso horário ou DST.
function addDaysToDateStr(dateStr, days) {
    const d = new Date(dateStr + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().split("T")[0];
}

function addMonthsToDateStr(dateStr, months) {
    const d = new Date(dateStr + "T12:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString().split("T")[0];
}

function parseDateFilter(value) {
    if (!value) return "";
    const v = String(value);
    return v.includes("/") ? v.split("/").reverse().join("-") : v.split("T")[0];
}

function resolveDateRange(dataInicial, dataFinal) {
    const hoje = hojeSaoPauloStr();
    return {
        dataIStr: parseDateFilter(dataInicial) || addDaysToDateStr(hoje, -30),
        dataFStr: parseDateFilter(dataFinal) || hoje
    };
}

function resolveLojaIdByNomeOuId(loja, lojaMap) {
    const filtro = normalizeFiltroId(loja);
    if (!filtro) return "";
    if (lojaMap[filtro]) return filtro;
    const filtroLower = filtro.toLowerCase();
    return Object.keys(lojaMap).find(id => String(lojaMap[id] || "").toLowerCase() === filtroLower) || "";
}

const COLLECTION_TABLE_MAP = {
    movimentacoes: "movimento",
    danificados: "danificado",
    entradas: "entrada",
    contagens: "contagem"
};

// Resolve o acesso de um usuário às lojas a partir do req.user já anexado
// pelo middleware de auth (que busca perfil/lojas do banco uma vez por
// requisição): lojaIds === null significa "sem restrição" (perfil
// ADMINISTRADOR); caso contrário, é a lista (possivelmente vazia) de ids de
// loja permitidos.
function getLojaAccessFromUser(user) {
    if (!user || !user.username) return { exists: false, isAdmin: false, lojaIds: null };
    const isAdmin = user.perfil === "ADMINISTRADOR";
    return { exists: true, isAdmin, lojaIds: isAdmin ? null : (user.lojas || []) };
}

// Nega quando não há usuário autenticado; ADMINISTRADOR acessa todas as lojas.
function podeAcessarLoja(user, idLoja) {
    const { exists, lojaIds } = getLojaAccessFromUser(user);
    if (!exists) return false;
    return lojaIds === null || lojaIds.map(String).includes(String(idLoja));
}

// ── Cache de mapeamentos ──────────────────────────────────────────────────────

let cacheMapeamentosPromise = null;
let cacheMapeamentosTime = 0;

function getMapeamentosRelatorios() {
    const agora = Date.now();
    if (cacheMapeamentosPromise && (agora - cacheMapeamentosTime < 300000)) {
        return cacheMapeamentosPromise;
    }

    cacheMapeamentosTime = agora;
    cacheMapeamentosPromise = (async () => {
        try {
            const [cats, forns, lojas] = await Promise.all([
                sql`SELECT id, nome FROM categoria`,
                sql`SELECT id, nome, ordem FROM fornecedor`,
                sql`SELECT id, nome, ordem, email FROM loja ORDER BY ordem, nome`
            ]);

            const catMap = {};
            cats.forEach(r => { catMap[r.id] = r.nome; });

            const fornMap = {}, fornOrdem = {};
            forns.forEach(r => { fornMap[r.id] = r.nome; fornOrdem[r.id] = r.ordem || 0; });

            const lojasList = [], lojaMap = {};
            lojas.forEach(r => {
                lojasList.push({ id: r.id, nome: r.nome, ordem: r.ordem || 0, email: r.email || "" });
                lojaMap[r.id] = r.nome;
            });

            return { catMap, fornMap, fornOrdem, lojasList, lojaMap };
        } catch (error) {
            cacheMapeamentosPromise = null;
            cacheMapeamentosTime = 0;
            throw error;
        }
    })();

    return cacheMapeamentosPromise;
}

function invalidateMapeamentosRelatorios() {
    cacheMapeamentosPromise = null;
    cacheMapeamentosTime = 0;
}

// ── Estoque ───────────────────────────────────────────────────────────────────

// Monta (sem executar) a query de upsert em lote de estoque. Retorna null
// se não houver nada a fazer. Retorna a query "crua" (sem await) para poder
// entrar como um statement dentro de um sql.transaction([...]) — ex.: nas
// rotas /nova e /editar, onde registro pai + itens filhos + estoque
// precisam ser atômicos.
function buildStockDeltaQuery(updates) {
    const grouped = new Map();
    updates.forEach(u => {
        if (!u || !u.idLoja || !u.idProduto) return;
        const delta = Number(u.delta) || 0;
        if (delta === 0) return;
        const key = `${u.idLoja}::${u.idProduto}`;
        const cur = grouped.get(key) || { idLoja: u.idLoja, idProduto: u.idProduto, delta: 0 };
        cur.delta += delta;
        grouped.set(key, cur);
    });

    const items = [...grouped.values()];
    if (items.length === 0) return null;

    // Upsert em lote (1 round-trip HTTP ao Neon em vez de N em paralelo).
    // O saldo pode ficar negativo de propósito: truncar em 0 perderia a
    // diferença, e excluir/editar o lançamento depois devolveria estoque a mais.
    const valueStrings = [];
    const params = [];
    let paramIndex = 1;
    for (const { idLoja, idProduto, delta } of items) {
        valueStrings.push(`($${paramIndex}::bigint, $${paramIndex + 1}::bigint, $${paramIndex + 2}::int)`);
        params.push(idLoja, idProduto, delta);
        paramIndex += 3;
    }

    return sql(
        `INSERT INTO estoque (id_loja, id_produto, quantidade)
     VALUES ${valueStrings.join(", ")}
     ON CONFLICT (id_loja, id_produto) DO UPDATE
     SET quantidade = estoque.quantidade + EXCLUDED.quantidade`,
        params
    );
}

// Monta (sem executar) o INSERT dos itens filhos de uma criação em lojas
// keyed por (id_loja, data) — entrada/danificado/contagem/movimento
// compartilham essa forma. Localiza o registro pai recém-criado via
// id_loja+data em vez de receber o id diretamente, para poder entrar como
// statement de um sql.transaction([...]) junto com o INSERT do pai (cujo id,
// gerado pelo banco, não está disponível no momento em que os statements do
// lote são montados).
function buildChildrenInsertQuery(parentTable, childTable, parentFkCol, idLoja, dataStr, itens) {
    if (itens.length === 0) return null;
    const valueStrings = [];
    const params = [idLoja, dataStr];
    let paramIndex = 3;
    for (const item of itens) {
        valueStrings.push(`($${paramIndex}::bigint, $${paramIndex + 1}::int)`);
        params.push(item.idProduto, item.quantidade);
        paramIndex += 2;
    }
    return sql(
        `INSERT INTO ${childTable} (${parentFkCol}, id_produto, quantidade)
     SELECT p.id, v.id_produto, v.quantidade
     FROM ${parentTable} p, (VALUES ${valueStrings.join(", ")}) AS v(id_produto, quantidade)
     WHERE p.id_loja = $1::bigint AND p.data = $2::date`,
        params
    );
}

// Variante de buildChildrenInsertQuery para quando o id do pai já é
// conhecido (fluxo de edição). Não insere nada se o pai não existir mais.
function buildChildRowsInsertByParentIdQuery(parentTable, childTable, parentFkCol, parentId, itens) {
    if (itens.length === 0) return null;
    const valueStrings = [];
    const params = [parentId];
    let paramIndex = 2;
    for (const item of itens) {
        valueStrings.push(`($${paramIndex}::bigint, $${paramIndex + 1}::int)`);
        params.push(item.idProduto, item.quantidade);
        paramIndex += 2;
    }
    return sql(
        `INSERT INTO ${childTable} (${parentFkCol}, id_produto, quantidade)
     SELECT p.id, v.id_produto, v.quantidade
     FROM ${parentTable} p, (VALUES ${valueStrings.join(", ")}) AS v(id_produto, quantidade)
     WHERE p.id = $1::bigint`,
        params
    );
}

// Efeito de cada tipo de lançamento no estoque: +1 soma os itens, -1 subtrai.
// A troca não tem tabela filha (ver buildEfeitoEstoqueQuery).
const LANCAMENTOS = {
    entrada: { filha: "entrada_produto", fk: "id_entrada", sinal: 1 },
    contagem: { filha: "contagem_produto", fk: "id_contagem", sinal: 1 },
    danificado: { filha: "danificado_produto", fk: "id_danificado", sinal: -1 },
    movimento: { filha: "movimento_produto", fk: "id_movimento", sinal: -1 },
    troca: {}
};

// Aplica (direcao = 1) ou desfaz (direcao = -1) no estoque o efeito do
// lançamento, calculado pelo que está gravado no momento da execução.
function buildEfeitoEstoqueQuery(tabela, id, direcao) {
    const { filha, fk, sinal } = LANCAMENTOS[tabela];
    const itens = filha
        ? `SELECT t.id_loja, c.id_produto, c.quantidade * ${sinal} AS delta
       FROM ${tabela} t JOIN ${filha} c ON c.${fk} = t.id WHERE t.id = $1::bigint`
        : `SELECT id_loja, id_produto_entrada AS id_produto, quantidade_entrada AS delta
       FROM troca WHERE id = $1::bigint
       UNION ALL
       SELECT id_loja, id_produto_saida, -quantidade_saida
       FROM troca WHERE id = $1::bigint`;
    return sql(
        `INSERT INTO estoque (id_loja, id_produto, quantidade)
     SELECT id_loja, id_produto, SUM(delta)::int * $2::int
     FROM (${itens}) i
     WHERE id_produto IS NOT NULL
     GROUP BY id_loja, id_produto
     HAVING SUM(delta) <> 0
     ORDER BY id_loja, id_produto
     ON CONFLICT (id_loja, id_produto) DO UPDATE
     SET quantidade = estoque.quantidade + EXCLUDED.quantidade`,
        [id, direcao]
    );
}

// Bloqueia o lançamento até o fim da transação. Uma segunda edição/exclusão
// simultânea espera aqui e, ao seguir, já enxerga o resultado da primeira —
// por isso o estoque é desfeito a partir do banco, e não de uma leitura
// anterior à transação.
function buildBloqueioQuery(tabela, id) {
    return sql(`SELECT id FROM ${tabela} WHERE id = $1::bigint FOR UPDATE`, [id]);
}

// Edita o lançamento e ajusta o estoque em 1 transação atômica. Retorna false
// se o registro não existe mais (ex.: excluído por outra pessoa no meio).
async function editarLancamento(tabela, id, updateQuery, itens = []) {
    const { filha, fk } = LANCAMENTOS[tabela];
    const statements = [buildBloqueioQuery(tabela, id), buildEfeitoEstoqueQuery(tabela, id, -1)];
    if (filha) {
        statements.push(sql(`DELETE FROM ${filha} WHERE ${fk} = $1::bigint`, [id]));
        const insertItensQuery = buildChildRowsInsertByParentIdQuery(tabela, filha, fk, id, itens);
        if (insertItensQuery) statements.push(insertItensQuery);
    }
    statements.push(updateQuery, buildEfeitoEstoqueQuery(tabela, id, 1));
    const [bloqueado] = await sql.transaction(statements);
    return bloqueado.length > 0;
}

// Exclui o lançamento (itens filhos saem por CASCADE) e desfaz o efeito no
// estoque em 1 transação atômica. Repetir a exclusão não altera o estoque.
async function excluirLancamento(tabela, id) {
    await sql.transaction([
        buildBloqueioQuery(tabela, id),
        buildEfeitoEstoqueQuery(tabela, id, -1),
        sql(`DELETE FROM ${tabela} WHERE id = $1::bigint`, [id])
    ]);
}

async function buscarEstoquesPorProdutos(produtoIds) {
    if (produtoIds.length === 0) return [];
    const ids = [...new Set(produtoIds.filter(Boolean))];
    return sql`
    SELECT id_loja AS "idLoja", id_produto AS "idProduto", quantidade
    FROM estoque WHERE id_produto = ANY(${ids})
  `;
}

async function buscarProdutosPorIds(produtoIds) {
    const ids = [...new Set(produtoIds.filter(Boolean))];
    if (ids.length === 0) return [];
    return sql`
    SELECT id, codigo, descricao,
           valor_custo    AS "valorCusto",
           valor_venda    AS "valorVenda",
           id_categoria   AS "idCategoria",
           id_fornecedor  AS "idFornecedor",
           data_atualizacao AS "dataAtualizacao"
    FROM produto WHERE id = ANY(${ids})
  `;
}

// ── Resumo financeiro (usado por relatórios) ──────────────────────────────────

// Mapeia os 15 campos financeiros/quantidade de uma linha de `movimento`
// (snake_case do banco) para o formato camelCase usado pela API. Compartilhado
// entre GET /movimentacoes, GET /movimentacoes/:id e obterResumoFinanceiro.
function mapMovimentoValores(r) {
    return {
        movimentoTotal: parseFloat(r.movimento_total) || 0,
        planos: parseFloat(r.planos) || 0,
        criacoes: parseFloat(r.criacoes) || 0,
        planosEntrada: parseFloat(r.planos_entrada) || 0,
        costuras: parseFloat(r.costuras) || 0,
        costurasEntrada: parseFloat(r.costuras_entrada) || 0,
        modaPraia: parseFloat(r.moda_praia) || 0,
        visaCredito: parseFloat(r.visa_credito) || 0,
        visaDebito: parseFloat(r.visa_debito) || 0,
        masterCredito: parseFloat(r.master_credito) || 0,
        masterDebito: parseFloat(r.master_debito) || 0,
        depositoDinheiro: parseFloat(r.deposito_dinheiro) || 0,
        depositoCheque: parseFloat(r.deposito_cheque) || 0,
        pixTed: parseFloat(r.pix_ted) || 0,
        boleto: parseFloat(r.boleto) || 0,
        qtdeBonesBordados: parseInt(r.qtde_bones_bordados) || 0,
        qtdeBonesLisos: parseInt(r.qtde_bones_lisos) || 0
    };
}

const obterResumoFinanceiro = async (DATA_INICIAL, DATA_FINAL) => {
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);

    const rows = await sql`
    SELECT data::text AS data, id_loja,
           movimento_total, planos, criacoes, planos_entrada, costuras, costuras_entrada, moda_praia,
           visa_credito, visa_debito, master_credito, master_debito,
           deposito_dinheiro, deposito_cheque,
           pix_ted, boleto, qtde_bones_bordados, qtde_bones_lisos
    FROM movimento
    WHERE data >= ${dataIStr}::date AND data <= ${dataFStr}::date
  `;

    const financeiro = {};
    rows.forEach(r => {
        if (!financeiro[r.data]) financeiro[r.data] = {};
        financeiro[r.data][r.id_loja] = mapMovimentoValores(r);
    });
    return financeiro;
};

// ── Lista genérica de coleções transacionais ──────────────────────────────────

const handleCollectionList = async (tabelaSql, req, res) => {
    if (tabelaSql === "previsoes") {
        return res.json({ total: 0, results: [] });
    }
    try {
        const { DATA_INICIAL, DATA_FINAL, LOJA } = req.query;
        const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
        const { lojaMap } = await getMapeamentosRelatorios();
        const { lojaIds: userLojas } = getLojaAccessFromUser(req.user);

        if (userLojas && userLojas.length === 0) {
            return res.json({ total: 0, results: [] });
        }

        const lojaIdFiltro = resolveLojaIdByNomeOuId(LOJA, lojaMap);
        if (lojaIdFiltro && !podeAcessarLoja(req.user, lojaIdFiltro)) return res.json({ total: 0, results: [] });
        const singularTable = COLLECTION_TABLE_MAP[tabelaSql] || tabelaSql;
        const params = [dataIStr, dataFStr];
        let extra = "";
        if (lojaIdFiltro) {
            params.push(lojaIdFiltro);
            extra = `AND id_loja = $${params.length}`;
        } else if (userLojas) {
            params.push(userLojas);
            extra = `AND id_loja = ANY($${params.length})`;
        }
        const rows = await sql(
            `SELECT id, data::text AS data, id_loja
       FROM ${singularTable} WHERE data >= $1::date AND data <= $2::date ${extra}
       ORDER BY data DESC`,
            params
        );

        const list = rows.map(r => ({
            id: r.id,
            data: r.data,
            loja: lojaMap[r.id_loja] || "",
            idLoja: r.id_loja || null,
            itens: r.itens || []
        }));

        res.json({ total: list.length, results: list });
    } catch (error) {
        await logRouteError(req, error);
        res.status(500).json({ success: false, errors: { reason: error.toString() } });
    }
};

// ── CRUD genérico de coleções com itens (danificados, entradas, contagens) ────

async function getOne(tabela, id, lojaMap) {
    const singularTable = COLLECTION_TABLE_MAP[tabela] || tabela;
    const rows = await sql(`SELECT *, data::text AS data_str FROM ${singularTable} WHERE id = $1 LIMIT 1`, [id]);
    if (rows.length === 0) return null;
    const r = rows[0];

    if (tabela === "entradas") {
        const itensRows = await sql`
      SELECT ep.id_produto AS "idProduto", p.codigo, ep.quantidade, p.descricao
      FROM entrada_produto ep
      JOIN produto p ON ep.id_produto = p.id
      WHERE ep.id_entrada = ${id}
    `;
        r.itens = itensRows;
    }

    if (tabela === "contagens") {
        const itensRows = await sql`
      SELECT cp.id_produto AS "idProduto", p.codigo, cp.quantidade, p.descricao
      FROM contagem_produto cp
      JOIN produto p ON cp.id_produto = p.id
      WHERE cp.id_contagem = ${id}
    `;
        r.itens = itensRows;
    }

    if (tabela === "danificados") {
        const itensRows = await sql`
      SELECT dp.id_produto AS "idProduto", p.codigo, dp.quantidade, p.descricao
      FROM danificado_produto dp
      JOIN produto p ON dp.id_produto = p.id
      WHERE dp.id_danificado = ${id}
    `;
        r.itens = itensRows;
    }

    const extra = { lojaNome: lojaMap[r.id_loja] || "", idLoja: r.id_loja };
    return { id: r.id, data: r.data_str, usuario: r.usuario || "", itens: r.itens || [], ...extra };
}

async function checkDup(tabela, campo, idLoja, data, excludeId = null) {
    const singularTable = COLLECTION_TABLE_MAP[tabela] || tabela;
    const params = [idLoja, data];
    let extra = "";
    if (excludeId) {
        params.push(excludeId);
        extra = ` AND id != $${params.length}`;
    }
    const rows = await sql(`SELECT id FROM ${singularTable} WHERE ${campo} = $1 AND data = $2::date${extra} LIMIT 1`, params);
    return rows.length > 0;
}

module.exports = {
    buildStockDeltaQuery,
    buildChildrenInsertQuery,
    editarLancamento,
    excluirLancamento,
    floatVal,
    normalizeFiltroId,
    normalizeNome,
    parseQtdField,
    parsePositiveInt,
    parseIdOrRespond,
    textoContem,
    parseStatusAtivo,
    hojeSaoPauloStr,
    addDaysToDateStr,
    addMonthsToDateStr,
    resolveDateRange,
    resolveLojaIdByNomeOuId,
    getLojaAccessFromUser,
    podeAcessarLoja,
    buscarEstoquesPorProdutos,
    buscarProdutosPorIds,
    getMapeamentosRelatorios,
    invalidateMapeamentosRelatorios,
    obterResumoFinanceiro,
    mapMovimentoValores,
    handleCollectionList,
    getOne,
    checkDup,
    COLLECTION_TABLE_MAP
};
