document.addEventListener('DOMContentLoaded', function() {
    const tbody = document.getElementById('usuarios-tbody');
    const filtroForm = document.getElementById('filtro-form');
    const filtroNomeInput = document.getElementById('filtro-nome');
    const btnLimpar = document.getElementById('btn-limpar');
    const btnAdicionar = document.getElementById('btn-adicionar');
    const btnEditar = document.getElementById('btn-editar');
    const btnRemover = document.getElementById('btn-remover');

    let selectedUsuarioId = null;
    let selectedRow = null;
    let activeController = null;
    let filterTimer = null;

    filtroForm.addEventListener('submit', function(e) {
        e.preventDefault();
        carregarUsuarios();
    });

    filtroNomeInput.addEventListener('input', function() {
        clearTimeout(filterTimer);
        filterTimer = setTimeout(carregarUsuarios, 180);
    });

    btnLimpar.addEventListener('click', function() {
        filtroNomeInput.value = '';
        carregarUsuarios();
    });

    btnAdicionar.addEventListener('click', function() {
        document.location.href = 'new.html';
    });

    btnEditar.addEventListener('click', function() {
        if (!selectedUsuarioId) return;
        localStorage.setItem('edit_usuario_id', selectedUsuarioId);
        document.location.href = 'edit.html';
    });

    btnRemover.addEventListener('click', function() {
        if (!selectedUsuarioId) return;
        if (confirm('Você tem certeza que quer remover o registro?')) {
            removerUsuario(selectedUsuarioId);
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
        selectedUsuarioId = null;
        selectedRow = null;
        setActionButtons(false);
    }

    function selectRow(id, row) {
        if (selectedUsuarioId === id) {
            clearSelection();
            return;
        }

        if (selectedRow) selectedRow.classList.remove('selected-row');
        selectedUsuarioId = id;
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

    function renderTable(usuarios) {
        tbody.textContent = '';
        clearSelection();

        if (!usuarios.length) {
            renderMensagem('Nenhum usuário encontrado.', false);
            return;
        }

        const fragment = document.createDocumentFragment();
        usuarios.forEach(usuario => {
            const tr = document.createElement('tr');
            const tdNome = document.createElement('td');
            const tdPerfil = document.createElement('td');

            tr.dataset.id = usuario.id;
            tr.className = 'clickable-row';

            tdNome.textContent = usuario.username || '';
            tdPerfil.textContent = usuario.perfil || '';

            tr.appendChild(tdNome);
            tr.appendChild(tdPerfil);
            fragment.appendChild(tr);
        });

        tbody.appendChild(fragment);
    }

    function carregarUsuarios() {
        if (activeController) activeController.abort();
        activeController = new AbortController();

        clearSelection();
        renderMensagem('Carregando usuários...', false);

        const filtro = filtroNomeInput.value.trim();

        fetch('/api/usuarios', { signal: activeController.signal })
            .then(res => {
                if (!res.ok) throw new Error('Erro ao obter dados do servidor.');
                return res.json();
            })
            .then(data => {
                let results = Array.isArray(data.results) ? data.results : [];
                if (filtro) {
                    results = results.filter(item =>
                        item.username && item.username.toLowerCase().includes(filtro.toLowerCase())
                    );
                }
                renderTable(results);
            })
            .catch(err => {
                if (err.name === 'AbortError') return;
                renderMensagem('Erro: ' + err.message, true);
            });
    }

    function removerUsuario(id) {
        btnRemover.disabled = true;
        btnRemover.textContent = 'Removendo...';

        fetch('/api/usuarios/deletar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: id })
        })
        .then(res => res.json())
        .then(result => {
            if (result.success) {
                alert('Usuário removido com sucesso!');
                carregarUsuarios();
            } else {
                const erroMsg = result.errors && result.errors.reason ? result.errors.reason : 'Erro desconhecido';
                alert('Erro ao deletar usuário: ' + erroMsg);
                setActionButtons(Boolean(selectedUsuarioId));
            }
        })
        .catch(err => {
            alert('Erro ao deletar usuário: ' + err.message);
            setActionButtons(Boolean(selectedUsuarioId));
        })
        .finally(() => {
            btnRemover.textContent = 'Remover';
        });
    }

    carregarUsuarios();
});
