document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('senha-form');
    const submitBtn = document.getElementById('submit-btn');
    const errorMsg = document.getElementById('error-message');
    const successMsg = document.getElementById('success-message');
    const btnCancelar = document.getElementById('btn-cancelar');

    // Cancelar retorna para a página principal
    btnCancelar.addEventListener('click', function() {
        window.location.href = '/index.html';
    });

    form.addEventListener('submit', async function(e) {
        e.preventDefault();

        const currentPassword = document.getElementById('currentPassword').value;
        const newPassword = document.getElementById('newPassword').value;

        if (!currentPassword || !newPassword) {
            showError('Todos os campos são obrigatórios.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Enviando...';
        hideError();
        hideSuccess();

        // Obtém o usuário atual do cookie
        const username = window.usuario || getCookie('usuario') || '';

        try {
            const response = await fetch('/api/usuarios/alterar-senha', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    username,
                    currentPassword,
                    newPassword
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.errors && data.errors.reason ? data.errors.reason : 'Falha ao alterar senha.');
            }

            showSuccess('Senha alterada com sucesso! Redirecionando...');
            setTimeout(function() {
                document.location.href = '/index.html';
            }, 1500);

        } catch (err) {
            showError(err.message);
            submitBtn.disabled = false;
            submitBtn.textContent = 'Salvar';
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

    function showSuccess(msg) {
        successMsg.textContent = msg;
        successMsg.style.display = 'block';
    }

    function hideSuccess() {
        successMsg.textContent = '';
        successMsg.style.display = 'none';
    }
});
