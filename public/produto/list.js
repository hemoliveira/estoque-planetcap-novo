document.addEventListener('DOMContentLoaded', function () {
    const tbody = document.getElementById('produtos-tbody');
    const filtroForm = document.getElementById('filtro-form');
    const filtroCodigoInput = document.getElementById('filtro-codigo');
    const filtroDescricaoInput = document.getElementById('filtro-descricao');
    const filtroCategoriaSelect = document.getElementById('filtro-categoria');
    const filtroFornecedorSelect = document.getElementById('filtro-fornecedor');
    const filtroStatusSelect = document.getElementById('filtro-status');
    const btnLimpar = document.getElementById('btn-limpar');
    const btnAdicionar = document.getElementById('btn-adicionar');
    const btnEditar = document.getElementById('btn-editar');
    const btnRemover = document.getElementById('btn-remover');

    let selectedId = null;
    let selectedRow = null;
    let selectedAtivo = true;
    let activeController = null;

    populateCombo('/api/categorias', filtroCategoriaSelect, 'Selecione...');
    populateCombo('/api/fornecedores', filtroFornecedorSelect, 'Selecione...');

    function populateCombo(url, select, defaultOptionText) {
        return EstoqueDOM.fetchCached(url)
            .then(data => {
                const items = Array.isArray(data.results) ? data.results : [];
                EstoqueDOM.setSelectOptions(select, items, defaultOptionText, item => item.id, item => item.nome);
            })
            .catch(() => { });
    }

    filtroForm.addEventListener('submit', function (e) {
        e.preventDefault();
        carregarProdutos();
    });

    btnLimpar.addEventListener('click', function () {
        document.location.href = '/index.html';
    });

    btnAdicionar.addEventListener('click', function () {
        document.location.href = 'new.html';
    });

    btnEditar.addEventListener('click', function () {
        if (!selectedId) return;
        localStorage.setItem('edit_produto_id', selectedId);
        document.location.href = 'edit.html';
    });

    btnRemover.addEventListener('click', async function () {
        if (!selectedId) return;
        if (selectedAtivo === false) {
            if (await confirm('Reativar este produto?')) {
                reativarProduto(selectedId);
            }
            return;
        }
        if (await confirm('Você tem certeza que quer remover o registro?')) {
            removerProduto(selectedId);
        }
    });

    tbody.addEventListener('click', function (e) {
        const row = e.target.closest('tr[data-id]');
        if (!row || !tbody.contains(row)) return;
        selectRow(row.dataset.id, row);
    });

    function setActionButtons(hasSelection) {
        btnEditar.disabled = !hasSelection;
        btnRemover.disabled = !hasSelection;
        btnRemover.textContent = hasSelection && selectedAtivo === false ? 'Reativar' : 'Remover';
    }

    function clearSelection() {
        if (selectedRow) selectedRow.classList.remove('selected-row');
        selectedId = null;
        selectedRow = null;
        selectedAtivo = true;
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
        selectedAtivo = row.dataset.ativo !== 'false';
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
            tr.dataset.ativo = produto.ativo === false ? 'false' : 'true';
            tr.className = 'clickable-row';
            if (produto.ativo === false) tr.style.opacity = '0.55';

            const tdCodigo = document.createElement('td');
            tdCodigo.textContent = produto.codigo || '';
            const tdDescricao = document.createElement('td');
            tdDescricao.textContent = produto.descricao || '';
            tdDescricao.style.textAlign = 'left';
            const tdCusto = document.createElement('td');
            tdCusto.textContent = formatDecimal(produto.valorCusto);
            const tdVenda = document.createElement('td');
            tdVenda.textContent = formatDecimal(produto.valorVenda);
            const tdCategoria = document.createElement('td');
            tdCategoria.textContent = produto.categoria || '';
            const tdFornecedor = document.createElement('td');
            tdFornecedor.textContent = produto.fornecedor || '';
            const tdStatus = document.createElement('td');
            tdStatus.textContent = produto.ativo === false ? 'Inativo' : 'Ativo';

            tr.appendChild(tdCodigo);
            tr.appendChild(tdDescricao);
            tr.appendChild(tdCusto);
            tr.appendChild(tdVenda);
            tr.appendChild(tdCategoria);
            tr.appendChild(tdFornecedor);
            tr.appendChild(tdStatus);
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
        if (filtroStatusSelect.value) params.set('status', filtroStatusSelect.value);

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
            .then(async result => {
                if (result.success) {
                    alert('Produto removido com sucesso!');
                    carregarProdutos();
                    return;
                }
                if (result.errors && result.errors.temHistorico) {
                    if (await confirm('Este produto possui histórico e não pode ser removido. Deseja desativá-lo (ele deixa de aparecer nas listagens, mas o histórico é preservado)?')) {
                        return desativarProduto(id);
                    }
                    setActionButtons(Boolean(selectedId));
                    return;
                }
                const erroMsg = EstoqueDOM.getErrorReason(result, 'Erro desconhecido');
                alert('Erro ao deletar produto: ' + erroMsg);
                setActionButtons(Boolean(selectedId));
            })
            .catch(err => {
                alert('Erro ao deletar produto: ' + err.message);
                setActionButtons(Boolean(selectedId));
            })
            .finally(() => {
                btnRemover.textContent = 'Remover';
            });
    }

    function desativarProduto(id) {
        return fetch('/api/produtos/desativar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        })
            .then(res => res.json())
            .then(result => {
                if (result.success) {
                    alert('Produto desativado com sucesso!');
                    carregarProdutos();
                } else {
                    alert('Erro ao desativar produto: ' + EstoqueDOM.getErrorReason(result, 'Erro desconhecido'));
                    setActionButtons(Boolean(selectedId));
                }
            })
            .catch(err => {
                alert('Erro ao desativar produto: ' + err.message);
                setActionButtons(Boolean(selectedId));
            });
    }

    function reativarProduto(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Reativando...';

        fetch('/api/produtos/reativar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        })
            .then(res => res.json())
            .then(result => {
                if (result.success) {
                    alert('Produto reativado com sucesso!');
                    carregarProdutos();
                } else {
                    alert('Erro ao reativar produto: ' + EstoqueDOM.getErrorReason(result, 'Erro desconhecido'));
                    setActionButtons(Boolean(selectedId));
                }
            })
            .catch(err => {
                alert('Erro ao reativar produto: ' + err.message);
                setActionButtons(Boolean(selectedId));
            })
            .finally(() => {
                btnRemover.textContent = selectedAtivo === false ? 'Reativar' : 'Remover';
            });
    }

    carregarProdutos();
});
