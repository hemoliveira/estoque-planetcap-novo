document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('danificado-form');
    const dataInput = document.getElementById('danificado-data');
    const lojaSelect = document.getElementById('danificado-loja');
    const produtosContainer = document.getElementById('produtos-container');
    const btnAddProduto = document.getElementById('btn-add-produto');
    const submitBtn = document.getElementById('submit-btn');
    const btnCancelar = document.getElementById('btn-cancelar');
    const errorMsg = document.getElementById('error-message');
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

    const linhaOpts = { required: true };

    btnAddProduto.addEventListener('click', function() {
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

        fetch('/api/danificados/nova', {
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
                alert('Registro salvo com sucesso!');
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
