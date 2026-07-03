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

function eraseCookie(name) {
    document.cookie = `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax`;
}

function getErrorReason(data, fallback) {
    return data && data.errors && data.errors.reason ? data.errors.reason : fallback;
}

async function postJson(url, payload) {
    let response;
    try {
        response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
    } catch (e) {
        throw new Error('Servidor inacessível.');
    }

    let data = null;
    try {
        data = await response.json();
    } catch (e) {
        if (!response.ok) {
            throw new Error('Falha na autenticação ou servidor inacessível.');
        }
        throw new Error('Resposta inválida do servidor.');
    }

    if (!response.ok) {
        throw new Error(getErrorReason(data, 'Falha na autenticação.'));
    }

    return data;
}

document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('login-form');
    const submitBtn = document.getElementById('submit-btn');
    const errorMsg = document.getElementById('error-message');
    const token = getCookie('auth_token');

    if (token) {
        fetch('/api/session/validate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ token })
        })
            .then(async function(response) {
                let data = null;
                try {
                    data = await response.json();
                } catch (e) {
                    // Resposta sem corpo JSON válido: não dá pra saber se o token
                    // é inválido ou se foi um problema passageiro do servidor.
                    // Não apaga a sessão nesse caso.
                    return;
                }

                if (response.ok && data && data.success) {
                    setCookie('usuario', data.user.username, 1);
                    setCookie('perfil', data.user.perfil, 1);
                    window.location.href = '/index.html';
                    return;
                }

                // Só apaga a sessão quando o servidor respondeu de forma
                // explícita que o token é inválido/expirado (401).
                if (response.status === 401) {
                    eraseCookie('auth_token');
                    eraseCookie('usuario');
                    eraseCookie('perfil');
                }
            })
            .catch(function() {
                // Falha de rede/servidor inacessível: mantém a sessão como está,
                // já que não houve resposta autoritativa dizendo que o token é inválido.
            });
    } else {
        eraseCookie('usuario');
        eraseCookie('perfil');
    }

    form.addEventListener('submit', async function(e) {
        e.preventDefault();

        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;

        if (!username || !password) {
            showError('Usuário e senha são obrigatórios.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Enviando...';
        hideError();

        try {
            const data = await postJson('/api/login', { username, password });

            if (!data.success) {
                throw new Error(getErrorReason(data, 'Falha na autenticação.'));
            }

            if (!data.token || !data.user) {
                throw new Error('Resposta inválida do servidor.');
            }

            setCookie('auth_token', data.token, 1);
            setCookie('usuario', data.user.username, 1);
            setCookie('perfil', data.user.perfil, 1);
            window.location.href = '/index.html';
        } catch (err) {
            showError(err.message);
            submitBtn.disabled = false;
            submitBtn.textContent = 'Entrar';
        }
    });

    function showError(msg) {
        errorMsg.textContent = msg;
        errorMsg.style.display = 'block';
    }

    function hideError() {
        errorMsg.textContent = '';
        errorMsg.style.display = 'none';
    }
});
