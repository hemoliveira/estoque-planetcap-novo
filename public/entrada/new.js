document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('entrada-form');
    const dataInput = document.getElementById('entrada-data');
    const lojaSelect = document.getElementById('entrada-loja');
    const produtosContainer = document.getElementById('produtos-container');
    const btnAdicionarProduto = document.getElementById('btn-adicionar-produto');
    const submitBtn = document.getElementById('submit-btn');
    const btnCancelar = document.getElementById('btn-cancelar');
    const errorMsg = document.getElementById('error-message');
    const successMsg = document.getElementById('success-message');
    const username = getCookie('usuario') || window.usuario;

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

    const linhaOpts = { required: true };

    btnAdicionarProduto.addEventListener('click', function() {
        EstoqueDOM.criarLinhaProduto(produtosContainer, linhaOpts);
    });

    EstoqueDOM.criarLinhaProduto(produtosContainer, linhaOpts);

    EstoqueDOM.loadUserLojas(lojaSelect, 'Selecione...', 'nome');

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const data = dataInput.value;
        const loja = lojaSelect.value;
        const { codigos, quantidades } = EstoqueDOM.coletarItens(produtosContainer);

        if (!data || !loja) {
            showError('Data e Loja são obrigatórios.');
            return;
        }
        if (codigos.length === 0) {
            showError('Adicione ao menos um produto.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        fetch('/api/entradas/nova', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                data: data,
                loja: loja,
                codigo: codigos,
                quantidade: quantidades,
                username: username
            })
        })
        .then(res => {
            if (!res.ok) throw new Error('Servidor inacessível.');
            return res.json();
        })
        .then(data => {
            if (data.success) {
                showSuccess('Entrada salva com sucesso! Redirecionando...');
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
