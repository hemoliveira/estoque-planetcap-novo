document.addEventListener('DOMContentLoaded', function() {
    const editId = localStorage.getItem('edit_transferencia_id');
    if (!editId) {
        document.location.href = 'list.html';
        return;
    }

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

    function criarLinhaProduto(codigo, quantidade) {
        const row = document.createElement('div');
        row.className = 'produto-linha';
        row.style.cssText = 'display:grid;grid-template-columns:1.5fr 1fr auto;gap:12px;align-items:flex-end;margin-bottom:12px;padding:12px;background:rgba(255,255,255,0.4);border:1px solid var(--card-border);border-radius:8px;';

        const codigoGroup = document.createElement('div');
        codigoGroup.className = 'form-group';
        codigoGroup.style.marginBottom = '0';
        const codigoLabel = document.createElement('label');
        codigoLabel.className = 'form-label';
        codigoLabel.textContent = 'Código';
        const codigoInput = document.createElement('input');
        codigoInput.type = 'text';
        codigoInput.className = 'form-control produto-codigo';
        codigoInput.placeholder = 'Código do produto';
        codigoInput.autocomplete = 'off';
        codigoInput.value = codigo || '';
        codigoGroup.appendChild(codigoLabel);
        codigoGroup.appendChild(codigoInput);

        const qtdGroup = document.createElement('div');
        qtdGroup.className = 'form-group';
        qtdGroup.style.marginBottom = '0';
        const qtdLabel = document.createElement('label');
        qtdLabel.className = 'form-label';
        qtdLabel.textContent = 'Quantidade';
        const qtdInput = document.createElement('input');
        qtdInput.type = 'number';
        qtdInput.className = 'form-control produto-quantidade';
        qtdInput.placeholder = 'Quantidade';
        qtdInput.min = '1';
        qtdInput.autocomplete = 'off';
        qtdInput.value = quantidade != null ? quantidade : '';
        qtdGroup.appendChild(qtdLabel);
        qtdGroup.appendChild(qtdInput);

        const btnRemover = document.createElement('button');
        btnRemover.type = 'button';
        btnRemover.textContent = 'Remover';
        btnRemover.style.cssText = 'background:linear-gradient(135deg, #dc2626 0%, #ef4444 100%);color:white;border:none;border-radius:8px;height:40px;padding:0 16px;font-weight:bold;cursor:pointer;';
        btnRemover.addEventListener('click', function() {
            row.remove();
        });

        row.appendChild(codigoGroup);
        row.appendChild(qtdGroup);
        row.appendChild(btnRemover);
        produtosContainer.appendChild(row);
        return row;
    }

    btnAdicionarProduto.addEventListener('click', function() {
        criarLinhaProduto('', '');
    });

    function setLoadingState(loading) {
        [dataInput, origemSelect, destinoSelect, btnAdicionarProduto, submitBtn].forEach(el => {
            el.disabled = loading;
        });
    }

    const username = getCookie('usuario') || window.usuario;

    Promise.all([
        fetch('/api/usuario/lojas?username=' + encodeURIComponent(username)).then(res => res.json()),
        fetch('/api/transferencias/' + encodeURIComponent(editId)).then(res => {
            if (!res.ok) throw new Error('Transferência não encontrada.');
            return res.json();
        })
    ]).then(([lojasData, record]) => {
        const items = Array.isArray(lojasData.results) ? lojasData.results : [];
        EstoqueDOM.setSelectOptions(origemSelect, items, 'Selecione...', item => item.nome, item => item.nome);
        EstoqueDOM.setSelectOptions(destinoSelect, items, 'Selecione...', item => item.nome, item => item.nome);

        dataInput.value = record.data || '';
        origemSelect.value = record.lojaOrigemNome || '';
        destinoSelect.value = record.lojaDestinoNome || '';

        const itens = Array.isArray(record.itens) ? record.itens : [];
        if (itens.length === 0) {
            criarLinhaProduto('', '');
        } else {
            itens.forEach(item => criarLinhaProduto(item.codigo, item.quantidade));
        }

        setLoadingState(false);
    }).catch(err => {
        showError('Erro ao obter transferência: ' + err.message);
        alert('Erro ao obter transferência: ' + err.message);
        setTimeout(() => {
            document.location.href = 'list.html';
        }, 1500);
    });

    function coletarItens() {
        const codigos = [];
        const quantidades = [];
        produtosContainer.querySelectorAll('.produto-linha').forEach(row => {
            const codigo = row.querySelector('.produto-codigo').value.trim();
            const quantidade = row.querySelector('.produto-quantidade').value;
            if (codigo) {
                codigos.push(codigo);
                quantidades.push(quantidade);
            }
        });
        return { codigos, quantidades };
    }

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const data = dataInput.value;
        const lojaOrigem = origemSelect.value;
        const lojaDestino = destinoSelect.value;
        const { codigos, quantidades } = coletarItens();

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

        fetch('/api/transferencias/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                id: editId,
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
                showSuccess('Transferência atualizada com sucesso! Redirecionando...');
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
