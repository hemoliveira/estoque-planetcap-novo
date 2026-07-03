document.addEventListener('DOMContentLoaded', function() {
    const editId = localStorage.getItem('edit_danificado_id');
    if (!editId) {
        document.location.href = 'list.html';
        return;
    }

    const form = document.getElementById('danificado-form');
    const dataInput = document.getElementById('danificado-data');
    const lojaSelect = document.getElementById('danificado-loja');
    const produtosContainer = document.getElementById('produtos-container');
    const btnAddProduto = document.getElementById('btn-add-produto');
    const submitBtn = document.getElementById('submit-btn');
    const btnCancelar = document.getElementById('btn-cancelar');
    const errorMsg = document.getElementById('error-message');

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

    function criarLinhaProduto(codigo, quantidade) {
        return EstoqueDOM.criarLinhaProduto(produtosContainer, Object.assign({ codigo: codigo, quantidade: quantidade }, linhaOpts));
    }

    btnAddProduto.addEventListener('click', function() {
        criarLinhaProduto('', '');
    });

    const username = getCookie('usuario') || window.usuario;

    Promise.all([
        EstoqueDOM.loadUserLojas(lojaSelect, 'Selecione...', 'nome'),
        fetch('/api/danificados/' + encodeURIComponent(editId)).then(res => {
            if (!res.ok) throw new Error('Registro não encontrado.');
            return res.json();
        })
    ]).then(([lojas, record]) => {

        dataInput.value = record.data || '';
        lojaSelect.value = record.lojaNome || '';

        const itens = Array.isArray(record.itens) ? record.itens : [];
        if (itens.length === 0) {
            criarLinhaProduto('', '');
        } else {
            itens.forEach(item => criarLinhaProduto(item.codigo, item.quantidade));
        }
    }).catch(err => {
        showError('Erro ao obter registro: ' + err.message);
        alert('Erro ao obter registro: ' + err.message);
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
        if (codigos.length === 0) {
            showError('Adicione ao menos um produto.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();

        fetch('/api/danificados/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                id: editId,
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
                alert('Registro atualizado com sucesso!');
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
