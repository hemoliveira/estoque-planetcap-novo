document.addEventListener('DOMContentLoaded', function() {
    const editId = localStorage.getItem('edit_usuario_id');
    if (!editId) {
        document.location.href = 'list.html';
        return;
    }

    const form = document.getElementById('usuario-form');
    const usernameInput = document.getElementById('usuario-username');
    const passwordInput = document.getElementById('usuario-password');
    const perfilSelect = document.getElementById('usuario-perfil');
    const submitBtn = document.getElementById('submit-btn');
    const btnCancelar = document.getElementById('btn-cancelar');
    const errorMsg = document.getElementById('error-message');
    const successMsg = document.getElementById('success-message');

    const btnAdd = document.getElementById('btn-add-loja');
    const btnRemove = document.getElementById('btn-remove-loja');
    const disponiveisSelect = document.getElementById('lojas-disponiveis');
    const selecionadasSelect = document.getElementById('lojas-selecionadas');

    btnCancelar.addEventListener('click', function() {
        document.location.href = 'list.html';
    });

    function moverOpcoes(origem, destino) {
        const selecionadas = Array.from(origem.selectedOptions);
        selecionadas.forEach(opcao => {
            opcao.selected = false;
            destino.appendChild(opcao);
        });
        ordenarSelect(destino);
    }

    function ordenarSelect(select) {
        const opcoes = Array.from(select.options);
        opcoes.sort((a, b) => a.text.localeCompare(b.text));
        select.textContent = '';
        opcoes.forEach(opcao => select.appendChild(opcao));
    }

    btnAdd.addEventListener('click', () => moverOpcoes(disponiveisSelect, selecionadasSelect));
    btnRemove.addEventListener('click', () => moverOpcoes(selecionadasSelect, disponiveisSelect));

    disponiveisSelect.addEventListener('dblclick', () => moverOpcoes(disponiveisSelect, selecionadasSelect));
    selecionadasSelect.addEventListener('dblclick', () => moverOpcoes(selecionadasSelect, disponiveisSelect));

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

    function showLoadingState() {
        submitBtn.disabled = true;
        usernameInput.disabled = true;
        passwordInput.disabled = true;
        perfilSelect.disabled = true;
        disponiveisSelect.disabled = true;
        selecionadasSelect.disabled = true;
        usernameInput.placeholder = 'Carregando dados...';
    }

    function hideLoadingState() {
        submitBtn.disabled = false;
        usernameInput.disabled = false;
        passwordInput.disabled = false;
        perfilSelect.disabled = false;
        disponiveisSelect.disabled = false;
        selecionadasSelect.disabled = false;
        usernameInput.placeholder = 'Nome de usuário';
    }

    showLoadingState();

    // Carrega lojas e dados do usuário
    Promise.all([
        fetch('/api/lojas').then(res => {
            if (!res.ok) throw new Error('Erro ao obter lojas.');
            return res.json();
        }),
        fetch('/api/usuarios').then(res => {
            if (!res.ok) throw new Error('Erro ao obter usuários.');
            return res.json();
        })
    ]).then(([lojasData, usuariosData]) => {
        const lojasList = Array.isArray(lojasData.results) ? lojasData.results : [];
        const usuariosList = Array.isArray(usuariosData.results) ? usuariosData.results : [];

        const record = usuariosList.find(item => String(item.id) === String(editId));

        if (record) {
            usernameInput.value = record.username || '';
            perfilSelect.value = record.perfil || 'LOJA';

            const idsSelecionados = (record.lojas || []).map(String);
            lojasList.forEach(loja => {
                const opt = document.createElement('option');
                opt.value = loja.id;
                opt.textContent = loja.nome;
                if (idsSelecionados.includes(String(loja.id))) {
                    selecionadasSelect.appendChild(opt);
                } else {
                    disponiveisSelect.appendChild(opt);
                }
            });

            ordenarSelect(disponiveisSelect);
            ordenarSelect(selecionadasSelect);
            hideLoadingState();
        } else {
            showError('Usuário não encontrado!');
            alert('Erro: Usuário não encontrado!');
            setTimeout(() => {
                document.location.href = 'list.html';
            }, 1500);
        }
    }).catch(err => {
        showError('Erro ao obter dados: ' + err.message);
        alert('Erro ao obter dados: ' + err.message);
        setTimeout(() => {
            document.location.href = 'list.html';
        }, 1500);
    });

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const username = usernameInput.value.trim();
        const password = passwordInput.value;
        const perfil = perfilSelect.value;
        const lojas = Array.from(selecionadasSelect.options).map(opt => opt.value);

        if (!username) {
            showError('Usuário é obrigatório.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        fetch('/api/usuarios/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                id: editId,
                username: username,
                password: password,
                perfil: perfil,
                lojas: lojas
            })
        })
        .then(res => {
            if (!res.ok) throw new Error('Servidor inacessível.');
            return res.json();
        })
        .then(data => {
            if (data.success) {
                showSuccess('Usuário atualizado com sucesso! Redirecionando...');
                alert('Usuário atualizado com sucesso!');
                document.location.href = 'list.html';
            } else {
                const reason = EstoqueDOM.getErrorReason(data, 'Erro desconhecido');
                showError(reason);
                alert('Erro: ' + reason);
                submitBtn.disabled = false;
                submitBtn.textContent = 'Salvar';
            }
        })
        .catch(err => {
            showError('Servidor inacessível: ' + err.message);
            alert('Erro: Servidor inacessível: ' + err.message);
            submitBtn.disabled = false;
            submitBtn.textContent = 'Salvar';
        });
    });
});
