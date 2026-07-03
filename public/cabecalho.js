function getCookie(name) {
    const prefix = `${name}=`;
    const cookie = document.cookie.split('; ').find(item => item.startsWith(prefix));
    if (!cookie) return null;

    try {
        return decodeURIComponent(cookie.substring(prefix.length));
    } catch (e) {
        return null;
    }
}

function setCookie(name, value, days) {
    let expires = "";
    if (days) {
        const date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = `; expires=${date.toUTCString()}`;
    }
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value || "")}${expires}; path=/; SameSite=Lax${secure}`;
}

function eraseCookie(name) {
    document.cookie = `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax`;
}

function clearSession() {
    eraseCookie('auth_token');
    eraseCookie('usuario');
    eraseCookie('perfil');
}

function redirectToLogin() {
    window.location.href = '/auth/login.html';
}

function clearSessionAndRedirect() {
    clearSession();
    redirectToLogin();
}

function postJson(url, payload) {
    return fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload || {})
    }).then(function(res) {
        return res.json().catch(function() {
            return {};
        }).then(function(data) {
            if (!res.ok) throw new Error(getErrorReason(data, 'Falha na requisição.'));
            return data;
        });
    });
}

function validateSessionToken(token) {
    return postJson('/api/session/validate', { token: token }).then(function(data) {
        if (!data.success || !data.user) throw new Error('Sessão inválida ou expirada.');
        return data.user;
    });
}

function notifySessionReady() {
    window.usuario = usuario;
    window.perfil = perfil;
    window.dispatchEvent(new CustomEvent('estoque:session-ready', {
        detail: {
            usuario: usuario,
            perfil: perfil
        }
    }));
}
function createOption(value, text) {
    const option = document.createElement('option');
    option.value = value == null ? '' : String(value);
    option.textContent = text == null ? '' : String(text);
    return option;
}

function setSelectOptions(select, items, defaultOptionText, valueGetter, textGetter) {
    const fragment = document.createDocumentFragment();
    fragment.appendChild(createOption('', defaultOptionText || 'Selecione...'));

    (Array.isArray(items) ? items : []).forEach(function(item) {
        fragment.appendChild(createOption(valueGetter(item), textGetter(item)));
    });

    select.replaceChildren(fragment);
}

function renderStatusMessage(container, message, className) {
    const node = document.createElement('div');
    node.className = className || 'no-data-msg';
    node.textContent = message;
    container.replaceChildren(node);
}

function renderHtml(container, html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    container.replaceChildren(template.content.cloneNode(true));
}

function loadUserLojas(select, defaultOptionText, valueType) {
    const username = getCookie('usuario') || window.usuario;
    return fetch('/api/usuario/lojas?username=' + encodeURIComponent(username))
        .then(function(res) {
            if (!res.ok) throw new Error('Erro ao obter lojas do usuário.');
            return res.json();
        })
        .then(function(data) {
            const items = Array.isArray(data.results) ? data.results : [];
            const valueGetter = valueType === 'nome' 
                ? function(item) { return item.nome; } 
                : function(item) { return item.id; };
            setSelectOptions(select, items, defaultOptionText, valueGetter, function(item) { return item.nome; });
            return items;
        })
        .catch(function(err) {
            console.error('Erro ao preencher select de lojas:', err);
            throw err;
        });
}

function formatDateBR(dataStr) {
    if (!dataStr) return "";
    const tIdx = dataStr.indexOf("T");
    const parts = dataStr.split(" ");
    const datePart = tIdx !== -1 ? dataStr.substring(0, tIdx) : parts[0];
    const timePart = tIdx !== -1 ? dataStr.substring(tIdx + 1, tIdx + 9) : parts[1];
    const dateParts = datePart.split("-");

    if (dateParts.length === 3) {
        const formattedDate = `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`;
        if (timePart) {
            return `${formattedDate} às ${timePart}`;
        }
        return formattedDate;
    }
    return dataStr;
}

function getErrorReason(data, fallback) {
    return data && data.errors && data.errors.reason ? data.errors.reason : fallback;
}

window.EstoqueDOM = {
    createOption: createOption,
    setSelectOptions: setSelectOptions,
    renderStatusMessage: renderStatusMessage,
    renderHtml: renderHtml,
    loadUserLojas: loadUserLojas,
    formatDateBR: formatDateBR,
    getErrorReason: getErrorReason
};
const authToken = getCookie('auth_token');
let usuario = getCookie('usuario') || '';
let perfil = getCookie('perfil') || '';

if (!authToken) {
    clearSessionAndRedirect();
    throw new Error('Sessão inválida ou expirada.');
}

validateSessionToken(authToken)
    .then(function(sessionUser) {
        usuario = sessionUser.username;
        perfil = sessionUser.perfil;
        setCookie('usuario', usuario, 1);
        setCookie('perfil', perfil, 1);
        updateHeaderUser(usuario);
        notifySessionReady();
    })
    .catch(function() {
        clearSessionAndRedirect();
    });

if (usuario && perfil) {
    notifySessionReady();
}

function logout() {
    const token = getCookie('auth_token');

    if (token) {
        try {
            const payload = JSON.stringify({ token: token });
            if (navigator.sendBeacon) {
                navigator.sendBeacon('/api/logout', new Blob([payload], { type: 'application/json' }));
            } else if (window.fetch) {
                fetch('/api/logout', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: payload,
                    keepalive: true
                }).catch(function() {});
            }
        } catch (e) {}
    }

    clearSessionAndRedirect();
}

window.logout = logout;

function updateHeaderUser(username) {
    const userNode = document.getElementById('cabecalho-usuario');
    if (userNode) userNode.textContent = username || '';
}

function renderHeader() {
    const headerDiv = document.createElement('div');
    headerDiv.id = 'cabecalho';
    headerDiv.appendChild(document.createTextNode('Usuário: '));

    const userStrong = document.createElement('b');
    userStrong.id = 'cabecalho-usuario';
    userStrong.textContent = usuario || '';
    headerDiv.appendChild(userStrong);

    const passwordLink = document.createElement('a');
    passwordLink.href = '/auth/senha.html';
    passwordLink.textContent = 'Alterar Senha';
    headerDiv.appendChild(passwordLink);

    const logoutLink = document.createElement('a');
    logoutLink.href = '#';
    logoutLink.textContent = 'Sair do Sistema';
    logoutLink.addEventListener('click', function(e) {
        e.preventDefault();
        logout();
    });
    headerDiv.appendChild(logoutLink);
    headerDiv.appendChild(document.createElement('br'));

    document.body.insertBefore(headerDiv, document.body.firstChild);
}
// Renderiza o cabeçalho após o DOM estar pronto
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderHeader);
} else {
    renderHeader();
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

function defaultStartDateFirstDayOfPreviousMonth() {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() - 1, 1);
}

function defaultEndDate30() {
    return defaultDateRange30().dataFinal;
}

function defaultEndDateLastDayOfMonth() {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() + 1, 0);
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

// Injeta favicon dinamicamente caso não exista na página
function injectFavicon() {
    if (!document.head || document.querySelector("link[rel*='icon']")) return;
    
    const linkSvg = document.createElement('link');
    linkSvg.rel = 'icon';
    linkSvg.type = 'image/svg+xml';
    linkSvg.href = '/favicon.svg';
    document.head.appendChild(linkSvg);

    const linkPng = document.createElement('link');
    linkPng.rel = 'alternate icon';
    linkPng.type = 'image/png';
    linkPng.href = '/favicon.png';
    document.head.appendChild(linkPng);

    const linkIco = document.createElement('link');
    linkIco.rel = 'shortcut icon';
    linkIco.href = '/favicon.ico';
    document.head.appendChild(linkIco);
}
injectFavicon();
