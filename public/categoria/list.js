document.addEventListener('DOMContentLoaded', function () {
    const tbody = document.getElementById('categorias-tbody');
    const filtroForm = document.getElementById('filtro-form');
    const filtroNomeInput = document.getElementById('filtro-nome');
    const btnLimpar = document.getElementById('btn-limpar');
    const btnAdicionar = document.getElementById('btn-adicionar');
    const btnEditar = document.getElementById('btn-editar');
    const btnRemover = document.getElementById('btn-remover');

    let selectedId = null;
    let selectedRow = null;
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

            tr.dataset.id = categoria.id;
            tr.className = 'clickable-row';
            tdNome.textContent = categoria.nome || '';

            tr.appendChild(tdNome);
            fragment.appendChild(tr);
        });

        tbody.appendChild(fragment);
    }

    function carregarCategorias() {
        if (activeController) activeController.abort();
        activeController = new AbortController();

        clearSelection();
        renderMensagem('Carregando categorias...', false);

        const filtro = filtroNomeInput.value.trim();
        const url = '/api/categorias' + (filtro ? '?q=' + encodeURIComponent(filtro) : '');

        fetch(url, { signal: activeController.signal })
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
            .then(result => {
                if (result.success) {
                    alert('Categoria removida com sucesso!');
                    carregarCategorias();
                } else {
                    const erroMsg = EstoqueDOM.getErrorReason(result, 'Erro desconhecido');
                    alert('Erro ao deletar categoria: ' + erroMsg);
                    setActionButtons(Boolean(selectedId));
                }
            })
            .catch(err => {
                alert('Erro ao deletar categoria: ' + err.message);
                setActionButtons(Boolean(selectedId));
            })
            .finally(() => {
                btnRemover.textContent = 'Remover';
            });
    }

    carregarCategorias();
});
