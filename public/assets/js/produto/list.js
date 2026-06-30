document.addEventListener('DOMContentLoaded', function() {
    const tbody = document.getElementById('produtos-tbody');
    const filtroForm = document.getElementById('filtro-form');
    const filtroCodigoInput = document.getElementById('filtro-codigo');
    const filtroDescricaoInput = document.getElementById('filtro-descricao');
    const filtroCategoriaSelect = document.getElementById('filtro-categoria');
    const filtroFornecedorSelect = document.getElementById('filtro-fornecedor');
    const filtroAtivoSelect = document.getElementById('filtro-ativo');
    const btnLimpar = document.getElementById('btn-limpar');
    const btnAdicionar = document.getElementById('btn-adicionar');
    const btnEditar = document.getElementById('btn-editar');
    const btnRemover = document.getElementById('btn-remover');

    let selectedId = null;
    let selectedRow = null;
    let activeController = null;
    let filterTimer = null;

    populateCombo('/api/categorias', filtroCategoriaSelect, 'Selecione...');
    populateCombo('/api/fornecedores', filtroFornecedorSelect, 'Selecione...');

    function populateCombo(url, select, defaultOptionText) {
        return fetch(url)
            .then(res => res.json())
            .then(data => {
                const items = Array.isArray(data.results) ? data.results : [];
                EstoqueDOM.setSelectOptions(select, items, defaultOptionText, item => item.id, item => item.nome);
            })
            .catch(() => {});
    }

    filtroForm.addEventListener('submit', function(e) {
        e.preventDefault();
        carregarProdutos();
    });

    [filtroCodigoInput, filtroDescricaoInput].forEach(input => {
        input.addEventListener('input', function() {
            clearTimeout(filterTimer);
            filterTimer = setTimeout(carregarProdutos, 180);
        });
    });

    [filtroCategoriaSelect, filtroFornecedorSelect, filtroAtivoSelect].forEach(select => {
        select.addEventListener('change', carregarProdutos);
    });

    btnLimpar.addEventListener('click', function() {
        filtroCodigoInput.value = '';
        filtroDescricaoInput.value = '';
        filtroCategoriaSelect.value = '';
        filtroFornecedorSelect.value = '';
        filtroAtivoSelect.value = '';
        carregarProdutos();
    });

    btnAdicionar.addEventListener('click', function() {
        document.location.href = 'new.html';
    });

    btnEditar.addEventListener('click', function() {
        if (!selectedId) return;
        localStorage.setItem('edit_produto_id', selectedId);
        document.location.href = 'edit.html';
    });

    btnRemover.addEventListener('click', function() {
        if (!selectedId) return;
        if (confirm('Você tem certeza que quer remover o registro?')) {
            removerProduto(selectedId);
        }
    });

    tbody.addEventListener('click', function(e) {
        const row = e.target.closest('tr[data-id]');
        if (!row || !tbody.contains(row)) return;
        selectRow(row.dataset.id, row);
    });

    function setActionButtons(hasSelection) {
        btnEditar.disabled = !hasSelection;
        btnRemover.disabled = !hasSelection;
    }

    function clearSelection() {
        if (selectedRow) selectedRow.classList.remove('selected-row');
        selectedId = null;
        selectedRow = null;
        setActionButtons(false);
    }

    function selectRow(id, row) {
        if (selectedId === id) {
            clearSelection();
            return;
        }

        if (selectedRow) selectedRow.classList.remove('selected-row');
        selectedId = id;
        selectedRow = row;
        selectedRow.classList.add('selected-row');
        setActionButtons(true);
    }

    function renderMensagem(texto, isError) {
        tbody.textContent = '';
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 7;
        td.className = 'no-data-msg';
        if (isError) td.style.color = '#dc2626';
        td.textContent = texto;
        tr.appendChild(td);
        tbody.appendChild(tr);
    }

    function renderTable(produtos) {
        tbody.textContent = '';
        clearSelection();

        if (!produtos.length) {
            renderMensagem('Nenhum produto encontrado.', false);
            return;
        }

        const fragment = document.createDocumentFragment();
        produtos.forEach(produto => {
            const tr = document.createElement('tr');
            tr.dataset.id = produto.id;
            tr.className = 'clickable-row';

            const tdCodigo = document.createElement('td');
            tdCodigo.textContent = produto.codigo || '';
            const tdDescricao = document.createElement('td');
            tdDescricao.textContent = produto.descricao || '';
            const tdCusto = document.createElement('td');
            tdCusto.textContent = formatDecimal(produto.valorCusto);
            const tdVenda = document.createElement('td');
            tdVenda.textContent = formatDecimal(produto.valorVenda);
            const tdCategoria = document.createElement('td');
            tdCategoria.textContent = produto.categoria || '';
            const tdFornecedor = document.createElement('td');
            tdFornecedor.textContent = produto.fornecedor || '';
            const tdAtivo = document.createElement('td');
            tdAtivo.textContent = produto.ativo || '';

            tr.appendChild(tdCodigo);
            tr.appendChild(tdDescricao);
            tr.appendChild(tdCusto);
            tr.appendChild(tdVenda);
            tr.appendChild(tdCategoria);
            tr.appendChild(tdFornecedor);
            tr.appendChild(tdAtivo);
            fragment.appendChild(tr);
        });

        tbody.appendChild(fragment);
    }

    function carregarProdutos() {
        if (activeController) activeController.abort();
        activeController = new AbortController();

        clearSelection();
        renderMensagem('Carregando produtos...', false);

        const params = new URLSearchParams();
        if (filtroCodigoInput.value.trim()) params.set('codigo', filtroCodigoInput.value.trim());
        if (filtroDescricaoInput.value.trim()) params.set('descricao', filtroDescricaoInput.value.trim());
        if (filtroCategoriaSelect.value) params.set('categoriaId', filtroCategoriaSelect.value);
        if (filtroFornecedorSelect.value) params.set('fornecedorId', filtroFornecedorSelect.value);
        if (filtroAtivoSelect.value) params.set('ativo', filtroAtivoSelect.value);

        const qs = params.toString();
        fetch('/api/produtos' + (qs ? '?' + qs : ''), { signal: activeController.signal })
            .then(res => {
                if (!res.ok) throw new Error('Erro ao obter dados do servidor.');
                return res.json();
            })
            .then(data => {
                const results = Array.isArray(data.results) ? data.results : [];
                renderTable(results);
            })
            .catch(err => {
                if (err.name === 'AbortError') return;
                renderMensagem('Erro: ' + err.message, true);
            });
    }

    function removerProduto(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Removendo...';

        fetch('/api/produtos/deletar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: id })
        })
        .then(res => res.json())
        .then(result => {
            if (result.success) {
                alert('Produto removido com sucesso!');
                carregarProdutos();
            } else {
                const erroMsg = result.errors && result.errors.reason ? result.errors.reason : 'Erro desconhecido';
                alert('Erro ao deletar produto: ' + erroMsg);
                setActionButtons(Boolean(selectedId));
            }
        })
        .catch(err => {
            alert('Erro ao deletar produto: ' + err.message);
            setActionButtons(Boolean(selectedId));
        })
        .finally(() => {
            btnRemover.textContent = 'Remover';
        });
    }

    carregarProdutos();
});
