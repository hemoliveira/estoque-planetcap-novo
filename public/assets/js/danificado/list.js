document.addEventListener('DOMContentLoaded', function() {
    const tbody = document.getElementById('danificados-tbody');
    const filtroForm = document.getElementById('filtro-form');
    const filtroDiInput = document.getElementById('filtro-di');
    const filtroDfInput = document.getElementById('filtro-df');
    const filtroLojaSelect = document.getElementById('filtro-loja');
    const btnLimpar = document.getElementById('btn-limpar');
    const btnAdicionar = document.getElementById('btn-adicionar');
    const btnEditar = document.getElementById('btn-editar');
    const btnRemover = document.getElementById('btn-remover');

    let selectedId = null;
    let selectedRow = null;
    let activeController = null;

    filtroDiInput.value = formatDateForApi(defaultStartDate30());
    filtroDfInput.value = formatDateForApi(defaultEndDate30());

    const username = getCookie('usuario') || window.usuario;
    fetch('/api/usuario/lojas?username=' + encodeURIComponent(username))
        .then(res => res.json())
        .then(data => {
            const items = Array.isArray(data.results) ? data.results : [];
            EstoqueDOM.setSelectOptions(filtroLojaSelect, items, 'Selecione...', item => item.id, item => item.nome);
            carregarDanificados();
        })
        .catch(() => carregarDanificados());

    filtroForm.addEventListener('submit', function(e) {
        e.preventDefault();
        carregarDanificados();
    });

    [filtroDiInput, filtroDfInput, filtroLojaSelect].forEach(element => {
        element.addEventListener('change', carregarDanificados);
    });

    btnLimpar.addEventListener('click', function() {
        filtroDiInput.value = formatDateForApi(defaultStartDate30());
        filtroDfInput.value = formatDateForApi(defaultEndDate30());
        filtroLojaSelect.value = '';
        carregarDanificados();
    });

    btnAdicionar.addEventListener('click', function() {
        document.location.href = 'new.html';
    });

    btnEditar.addEventListener('click', function() {
        if (!selectedId) return;
        localStorage.setItem('edit_danificado_id', selectedId);
        document.location.href = 'edit.html';
    });

    btnRemover.addEventListener('click', function() {
        if (!selectedId) return;
        if (confirm('Você tem certeza que quer remover o registro?')) {
            removerDanificado(selectedId);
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
        td.colSpan = 2;
        td.className = 'no-data-msg';
        if (isError) td.style.color = '#dc2626';
        td.textContent = texto;
        tr.appendChild(td);
        tbody.appendChild(tr);
    }

    function renderTable(danificados) {
        tbody.textContent = '';
        clearSelection();

        if (!danificados.length) {
            renderMensagem('Nenhum registro encontrado.', false);
            return;
        }

        const fragment = document.createDocumentFragment();
        danificados.forEach(item => {
            const tr = document.createElement('tr');
            tr.dataset.id = item.id;
            tr.className = 'clickable-row';

            const tdData = document.createElement('td');
            tdData.textContent = item.data || '';
            const tdLoja = document.createElement('td');
            tdLoja.textContent = item.loja || '';

            tr.appendChild(tdData);
            tr.appendChild(tdLoja);
            fragment.appendChild(tr);
        });

        tbody.appendChild(fragment);
    }

    function carregarDanificados() {
        if (activeController) activeController.abort();
        activeController = new AbortController();

        clearSelection();
        renderMensagem('Carregando dados...', false);

        const params = new URLSearchParams();
        if (filtroDiInput.value) params.set('DATA_INICIAL', filtroDiInput.value);
        if (filtroDfInput.value) params.set('DATA_FINAL', filtroDfInput.value);
        if (filtroLojaSelect.value) params.set('LOJA', filtroLojaSelect.value);
        params.set('username', username);

        fetch('/api/danificados?' + params.toString(), { signal: activeController.signal })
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

    function removerDanificado(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Removendo...';

        fetch('/api/danificados/deletar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: id })
        })
        .then(res => res.json())
        .then(result => {
            if (result.success) {
                alert('Registro removido com sucesso!');
                carregarDanificados();
            } else {
                const erroMsg = result.errors && result.errors.reason ? result.errors.reason : 'Erro desconhecido';
                alert('Erro ao deletar registro: ' + erroMsg);
                setActionButtons(Boolean(selectedId));
            }
        })
        .catch(err => {
            alert('Erro ao deletar registro: ' + err.message);
            setActionButtons(Boolean(selectedId));
        })
        .finally(() => {
            btnRemover.textContent = 'Remover';
        });
    }
});
