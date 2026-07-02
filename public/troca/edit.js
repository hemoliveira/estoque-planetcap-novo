document.addEventListener('DOMContentLoaded', function() {
    const editId = localStorage.getItem('edit_troca_id');
    if (!editId) {
        document.location.href = 'list.html';
        return;
    }

    const form = document.getElementById('troca-form');
    const dataInput = document.getElementById('troca-data');
    const lojaSelect = document.getElementById('troca-loja');
    const codigoOrigemInput = document.getElementById('troca-codigo-origem');
    const qtdeOrigemInput = document.getElementById('troca-qtde-origem');
    const codigoDestinoInput = document.getElementById('troca-codigo-destino');
    const qtdeDestinoInput = document.getElementById('troca-qtde-destino');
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

    function setLoadingState(loading) {
        [dataInput, lojaSelect, codigoOrigemInput, qtdeOrigemInput, codigoDestinoInput, qtdeDestinoInput, submitBtn].forEach(el => {
            el.disabled = loading;
        });
    }

    const username = getCookie('usuario') || window.usuario;

    Promise.all([
        fetch('/api/usuario/lojas?username=' + encodeURIComponent(username)).then(res => res.json()),
        fetch('/api/trocas/' + encodeURIComponent(editId)).then(res => {
            if (!res.ok) throw new Error('Troca não encontrada.');
            return res.json();
        })
    ]).then(([lojasData, record]) => {
        const items = Array.isArray(lojasData.results) ? lojasData.results : [];
        EstoqueDOM.setSelectOptions(lojaSelect, items, 'Selecione...', item => item.nome, item => item.nome);

        dataInput.value = record.data || '';
        lojaSelect.value = record.lojaNome || '';
        codigoOrigemInput.value = record.codigoOrigem || '';
        qtdeOrigemInput.value = record.quantidadeEntrada != null ? record.quantidadeEntrada : '';
        codigoDestinoInput.value = record.codigoDestino || '';
        qtdeDestinoInput.value = record.quantidadeSaida != null ? record.quantidadeSaida : '';

        setLoadingState(false);
    }).catch(err => {
        showError('Erro ao obter troca: ' + err.message);
        alert('Erro ao obter troca: ' + err.message);
        setTimeout(() => {
            document.location.href = 'list.html';
        }, 1500);
    });

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const data = dataInput.value;
        const loja = lojaSelect.value;
        const codigoOrigem = codigoOrigemInput.value.trim();
        const qtdeOrigem = qtdeOrigemInput.value;
        const codigoDestino = codigoDestinoInput.value.trim();
        const qtdeDestino = qtdeDestinoInput.value;

        if (!data || !loja || !codigoOrigem || !qtdeOrigem || !codigoDestino || !qtdeDestino) {
            showError('Todos os campos são obrigatórios.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        fetch('/api/trocas/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                id: editId,
                data: data,
                loja: loja,
                codigoOrigem: codigoOrigem,
                qtdeOrigem: qtdeOrigem,
                codigoDestino: codigoDestino,
                qtdeDestino: qtdeDestino,
                username: username
            })
        })
        .then(res => {
            if (!res.ok) throw new Error('Servidor inacessível.');
            return res.json();
        })
        .then(data => {
            if (data.success) {
                showSuccess('Troca atualizada com sucesso! Redirecionando...');
                document.location.href = 'list.html';
            } else {
                const reason = data.errors ? data.errors.reason : 'Erro desconhecido';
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
