// Rotas liberadas ao perfil LOJA: Movimento Diário, Troca, Danificados e
// Relatório de Estoque Geral, mais o que essas telas e o cabeçalho consomem.
// O que não estiver aqui é exclusivo do ADMINISTRADOR (negado por padrão).
const ROTAS_LOJA = [
    ["GET", /^\/(movimentacoes|trocas|danificados)(\/\d+)?$/],
    ["POST", /^\/(movimentacoes|trocas|danificados)\/(nova|editar|deletar)$/],
    ["POST", /^\/relatorios\/estoque-geral$/],
    ["GET", /^\/(categorias|fornecedores|usuario\/lojas)$/],
    ["POST", /^\/usuarios\/alterar-senha$/]
];

function rotaPermitida(user, method, path) {
    if (!user) return false;
    if (user.perfil === "ADMINISTRADOR") return true;
    if (user.perfil !== "LOJA") return false;
    return ROTAS_LOJA.some(([metodo, padrao]) => metodo === method && padrao.test(path));
}

module.exports = { rotaPermitida };
