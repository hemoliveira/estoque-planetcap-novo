document.addEventListener('DOMContentLoaded', function () {
    const tbody = document.getElementById('categorias-tbody');
    const filtroForm = document.getElementById('filtro-form');
    const filtroNomeInput = document.getElementById('filtro-nome');
    const filtroStatusSelect = document.getElementById('filtro-status');
    const btnLimpar = document.getElementById('btn-limpar');
    const btnAdicionar = document.getElementById('btn-adicionar');
    const btnEditar = document.getElementById('btn-editar');
    const btnRemover = document.getElementById('btn-remover');

    let selectedId = null;
    let selectedRow = null;
    let selectedAtivo = true;
    let activeController = null;
    let filterTimer = null;

    filtroForm.addEventListener('submit', function (e) {
        e.preventDefault();
        carregarCategorias();
    });

    filtroNomeInput.addEventListener('input', function () {
        clearTimeout(filterTimer);
        filterTimer = setTimeout(carregarCategorias, 300);
    });

    btnLimpar.addEventListener('click', function () {
        document.location.href = '/index.html';
    });

    btnAdicionar.addEventListener('click', function () {
        document.location.href = 'new.html';
    });

    btnEditar.addEventListener('click', function () {
        if (!selectedId) return;
        localStorage.setItem('edit_categoria_id', selectedId);
        document.location.href = 'edit.html';
    });

    btnRemover.addEventListener('click', async function () {
        if (!selectedId) return;
        if (selectedAtivo === false) {
            if (await confirm('Reativar esta categoria?')) {
                reativarCategoria(selectedId);
            }
            return;
        }
        if (await confirm('Você tem certeza que quer remover o registro?')) {
            removerCategoria(selectedId);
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
        td.colSpan = 2;
        td.className = 'no-data-msg';
        if (isError) td.style.color = '#dc2626';
        td.textContent = texto;
        tr.appendChild(td);
        tbody.appendChild(tr);
    }

    function renderTable(categorias) {
        tbody.textContent = '';
        clearSelection();

        if (!categorias.length) {
            renderMensagem('Nenhuma categoria encontrada.', false);
            return;
        }

        const fragment = document.createDocumentFragment();
        categorias.forEach(categoria => {
            const tr = document.createElement('tr');
            const tdNome = document.createElement('td');
            const tdStatus = document.createElement('td');

            tr.dataset.id = categoria.id;
            tr.dataset.ativo = categoria.ativo === false ? 'false' : 'true';
            tr.className = 'clickable-row';
            if (categoria.ativo === false) tr.style.opacity = '0.55';
            tdNome.textContent = categoria.nome || '';
            tdStatus.textContent = categoria.ativo === false ? 'Inativo' : 'Ativo';

            tr.appendChild(tdNome);
            tr.appendChild(tdStatus);
            fragment.appendChild(tr);
        });

        tbody.appendChild(fragment);
    }

    function carregarCategorias() {
        if (activeController) activeController.abort();
        activeController = new AbortController();

        clearSelection();
        renderMensagem('Carregando categorias...', false);

        const params = new URLSearchParams();
        if (filtroNomeInput.value.trim()) params.set('q', filtroNomeInput.value.trim());
        params.set('status', filtroStatusSelect.value);

        fetch('/api/categorias?' + params.toString(), { signal: activeController.signal })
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

    function removerCategoria(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Removendo...';

        fetch('/api/categorias/deletar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: id })
        })
            .then(res => res.json())
            .then(async result => {
                if (result.success) {
                    alert('Categoria removida com sucesso!');
                    carregarCategorias();
                    return;
                }
                if (result.errors && result.errors.temHistorico) {
                    if (await confirm('Esta categoria possui produtos vinculados e não pode ser removida. Deseja desativá-la (ela deixa de aparecer nas combos, mas os produtos vinculados continuam funcionando)?')) {
                        return desativarCategoria(id);
                    }
                    setActionButtons(Boolean(selectedId));
                    return;
                }
                const erroMsg = EstoqueDOM.getErrorReason(result, 'Erro desconhecido');
                alert('Erro ao deletar categoria: ' + erroMsg);
                setActionButtons(Boolean(selectedId));
            })
            .catch(err => {
                alert('Erro ao deletar categoria: ' + err.message);
                setActionButtons(Boolean(selectedId));
            })
            .finally(() => {
                btnRemover.textContent = 'Remover';
            });
    }

    function desativarCategoria(id) {
        return fetch('/api/categorias/desativar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        })
            .then(res => res.json())
            .then(result => {
                if (result.success) {
                    alert('Categoria desativada com sucesso!');
                    carregarCategorias();
                } else {
                    alert('Erro ao desativar categoria: ' + EstoqueDOM.getErrorReason(result, 'Erro desconhecido'));
                    setActionButtons(Boolean(selectedId));
                }
            })
            .catch(err => {
                alert('Erro ao desativar categoria: ' + err.message);
                setActionButtons(Boolean(selectedId));
            });
    }

    function reativarCategoria(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Reativando...';

        fetch('/api/categorias/reativar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        })
            .then(res => res.json())
            .then(result => {
                if (result.success) {
                    alert('Categoria reativada com sucesso!');
                    carregarCategorias();
                } else {
                    alert('Erro ao reativar categoria: ' + EstoqueDOM.getErrorReason(result, 'Erro desconhecido'));
                    setActionButtons(Boolean(selectedId));
                }
            })
            .catch(err => {
                alert('Erro ao reativar categoria: ' + err.message);
                setActionButtons(Boolean(selectedId));
            })
            .finally(() => {
                btnRemover.textContent = selectedAtivo === false ? 'Reativar' : 'Remover';
            });
    }

    carregarCategorias();
});
