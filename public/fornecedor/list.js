document.addEventListener('DOMContentLoaded', function() {
    const tbody = document.getElementById('fornecedores-tbody');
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

    filtroForm.addEventListener('submit', function(e) {
        e.preventDefault();
        carregarFornecedores();
    });

    btnLimpar.addEventListener('click', function() {
        document.location.href = '/index.html';
    });

    btnAdicionar.addEventListener('click', function() {
        document.location.href = 'new.html';
    });

    btnEditar.addEventListener('click', function() {
        if (!selectedId) return;
        localStorage.setItem('edit_fornecedor_id', selectedId);
        document.location.href = 'edit.html';
    });

    btnRemover.addEventListener('click', async function() {
        if (!selectedId) return;
        if (selectedAtivo === false) {
            if (await confirm('Reativar este fornecedor?')) {
                reativarFornecedor(selectedId);
            }
            return;
        }
        if (await confirm('Você tem certeza que quer remover o registro?')) {
            removerFornecedor(selectedId);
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
        td.colSpan = 3;
        td.className = 'no-data-msg';
        if (isError) td.style.color = '#dc2626';
        td.textContent = texto;
        tr.appendChild(td);
        tbody.appendChild(tr);
    }

    function renderTable(fornecedores) {
        tbody.textContent = '';
        clearSelection();

        if (!fornecedores.length) {
            renderMensagem('Nenhum fornecedor encontrado.', false);
            return;
        }

        const fragment = document.createDocumentFragment();
        fornecedores.forEach(fornecedor => {
            const tr = document.createElement('tr');
            const tdNome = document.createElement('td');
            const tdOrdem = document.createElement('td');
            const tdStatus = document.createElement('td');

            tr.dataset.id = fornecedor.id;
            tr.dataset.ativo = fornecedor.ativo === false ? 'false' : 'true';
            tr.className = 'clickable-row';
            if (fornecedor.ativo === false) tr.style.opacity = '0.55';
            tdNome.textContent = fornecedor.nome || '';
            tdOrdem.textContent = fornecedor.ordem != null ? fornecedor.ordem : '';
            tdStatus.textContent = fornecedor.ativo === false ? 'Inativo' : 'Ativo';

            tr.appendChild(tdNome);
            tr.appendChild(tdOrdem);
            tr.appendChild(tdStatus);
            fragment.appendChild(tr);
        });

        tbody.appendChild(fragment);
    }

    function carregarFornecedores() {
        if (activeController) activeController.abort();
        activeController = new AbortController();

        clearSelection();
        renderMensagem('Carregando fornecedores...', false);

        const params = new URLSearchParams();
        if (filtroNomeInput.value.trim()) params.set('q', filtroNomeInput.value.trim());
        params.set('status', filtroStatusSelect.value);

        fetch('/api/fornecedores?' + params.toString(), { signal: activeController.signal })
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

    function removerFornecedor(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Removendo...';

        fetch('/api/fornecedores/deletar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: id })
        })
        .then(res => res.json())
        .then(async result => {
            if (result.success) {
                alert('Fornecedor removido com sucesso!');
                carregarFornecedores();
                return;
            }
            if (result.errors && result.errors.temHistorico) {
                if (await confirm('Este fornecedor possui produtos vinculados e não pode ser removido. Deseja desativá-lo (ele deixa de aparecer nas combos, mas os produtos vinculados continuam funcionando)?')) {
                    return desativarFornecedor(id);
                }
                setActionButtons(Boolean(selectedId));
                return;
            }
            const erroMsg = EstoqueDOM.getErrorReason(result, 'Erro desconhecido');
            alert('Erro ao deletar fornecedor: ' + erroMsg);
            setActionButtons(Boolean(selectedId));
        })
        .catch(err => {
            alert('Erro ao deletar fornecedor: ' + err.message);
            setActionButtons(Boolean(selectedId));
        })
        .finally(() => {
            btnRemover.textContent = 'Remover';
        });
    }

    function desativarFornecedor(id) {
        return fetch('/api/fornecedores/desativar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        })
            .then(res => res.json())
            .then(result => {
                if (result.success) {
                    alert('Fornecedor desativado com sucesso!');
                    carregarFornecedores();
                } else {
                    alert('Erro ao desativar fornecedor: ' + EstoqueDOM.getErrorReason(result, 'Erro desconhecido'));
                    setActionButtons(Boolean(selectedId));
                }
            })
            .catch(err => {
                alert('Erro ao desativar fornecedor: ' + err.message);
                setActionButtons(Boolean(selectedId));
            });
    }

    function reativarFornecedor(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Reativando...';

        fetch('/api/fornecedores/reativar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        })
            .then(res => res.json())
            .then(result => {
                if (result.success) {
                    alert('Fornecedor reativado com sucesso!');
                    carregarFornecedores();
                } else {
                    alert('Erro ao reativar fornecedor: ' + EstoqueDOM.getErrorReason(result, 'Erro desconhecido'));
                    setActionButtons(Boolean(selectedId));
                }
            })
            .catch(err => {
                alert('Erro ao reativar fornecedor: ' + err.message);
                setActionButtons(Boolean(selectedId));
            })
            .finally(() => {
                btnRemover.textContent = selectedAtivo === false ? 'Reativar' : 'Remover';
            });
    }

    carregarFornecedores();
});
