document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('transferencia-form');
    const dataInput = document.getElementById('transferencia-data');
    const origemSelect = document.getElementById('transferencia-origem');
    const destinoSelect = document.getElementById('transferencia-destino');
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

    const linhaOpts = {
        rowStyle: 'display:grid;grid-template-columns:1.5fr 1fr auto;gap:12px;align-items:flex-end;margin-bottom:12px;padding:12px;background:rgba(255,255,255,0.4);border:1px solid var(--card-border);border-radius:8px;',
        btnStyle: 'background:linear-gradient(135deg, #dc2626 0%, #ef4444 100%);color:white;border:none;border-radius:8px;height:40px;padding:0 16px;font-weight:bold;cursor:pointer;'
    };

    btnAdicionarProduto.addEventListener('click', function() {
        EstoqueDOM.criarLinhaProduto(produtosContainer, linhaOpts);
    });

    EstoqueDOM.criarLinhaProduto(produtosContainer, linhaOpts);

    EstoqueDOM.loadUserLojas(origemSelect, 'Selecione...', 'nome')
        .then(items => {
            EstoqueDOM.setSelectOptions(destinoSelect, items, 'Selecione...', item => item.nome, item => item.nome);
        });

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const data = dataInput.value;
        const lojaOrigem = origemSelect.value;
        const lojaDestino = destinoSelect.value;
        const { codigos, quantidades } = EstoqueDOM.coletarItens(produtosContainer);

        if (!data || !lojaOrigem || !lojaDestino) {
            showError('Data, Loja Origem e Loja Destino são obrigatórios.');
            return;
        }
        if (lojaOrigem === lojaDestino) {
            showError('Loja Origem e Loja Destino não podem ser iguais.');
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

        fetch('/api/transferencias/nova', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                data: data,
                lojaOrigem: lojaOrigem,
                lojaDestino: lojaDestino,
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
                showSuccess('Transferência salva com sucesso! Redirecionando...');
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
