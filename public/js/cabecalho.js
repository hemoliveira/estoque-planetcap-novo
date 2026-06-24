// Leitor de Cookies simples e livre de bugs
function getCookie(name) {
    var match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]*)'));
    if (match) {
        return decodeURIComponent(match[2]);
    }
    return null;
}

function eraseCookie(name) {   
    document.cookie = name +'=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
}

const usuario = getCookie("usuario");
const perfil = getCookie("perfil");

if (!usuario) {
    window.location.href = "/login.html";
}

function logout() {
    eraseCookie("usuario");
    eraseCookie("perfil");
    window.location.href = "/login.html";
}

// Sobrescreve DatePicker do ExtJS (como o cabecalho.php fazia)
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    // Intercepta ExtJS Ajax requests
    if (typeof Ext !== 'undefined') {
        Ext.Ajax.on('beforerequest', function(conn, options) {
            if (options.url && options.url.startsWith('/api/')) {
                options.url = 'https://api-gchbaaojxa-uc.a.run.app' + options.url;
            }
        });
    }
    // Intercepta native fetch requests
    const originalFetch = window.fetch;
    window.fetch = function(input, init) {
        if (typeof input === 'string' && input.startsWith('/api/')) {
            input = 'https://api-gchbaaojxa-uc.a.run.app' + input;
        } else if (input instanceof URL && input.pathname.startsWith('/api/')) {
            return originalFetch(new URL(input.pathname, 'https://api-gchbaaojxa-uc.a.run.app'), init);
        }
        return originalFetch(input, init);
    };
}

if (typeof Ext !== 'undefined') {

    if (Ext.DatePicker) {
        Ext.DatePicker.override({
            update : Ext.DatePicker.prototype.update.createSequence(function(){
                var w = 190;
                this.el.setWidth(w + this.el.getBorderWidth("lr"));
                Ext.fly(this.el.dom.firstChild).setWidth(w);
            })
        });
    }
}

// Renderiza o HTML do cabeçalho
document.write('<div id="cabecalho" style="padding-left: 20px; padding-top: 20px; font-family: verdana; font-size: 9px">');
document.write('Usuário: <b>' + (usuario || '') + '</b>, <a href="/senha.html">Alterar Senha</a>, <a href="#" onclick="logout(); return false;">Sair do Sistema</a><br>');
document.write('</div>');

// Helpers de formatação de números para relatórios
function formatDecimal(val) {
    if (val === undefined || val === null || isNaN(val)) return '0,00';
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val);
}

function formatInt(val) {
    if (val === undefined || val === null || isNaN(val)) return '0';
    return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(val);
}

function defaultDateRange30() {
    var dataFinal = new Date();
    var dataInicial = new Date();
    dataInicial.setDate(dataInicial.getDate() - 30);
    return {
        dataInicial: dataInicial,
        dataFinal: dataFinal
    };
}

function defaultStartDate30() {
    return defaultDateRange30().dataInicial;
}

function defaultEndDate30() {
    return defaultDateRange30().dataFinal;
}

function formatDateForApi(date) {
    if (!(date instanceof Date)) return '';
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

function getDateRangePayload(startFieldId, endFieldId) {
    var startCmp = Ext.getCmp(startFieldId || 'filtro-di');
    var endCmp = Ext.getCmp(endFieldId || 'filtro-df');
    return {
        DATA_INICIAL: startCmp ? formatDateForApi(startCmp.getValue()) : '',
        DATA_FINAL: endCmp ? formatDateForApi(endCmp.getValue()) : ''
    };
}

function addDateRangeQueryParams(queryParams, startFieldId, endFieldId) {
    var periodo = getDateRangePayload(startFieldId, endFieldId);
    if (periodo.DATA_INICIAL) {
        queryParams.push('DATA_INICIAL=' + encodeURIComponent(periodo.DATA_INICIAL));
    }
    if (periodo.DATA_FINAL) {
        queryParams.push('DATA_FINAL=' + encodeURIComponent(periodo.DATA_FINAL));
    }
}

function createRemoteComboStore(fields) {
    return new Ext.data.Store({
        proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
        reader: new Ext.data.JsonReader({ root: 'results', id: 'ID' }, fields)
    });
}

function loadRemoteComboStore(store, url) {
    fetch(url)
        .then(function (res) { return res.json(); })
        .then(function (data) { store.loadData(data); });
    return store;
}

function createRemoteCombo(config) {
    var store = config.store || createRemoteComboStore(config.fields || [{ name: 'ID' }, { name: 'NOME' }]);
    if (config.url) {
        loadRemoteComboStore(store, config.url);
    }

    return new Ext.form.ComboBox({
        store: store,
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: config.fieldLabel,
        displayField: config.displayField || 'NOME',
        valueField: config.valueField || 'ID',
        name: config.name,
        id: config.id,
        mode: 'local',
        allowBlank: config.allowBlank !== undefined ? config.allowBlank : true
    });
}
