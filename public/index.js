function getCookie(name) {
    const prefix = `${name}=`;
    const cookie = document.cookie.split('; ').find(item => item.startsWith(prefix));
    if (!cookie) return '';

    try {
        return decodeURIComponent(cookie.substring(prefix.length));
    } catch (e) {
        return '';
    }
}

function exibirMenusPorPerfil(perfilAtual) {
    const perfilNormalizado = String(perfilAtual || '').trim().toUpperCase();
    const permissoes = {
        GERENTE: ['secao-gerentes'],
        ADMINISTRADOR: ['secao-gerentes', 'secao-administradores']
    };

    (permissoes[perfilNormalizado] || []).forEach(function(id) {
        const secao = document.getElementById(id);
        if (secao) secao.style.display = 'flex';
    });
}

function iniciarMenusPerfil() {
    exibirMenusPorPerfil(window.perfil || getCookie('perfil'));

    window.addEventListener('estoque:session-ready', function(e) {
        exibirMenusPorPerfil(e.detail && e.detail.perfil);
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarMenusPerfil);
} else {
    iniciarMenusPerfil();
}
