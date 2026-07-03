document.addEventListener('DOMContentLoaded', function() {
    const editId = localStorage.getItem('edit_categoria_id');
    if (!editId) {
        document.location.href = 'list.html';
        return;
    }

    const form = document.getElementById('categoria-form');
    const nomeInput = document.getElementById('categoria-nome');
    const submitBtn = document.getElementById('submit-btn');
    const btnCancelar = document.getElementById('btn-cancelar');
    const errorMsg = document.getElementById('error-message');
    const successMsg = document.getElementById('success-message');

    btnCancelar.addEventListener('click', function() {
        document.location.href = 'list.html';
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

    nomeInput.disabled = true;
    nomeInput.placeholder = 'Carregando dados...';

    fetch('/api/categorias?id=' + encodeURIComponent(editId))
        .then(res => {
            if (!res.ok) throw new Error('Erro ao obter categoria.');
            return res.json();
        })
        .then(data => {
            const results = Array.isArray(data.results) ? data.results : [];
            const record = results[0];
            if (record) {
                nomeInput.value = record.nome || '';
                nomeInput.disabled = false;
                nomeInput.placeholder = 'Nome da categoria';
                submitBtn.disabled = false;
            } else {
                showError('Categoria não encontrada!');
                alert('Erro: Categoria não encontrada!');
                setTimeout(() => {
                    document.location.href = 'list.html';
                }, 1500);
            }
        })
        .catch(err => {
            showError('Erro ao obter categoria: ' + err.message);
            alert('Erro ao obter categoria: ' + err.message);
            setTimeout(() => {
                document.location.href = 'list.html';
            }, 1500);
        });

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const nome = nomeInput.value.trim();
        if (!nome) {
            showError('Nome é obrigatório.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        fetch('/api/categorias/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: editId, nome: nome })
        })
        .then(res => {
            if (!res.ok) throw new Error('Servidor inacessível.');
            return res.json();
        })
        .then(data => {
            if (data.success) {
                showSuccess('Categoria atualizada com sucesso! Redirecionando...');
                document.location.href = 'list.html';
            } else {
                const reason = EstoqueDOM.getErrorReason(data, 'Erro desconhecido');
                showError(reason);
                submitBtn.disabled = false;
                submitBtn.textContent = 'Salvar';
            }
        })
        .catch(err => {
            showError('Servidor inacessível: ' + err.message);
            submitBtn.disabled = false;
            submitBtn.textContent = 'Salvar';
        });
    });
});
