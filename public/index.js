// Exibição dos menus dinâmicos baseados no perfil obtido de cabecalho.js
Ext.onReady(function() {
    if (perfil === 'GERENTE' || perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
        const secGerentes = document.getElementById("secao-gerentes");
        if (secGerentes) secGerentes.style.display = "block";
    }
    if (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
        const secSupervisores = document.getElementById("secao-supervisores");
        if (secSupervisores) secSupervisores.style.display = "block";
    }
    if (perfil === 'ADMINISTRADOR') {
        const secAdministradores = document.getElementById("secao-administradores");
        if (secAdministradores) secAdministradores.style.display = "block";
    }
});