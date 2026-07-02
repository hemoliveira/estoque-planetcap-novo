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

    function criarLinhaProduto(codigo, quantidade) {
        const row = document.createElement('div');
        row.className = 'produto-linha';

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
        codigoInput.required = true;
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
        qtdInput.required = true;
        qtdInput.value = quantidade != null ? quantidade : '';
        qtdGroup.appendChild(qtdLabel);
        qtdGroup.appendChild(qtdInput);

        const btnRemover = document.createElement('button');
        btnRemover.type = 'button';
        btnRemover.className = 'btn-remover-prod';
        btnRemover.textContent = 'Remover';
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
        fetch('/api/danificados/' + encodeURIComponent(editId)).then(res => {
            if (!res.ok) throw new Error('Registro não encontrado.');
            return res.json();
        })
    ]).then(([lojasData, record]) => {
        const items = Array.isArray(lojasData.results) ? lojasData.results : [];
        EstoqueDOM.setSelectOptions(lojaSelect, items, 'Selecione...', item => item.nome, item => item.nome);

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
