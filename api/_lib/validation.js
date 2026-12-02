const { getMapeamentosRelatorios, hojeSaoPauloStr, podeAcessarLoja } = require("./helpers");
const { sql } = require("./db");
const { logErro } = require("./logger");

/**
 * Normaliza e valida uma data para o formato YYYY-MM-DD.
 */
function validateAndFormatDate(dateStr) {
    if (!dateStr || typeof dateStr !== "string") {
        return { success: false, reason: "Data é obrigatória e deve ser um formato de texto válido." };
    }
    let formatted = dateStr.trim();
    if (formatted.includes("/")) {
        const parts = formatted.split("/");
        if (parts.length === 3) {
            formatted = `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
    } else if (formatted.includes("T")) {
        formatted = formatted.split("T")[0];
    }

    const regex = /^\d{4}-\d{2}-\d{2}$/;
    if (!regex.test(formatted)) {
        return { success: false, reason: "Formato de data inválido. Use DD/MM/YYYY ou YYYY-MM-DD." };
    }

    const d = new Date(formatted + "T12:00:00");
    if (isNaN(d.getTime())) {
        return { success: false, reason: "Data informada é inválida." };
    }

    const hojeSp = hojeSaoPauloStr();
    if (formatted > hojeSp) {
        return { success: false, reason: "Data não pode ser no futuro." };
    }

    return { success: true, date: formatted };
}

/**
 * Busca e valida se a loja existe pelo nome e se o usuário tem acesso a ela.
 */
async function validateStoreByName(storeName, user) {
    if (!storeName || typeof storeName !== "string") {
        return { success: false, reason: "Identificação da loja é obrigatória." };
    }
    try {
        const { lojaMap } = await getMapeamentosRelatorios();
        const nomeFiltroUpper = storeName.trim().toUpperCase();
        const id = Object.keys(lojaMap).find(lojaId => lojaMap[lojaId].toUpperCase() === nomeFiltroUpper);
        if (!id) {
            return { success: false, reason: `Loja '${storeName}' inválida ou não encontrada.` };
        }
        if (!podeAcessarLoja(user, id)) {
            return { success: false, reason: `Você não tem acesso à loja '${lojaMap[id]}'.` };
        }
        return { success: true, id, nome: lojaMap[id] };
    } catch (error) {
        await logErro(error, "validateStoreByName");
        return { success: false, reason: "Erro ao validar loja: " + error.message };
    }
}

/**
 * Valida a lista de códigos de produtos e suas quantidades.
 * Por padrão exige quantidade inteira maior que zero (vazio conta como 0);
 * passe { allowNegative: true } para telas como contagem, onde uma quantidade
 * zero ou negativa é um ajuste válido (não uma entrada/saída de estoque).
 *
 * Passe { exigirAtivo: true } apenas em rotas de criação de novo registro,
 * para impedir lançar um produto inativo (soft-deleted). Rotas de edição
 * devem manter o padrão (false), pois um registro antigo pode referenciar
 * um produto que já foi desativado.
 */
async function validateProductsAndQuantities(codes, quantities, options = {}) {
    const { allowNegative = false, exigirAtivo = false } = options;

    if (!codes) {
        return { success: true, items: [] };
    }

    const cods = Array.isArray(codes) ? codes : [codes];
    const qts = Array.isArray(quantities) ? quantities : [quantities];

    // Descarta o par código+quantidade junto, para que uma linha sem código no
    // meio da lista não desloque as quantidades das linhas seguintes.
    const pares = cods
        .map((c, i) => ({ codigo: String(c).toUpperCase().trim(), quantidade: qts[i] }))
        .filter(par => par.codigo);
    const cleanCods = pares.map(par => par.codigo);
    if (cleanCods.length === 0) {
        return { success: true, items: [] };
    }

    const repetido = cleanCods.find((c, i) => cleanCods.indexOf(c) !== i);
    if (repetido) {
        return { success: false, reason: `Produto repetido na lista: ${repetido}. Informe cada produto em uma única linha.` };
    }

    const normalizedQts = [];
    for (const { codigo, quantidade } of pares) {
        const raw = String(quantidade ?? "").trim();
        if (raw !== "" && !/^-?[0-9]+$/.test(raw)) {
            return { success: false, reason: `Quantidade inválida para o produto ${codigo}. Informe um número inteiro.` };
        }
        const val = raw === "" ? 0 : Number.parseInt(raw, 10);
        if (!allowNegative && val <= 0) {
            return { success: false, reason: `Quantidade deve ser maior que zero para o produto ${codigo}.` };
        }
        normalizedQts.push(val);
    }

    try {
        const rows = await sql`
      SELECT id, codigo, descricao, ativo FROM produto
      WHERE codigo = ANY(${cleanCods})
    `;

        const prodMap = {};
        rows.forEach(r => { prodMap[r.codigo] = { id: r.id, descricao: r.descricao || "", ativo: r.ativo }; });

        const items = [];
        for (let i = 0; i < cleanCods.length; i++) {
            const c = cleanCods[i];
            const prodInfo = prodMap[c];
            if (!prodInfo) {
                return { success: false, reason: `Código de Produto inexistente: ${c}` };
            }
            if (exigirAtivo && !prodInfo.ativo) {
                return { success: false, reason: `Produto inativo: ${c}` };
            }
            items.push({
                idProduto: prodInfo.id,
                codigo: c,
                descricao: prodInfo.descricao,
                quantidade: normalizedQts[i]
            });
        }

        return { success: true, items };
    } catch (error) {
        await logErro(error, "validateProductsAndQuantities");
        return { success: false, reason: "Erro ao validar lista de produtos: " + error.message };
    }
}

module.exports = {
    validateAndFormatDate,
    validateStoreByName,
    validateProductsAndQuantities
};
