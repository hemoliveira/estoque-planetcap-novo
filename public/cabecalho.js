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

// Páginas liberadas ao perfil LOJA. É só conveniência de navegação: quem
// garante o acesso é a API (api/_lib/permissoes.js).
const PAGINAS_LOJA = /^\/(index\.html)?$|^\/(auth|movimento|troca|danificado)\/|^\/relatorio\/estoque-geral\.html$/;

function redirecionarSePaginaNegada() {
    if (perfil === 'LOJA' && !PAGINAS_LOJA.test(window.location.pathname)) {
        window.location.href = '/index.html';
    }
}

function notifySessionReady() {
    redirecionarSePaginaNegada();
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
    return fetchCached('/api/usuario/lojas?username=' + encodeURIComponent(username))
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

// Redireciona para a home se o usuário logado não for ADMINISTRADOR. Usado
// pelos relatórios restritos a admin; deve rodar de novo quando a sessão
// termina de carregar (evento 'estoque:session-ready'), já que perfil pode
// não estar disponível ainda na primeira chamada.
function requireAdminAccess() {
    const perfilAtual = getCookie('perfil') || window.perfil;
    if (perfilAtual && perfilAtual !== 'ADMINISTRADOR') {
        window.location.href = '/index.html';
    }
}

// Busca um GET com cache em sessionStorage (sobrevive a navegação entre
// páginas, já que este app não é SPA — cada tela recarrega do zero). Usado
// para listas de referência (categorias, fornecedores, lojas) que mudam
// raramente mas são buscadas em quase toda tela. TTL padrão de 5 minutos,
// igual ao cache equivalente no backend (getMapeamentosRelatorios).
function fetchCached(url, ttlMs) {
    ttlMs = ttlMs || 300000;
    const cacheKey = 'fetchCache:' + url;

    try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (Date.now() - parsed.time < ttlMs) {
                return Promise.resolve(parsed.data);
            }
        }
    } catch (e) { /* sessionStorage indisponível ou item corrompido: ignora cache */ }

    return fetch(url)
        .then(function(res) {
            if (!res.ok) throw new Error('Erro ao obter dados do servidor.');
            return res.json();
        })
        .then(function(data) {
            try {
                sessionStorage.setItem(cacheKey, JSON.stringify({ time: Date.now(), data: data }));
            } catch (e) { /* quota excedida ou indisponível: segue sem cache */ }
            return data;
        });
}

