const { db, getMapeamentosRelatorios } = require("./helpers");

/**
 * Normaliza e valida uma data para o formato YYYY-MM-DD.
 * @param {string} dateStr 
 * @returns {{ success: boolean, date?: string, reason?: string }}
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

  if (d > new Date()) {
    return { success: false, reason: "Data não pode ser no futuro." };
  }

  return { success: true, date: formatted };
}

/**
 * Busca e valida se a loja existe no banco de dados pelo seu nome.
 * @param {string} storeName 
 * @returns {Promise<{ success: boolean, id?: string, nome?: string, reason?: string }>}
 */
async function validateStoreByName(storeName) {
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
    return { success: true, id, nome: lojaMap[id] };
  } catch (error) {
    return { success: false, reason: "Erro ao validar loja: " + error.message };
  }
}

/**
 * Valida a lista de códigos de produtos e suas respectivas quantidades de forma otimizada.
 * Evita queries N+1 consultando todos os produtos em lote (in operator).
 * @param {string|string[]} codes 
 * @param {number|number[]|string|string[]} quantities 
 * @returns {Promise<{ success: boolean, items?: { idProduto: string, codigo: string, quantidade: number }[], reason?: string }>}
 */
async function validateProductsAndQuantities(codes, quantities) {
  if (!codes) {
    return { success: true, items: [] };
  }

  const cods = Array.isArray(codes) ? codes : [codes];
  const qts = Array.isArray(quantities) ? quantities : [quantities];

  const cleanCods = cods.map(c => String(c).toUpperCase().trim()).filter(Boolean);
  if (cleanCods.length === 0) {
    return { success: true, items: [] };
  }

  const normalizedQts = cleanCods.map((_, idx) => {
    const val = parseInt(qts[idx]);
    return isNaN(val) ? 0 : val;
  });

  try {
    const uniqueCods = [...new Set(cleanCods)];
    const promises = [];
    for (let i = 0; i < uniqueCods.length; i += 30) {
      const chunk = uniqueCods.slice(i, i + 30);
      promises.push(db.collection("produto").where("codigo", "in", chunk).get());
    }
    const snapshots = await Promise.all(promises);
    const prodMap = {};

    snapshots.forEach(snap => {
      snap.forEach(doc => {
        const d = doc.data();
        prodMap[d.codigo] = { id: doc.id, descricao: d.descricao || "" };
      });
    });

    const items = [];
    for (let i = 0; i < cleanCods.length; i++) {
      const c = cleanCods[i];
      const prodInfo = prodMap[c];
      if (!prodInfo) {
        return { success: false, reason: `Código de Produto inexistente: ${c}` };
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
    return { success: false, reason: "Erro ao validar lista de produtos: " + error.message };
  }
}

module.exports = {
  validateAndFormatDate,
  validateStoreByName,
  validateProductsAndQuantities
};
