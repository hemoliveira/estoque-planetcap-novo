document.addEventListener('DOMContentLoaded', function() {
    const editId = localStorage.getItem('edit_produto_id');
    if (!editId) {
        document.location.href = 'list.html';
        return;
    }

    const form = document.getElementById('produto-form');
    const codigoInput = document.getElementById('produto-codigo');
    const descricaoInput = document.getElementById('produto-descricao');
    const valorCustoInput = document.getElementById('produto-valor-custo');
    const valorVendaInput = document.getElementById('produto-valor-venda');
    const categoriaSelect = document.getElementById('produto-categoria');
    const fornecedorSelect = document.getElementById('produto-fornecedor');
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

    function populateCombo(url, select, defaultOptionText) {
        return EstoqueDOM.fetchCached(url)
            .then(data => {
                const items = Array.isArray(data.results) ? data.results : [];
                EstoqueDOM.setSelectOptions(select, items, defaultOptionText, item => item.nome, item => item.nome);
            })
            .catch(() => {});
    }

    // A combo só lista itens ativos; se o produto já usa uma categoria/fornecedor
    // que foi desativada depois, ela precisa continuar aparecendo aqui (senão o
    // campo fica em branco e salvar apaga essa referência do produto).
    function ensureOptionPresent(select, value) {
        if (!value) return;
        const jaExiste = Array.from(select.options).some(opt => opt.value === value);
        if (!jaExiste) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value + ' (inativo)';
            select.appendChild(option);
        }
    }

    function setLoadingState(loading) {
        [codigoInput, descricaoInput, valorCustoInput, valorVendaInput, categoriaSelect, fornecedorSelect, submitBtn].forEach(el => {
            el.disabled = loading;
        });
    }

    setLoadingState(true);

    Promise.all([
        populateCombo('/api/categorias', categoriaSelect, 'Selecione...'),
        populateCombo('/api/fornecedores', fornecedorSelect, 'Selecione...'),
        fetch('/api/produtos/' + encodeURIComponent(editId)).then(res => res.json())
    ]).then(([, , produtoData]) => {
        if (!produtoData.success) {
            alert('Erro: ' + EstoqueDOM.getErrorReason(produtoData, 'Produto não encontrado!'));
            setTimeout(() => {
                document.location.href = 'list.html';
            }, 1500);
            return;
        }

        const record = produtoData.data;
        codigoInput.value = record.codigo || '';
        descricaoInput.value = record.descricao || '';
        valorCustoInput.value = formatDecimal(record.valorCusto);
        valorVendaInput.value = formatDecimal(record.valorVenda);
        ensureOptionPresent(categoriaSelect, record.categoria);
        ensureOptionPresent(fornecedorSelect, record.fornecedor);
        categoriaSelect.value = record.categoria || '';
        fornecedorSelect.value = record.fornecedor || '';

        setLoadingState(false);
    }).catch(err => {
        alert('Erro ao obter produto: ' + err.message);
        setTimeout(() => {
            document.location.href = 'list.html';
        }, 1500);
    });

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const codigo = codigoInput.value.trim();
        const descricao = descricaoInput.value.trim();
        const valorCusto = valorCustoInput.value.trim();
        const valorVenda = valorVendaInput.value.trim();
        const categoria = categoriaSelect.value;
        const fornecedor = fornecedorSelect.value;

        if (!codigo || !descricao) {
            showError('Código e Descrição são obrigatórios.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        fetch('/api/produtos/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                id: editId,
                codigo: codigo,
                descricao: descricao,
                valorCusto: valorCusto,
                valorVenda: valorVenda,
                categoria: categoria,
                fornecedor: fornecedor
            })
        })
        .then(res => {
            if (!res.ok) throw new Error('Servidor inacessível.');
            return res.json();
        })
        .then(data => {
            if (data.success) {
                showSuccess('Produto atualizado com sucesso! Redirecionando...');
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
