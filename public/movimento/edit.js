document.addEventListener('DOMContentLoaded', function() {
    const editId = localStorage.getItem('edit_movimento_id');
    if (!editId) {
        document.location.href = 'list.html';
        return;
    }

    const form = document.getElementById('movimento-form');
    const dataInput = document.getElementById('mov-data');
    const lojaSelect = document.getElementById('mov-loja');
    const moneyFields = {
        movimentoTotal: document.getElementById('mov-total'),
        planos: document.getElementById('mov-planos'),
        criacoes: document.getElementById('mov-criacoes'),
        acessorios: document.getElementById('mov-acessorios'),
        costuras: document.getElementById('mov-costuras'),
        modaPraia: document.getElementById('mov-modaPraia'),
        visaCredito: document.getElementById('mov-visaCredito'),
        visaDebito: document.getElementById('mov-visaDebito'),
        masterCredito: document.getElementById('mov-masterCredito'),
        masterDebito: document.getElementById('mov-masterDebito'),
        amexCredito: document.getElementById('mov-amexCredito'),
        hipercardCredito: document.getElementById('mov-hipercardCredito'),
        depositoDinheiro: document.getElementById('mov-depositoDinheiro'),
        depositoCheque: document.getElementById('mov-depositoCheque')
    };
    const intFields = {
        qtdeBonesBordados: document.getElementById('mov-bonesBordados'),
        qtdeBonesLisos: document.getElementById('mov-bonesLisos')
    };
    const despesasInput = document.getElementById('mov-despesas');
    const observacoesInput = document.getElementById('mov-observacoes');
    const produtosContainer = document.getElementById('produtos-container');
    const btnAddProduto = document.getElementById('btn-add-produto');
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
        btnRemover.className = 'btn-submit';
        btnRemover.style.cssText = 'margin-top: 0; height: 36px; padding: 0 16px; width: auto; font-size: 13.5px; background: linear-gradient(135deg, #dc2626 0%, #ef4444 100%);';
        btnRemover.addEventListener('click', function() {
            row.remove();
        });

        row.appendChild(codigoGroup);
        row.appendChild(qtdGroup);
        row.appendChild(btnRemover);
        produtosContainer.appendChild(row);
        return row;
    }

    btnAddProduto.addEventListener('click', function() {
        criarLinhaProduto('', '');
    });

    const username = getCookie('usuario') || window.usuario;

    Promise.all([
        fetch('/api/usuario/lojas?username=' + encodeURIComponent(username)).then(res => res.json()),
        fetch('/api/movimentacoes/' + encodeURIComponent(editId)).then(res => {
            if (!res.ok) throw new Error('Movimento não encontrado.');
            return res.json();
        })
    ]).then(([lojasData, record]) => {
        const items = Array.isArray(lojasData.results) ? lojasData.results : [];
        EstoqueDOM.setSelectOptions(lojaSelect, items, 'Selecione...', item => item.nome, item => item.nome);

        dataInput.value = record.data || '';
        lojaSelect.value = record.lojaNome || '';

        Object.keys(moneyFields).forEach(key => {
            moneyFields[key].value = formatDecimal(record[key]);
        });
        Object.keys(intFields).forEach(key => {
            intFields[key].value = formatInt(record[key]);
        });
        despesasInput.value = record.despesas || '';
        observacoesInput.value = record.observacoes || '';

        const itens = Array.isArray(record.itens) ? record.itens : [];
        itens.forEach(item => criarLinhaProduto(item.codigo, item.quantidade));
    }).catch(err => {
        showError('Erro ao obter movimento: ' + err.message);
        alert('Erro ao obter movimento: ' + err.message);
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
        const loja = lojaSelect.value;
        const { codigos, quantidades } = coletarItens();

        if (!data || !loja) {
            showError('Data e Loja são obrigatórios.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        const payload = {
            id: editId,
            data: data,
            loja: loja,
            codigo: codigos,
            quantidade: quantidades,
            username: username,
            despesas: despesasInput.value,
            observacoes: observacoesInput.value
        };
        Object.keys(moneyFields).forEach(key => {
            payload[key] = moneyFields[key].value;
        });
        Object.keys(intFields).forEach(key => {
            payload[key] = intFields[key].value;
        });

        fetch('/api/movimentacoes/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        })
        .then(res => {
            if (!res.ok) throw new Error('Servidor inacessível.');
            return res.json();
        })
        .then(data => {
            if (data.success) {
                showSuccess('Movimento atualizado com sucesso! Redirecionando...');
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
