document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('produto-form');
    const codigoInput = document.getElementById('produto-codigo');
    const descricaoInput = document.getElementById('produto-descricao');
    const valorCustoInput = document.getElementById('produto-valor-custo');
    const valorVendaInput = document.getElementById('produto-valor-venda');
    const categoriaSelect = document.getElementById('produto-categoria');
    const fornecedorSelect = document.getElementById('produto-fornecedor');
    const ativoSelect = document.getElementById('produto-ativo');
    const submitBtn = document.getElementById('submit-btn');
    const btnCancelar = document.getElementById('btn-cancelar');
    const errorMsg = document.getElementById('error-message');
    const successMsg = document.getElementById('success-message');

    btnCancelar.addEventListener('click', function() {
        document.location.href = 'list.html';
    });

    function populateCombo(url, select, defaultOptionText) {
        return fetch(url)
            .then(res => res.json())
            .then(data => {
                const items = Array.isArray(data.results) ? data.results : [];
                EstoqueDOM.setSelectOptions(select, items, defaultOptionText, item => item.nome, item => item.nome);
            })
            .catch(() => {});
    }

    populateCombo('/api/categorias', categoriaSelect, 'Selecione...');
    populateCombo('/api/fornecedores', fornecedorSelect, 'Selecione...');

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

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const codigo = codigoInput.value.trim();
        const descricao = descricaoInput.value.trim();
        const valorCusto = valorCustoInput.value.trim();
        const valorVenda = valorVendaInput.value.trim();
        const categoria = categoriaSelect.value;
        const fornecedor = fornecedorSelect.value;
        const ativo = ativoSelect.value;

        if (!codigo || !descricao) {
            showError('Código e Descrição são obrigatórios.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        fetch('/api/produtos/novo', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                codigo: codigo,
                descricao: descricao,
                valorCusto: valorCusto,
                valorVenda: valorVenda,
                categoria: categoria,
                fornecedor: fornecedor,
                ativo: ativo
            })
        })
        .then(res => {
            if (!res.ok) throw new Error('Servidor inacessível.');
            return res.json();
        })
        .then(data => {
            if (data.success) {
                showSuccess('Produto salvo com sucesso! Redirecionando...');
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
