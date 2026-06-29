// Leitor de Cookies simples e livre de bugs
function getCookie(name) {
    const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]*)'));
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

// Sobrescreve DatePicker do ExtJS para correção de layout/DST
if (typeof Ext !== 'undefined') {
    if (Ext.DatePicker) {
        Ext.DatePicker.override({
            update : Ext.DatePicker.prototype.update.createSequence(function(){
                const w = 190;
                this.el.setWidth(w + this.el.getBorderWidth("lr"));
                Ext.fly(this.el.dom.firstChild).setWidth(w);
            })
        });
    }
}

// Renderiza o HTML do cabeçalho de forma assíncrona após o DOM estar pronto
if (typeof Ext !== 'undefined') {
    Ext.onReady(function() {
        const headerDiv = document.createElement('div');
        headerDiv.id = 'cabecalho';
        headerDiv.style.cssText = 'padding-left: 20px; padding-top: 20px; font-family: verdana; font-size: 9px';
        headerDiv.innerHTML = `Usuário: <b>${usuario || ''}</b>, <a href="/senha.html">Alterar Senha</a>, <a href="#" onclick="logout(); return false;">Sair do Sistema</a><br>`;
        document.body.insertBefore(headerDiv, document.body.firstChild);
    });
}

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
    const dataFinal = new Date();
    const dataInicial = new Date();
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

function defaultStartDate365() {
    const d = new Date();
    d.setDate(d.getDate() - 365);
    return d;
}

function formatDateForApi(date) {
    if (!(date instanceof Date)) return '';
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

function getDateRangePayload(startFieldId, endFieldId) {
    const startCmp = Ext.getCmp(startFieldId || 'filtro-di');
    const endCmp = Ext.getCmp(endFieldId || 'filtro-df');
    return {
        DATA_INICIAL: startCmp ? formatDateForApi(startCmp.getValue()) : '',
        DATA_FINAL: endCmp ? formatDateForApi(endCmp.getValue()) : ''
    };
}

function addDateRangeQueryParams(queryParams, startFieldId, endFieldId) {
    const periodo = getDateRangePayload(startFieldId, endFieldId);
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
        reader: new Ext.data.JsonReader({ root: 'results', id: 'id' }, fields)
    });
}

function loadRemoteComboStore(store, url) {
    fetch(url)
        .then(res => res.json())
        .then(data => { store.loadData(data); });
    return store;
}

function createRemoteCombo(config) {
    const store = config.store || createRemoteComboStore(config.fields || [{ name: 'id' }, { name: 'nome' }]);
    if (config.url) {
        loadRemoteComboStore(store, config.url);
    }

    return new Ext.form.ComboBox({
        store: store,
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: config.fieldLabel,
        displayField: config.displayField || 'nome',
        valueField: config.valueField || 'id',
        name: config.name,
        id: config.id,
        mode: 'local',
        allowBlank: config.allowBlank !== undefined ? config.allowBlank : true
    });
}
