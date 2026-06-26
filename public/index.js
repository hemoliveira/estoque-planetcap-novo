// Exibição dos menus dinâmicos baseados no perfil obtido de cabecalho.js
            Ext.onReady(function(){
                if (perfil === 'GERENTE' || perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
                    document.getElementById("secao-gerentes").style.display = "block";
                }
                if (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
                    document.getElementById("secao-supervisores").style.display = "block";
                }
                if (perfil === 'ADMINISTRADOR') {
                    document.getElementById("secao-administradores").style.display = "block";
                }
            });