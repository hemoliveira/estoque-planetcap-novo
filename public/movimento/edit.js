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
        depositoCheque: document.getElementById('mov-depositoCheque'),
        pixTed: document.getElementById('mov-pixTed'),
        boleto: document.getElementById('mov-boleto')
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
        return EstoqueDOM.criarLinhaProduto(produtosContainer, { codigo: codigo, quantidade: quantidade });
    }

    btnAddProduto.addEventListener('click', function() {
        criarLinhaProduto('', '');
    });

    const username = getCookie('usuario') || window.usuario;

    Promise.all([
        EstoqueDOM.loadUserLojas(lojaSelect, 'Selecione...', 'nome'),
        fetch('/api/movimentacoes/' + encodeURIComponent(editId)).then(res => {
            if (!res.ok) throw new Error('Movimento não encontrado.');
            return res.json();
        })
    ]).then(([lojas, record]) => {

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
        alert('Erro ao obter movimento: ' + err.message);
        setTimeout(() => {
            document.location.href = 'list.html';
        }, 1500);
    });

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const data = dataInput.value;
        const loja = lojaSelect.value;
        const { codigos, quantidades } = EstoqueDOM.coletarItens(produtosContainer);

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