window.EstoqueDOM = {
    createOption: createOption,
    setSelectOptions: setSelectOptions,
    renderStatusMessage: renderStatusMessage,
    renderHtml: renderHtml,
    loadUserLojas: loadUserLojas,
    formatDateBR: formatDateBR,
    getErrorReason: getErrorReason,
    requireAdminAccess: requireAdminAccess,
    fetchCached: fetchCached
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

function defaultStartDateFirstDayOfCurrentMonth() {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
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

// Override global window.alert to present beautiful, modern glassmorphic alerts
(function() {
    function injectCustomAlertStyle() {
        if (document.getElementById('custom-alert-style')) return;
        const style = document.createElement('style');
        style.id = 'custom-alert-style';
        style.textContent = `
            .custom-alert-backdrop {
                position: fixed;
                top: 0;
                left: 0;
                width: 100vw;
                height: 100vh;
                background: rgba(15, 23, 42, 0.65);
                backdrop-filter: blur(8px);
                -webkit-backdrop-filter: blur(8px);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 999999;
                opacity: 0;
                transition: opacity 0.2s ease;
            }
            .custom-alert-backdrop.show {
                opacity: 1;
            }
            .custom-alert-box {
                background: rgba(30, 41, 59, 0.95);
                border: 1px solid rgba(255, 255, 255, 0.1);
                box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
                border-radius: 16px;
                padding: 28px;
                width: 400px;
                max-width: 90%;
                transform: scale(0.9) translateY(20px);
                transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
                text-align: center;
                color: #f8fafc;
                font-family: system-ui, -apple-system, sans-serif;
            }
            .custom-alert-backdrop.show .custom-alert-box {
                transform: scale(1) translateY(0);
            }
            .custom-alert-icon {
                width: 56px;
                height: 56px;
                margin: 0 auto 16px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 28px;
            }
            .custom-alert-icon.success {
                background: rgba(34, 197, 94, 0.15);
                color: #22c55e;
                border: 1px solid rgba(34, 197, 94, 0.3);
            }
            .custom-alert-icon.error {
                background: rgba(239, 68, 68, 0.15);
                color: #ef4444;
                border: 1px solid rgba(239, 68, 68, 0.3);
            }
            .custom-alert-icon.info {
                background: rgba(59, 130, 246, 0.15);
                color: #3b82f6;
                border: 1px solid rgba(59, 130, 246, 0.3);
            }
            .custom-alert-title {
                font-size: 18px;
                font-weight: 700;
                margin-bottom: 8px;
                letter-spacing: -0.01em;
            }
            .custom-alert-message {
                font-size: 14px;
                line-height: 1.6;
                color: #94a3b8;
                margin-bottom: 24px;
                word-break: break-word;
            }
            .custom-alert-btn {
                background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
                color: #ffffff;
                border: none;
                border-radius: 8px;
                padding: 10px 24px;
                font-size: 14px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.2s ease;
                outline: none;
                box-shadow: 0 4px 12px rgba(37, 99, 235, 0.2);
            }
            .custom-alert-btn:hover {
                transform: translateY(-1px);
                box-shadow: 0 6px 16px rgba(37, 99, 235, 0.3);
                filter: brightness(1.1);
            }
            .custom-alert-btn:active {
                transform: translateY(0);
            }
            .custom-alert-btn.secondary {
                background: rgba(255, 255, 255, 0.08);
                color: #cbd5e1;
                border: 1px solid rgba(255, 255, 255, 0.15);
                box-shadow: none;
            }
            .custom-alert-btn.secondary:hover {
                background: rgba(255, 255, 255, 0.15);
                box-shadow: none;
                transform: translateY(-1px);
            }
        `;
        document.head.appendChild(style);
    }

    window.alert = function(message) {
        injectCustomAlertStyle();
        
        let type = 'info';
        let title = 'Aviso';
        let iconChar = 'ℹ️';
        
        const lowerMsg = String(message).toLowerCase();
        if (lowerMsg.includes('erro') || lowerMsg.includes('falha') || lowerMsg.includes('não') || lowerMsg.includes('rejeitado') || lowerMsg.includes('inválid')) {
            type = 'error';
            title = 'Erro';
            iconChar = '❌';
        } else if (lowerMsg.includes('sucesso') || lowerMsg.includes('salvo') || lowerMsg.includes('removido') || lowerMsg.includes('concluído') || lowerMsg.includes('atualizado')) {
            type = 'success';
            title = 'Sucesso';
            iconChar = '✔️';
        }
        
        const backdrop = document.createElement('div');
        backdrop.className = 'custom-alert-backdrop';
        
        const box = document.createElement('div');
        box.className = 'custom-alert-box';
        
        const icon = document.createElement('div');
        icon.className = `custom-alert-icon ${type}`;
        icon.textContent = iconChar;
        
        const titleNode = document.createElement('div');
        titleNode.className = 'custom-alert-title';
        titleNode.textContent = title;
        
        const msgNode = document.createElement('div');
        msgNode.className = 'custom-alert-message';
        msgNode.textContent = message;
        
        const btn = document.createElement('button');
        btn.className = 'custom-alert-btn';
        btn.textContent = 'Ok';
        
        box.appendChild(icon);
        box.appendChild(titleNode);
        box.appendChild(msgNode);
        box.appendChild(btn);
        backdrop.appendChild(box);
        
        document.body.appendChild(backdrop);
        
        // Force reflow
        backdrop.offsetHeight;
        backdrop.classList.add('show');
        btn.focus();
        
        const closeAlert = function() {
            window.removeEventListener('keydown', keyHandler);
            backdrop.classList.remove('show');
            backdrop.addEventListener('transitionend', function() {
                backdrop.remove();
            }, { once: true });
        };
        
        const keyHandler = function(e) {
            if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                closeAlert();
            }
        };
        
        btn.addEventListener('click', closeAlert);
        window.addEventListener('keydown', keyHandler);
    };

    window.confirm = function(message) {
        injectCustomAlertStyle();
        
        return new Promise(function(resolve) {
            const backdrop = document.createElement('div');
            backdrop.className = 'custom-alert-backdrop';
            
            const box = document.createElement('div');
            box.className = 'custom-alert-box';
            
            const icon = document.createElement('div');
            icon.className = 'custom-alert-icon info';
            icon.textContent = '❓';
            
            const titleNode = document.createElement('div');
            titleNode.className = 'custom-alert-title';
            titleNode.textContent = 'Confirmação';
            
            const msgNode = document.createElement('div');
            msgNode.className = 'custom-alert-message';
            msgNode.textContent = message;
            
            const btnContainer = document.createElement('div');
            btnContainer.style.display = 'flex';
            btnContainer.style.justifyContent = 'center';
            btnContainer.style.gap = '12px';
            
            const btnCancel = document.createElement('button');
            btnCancel.className = 'custom-alert-btn secondary';
            btnCancel.textContent = 'Cancelar';
            
            const btnConfirm = document.createElement('button');
            btnConfirm.className = 'custom-alert-btn';
            btnConfirm.textContent = 'Confirmar';
            
            btnContainer.appendChild(btnCancel);
            btnContainer.appendChild(btnConfirm);
            
            box.appendChild(icon);
            box.appendChild(titleNode);
            box.appendChild(msgNode);
            box.appendChild(btnContainer);
            backdrop.appendChild(box);
            
            document.body.appendChild(backdrop);
            
            // Force reflow
            backdrop.offsetHeight;
            backdrop.classList.add('show');
            btnConfirm.focus();
            
            const closeConfirm = function(result) {
                window.removeEventListener('keydown', keyHandler);
                backdrop.classList.remove('show');
                setTimeout(function() {
                    backdrop.remove();
                }, 300);
                resolve(result);
            };
            
            const keyHandler = function(e) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    closeConfirm(false);
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    closeConfirm(true);
                }
            };
            
            // Defer adding listeners to prevent capturing the event that triggered the modal
            setTimeout(function() {
                btnConfirm.addEventListener('click', function() { closeConfirm(true); });
                btnCancel.addEventListener('click', function() { closeConfirm(false); });
                window.addEventListener('keydown', keyHandler);
            }, 50);
        });
    };
})();
