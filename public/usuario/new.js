document.addEventListener('DOMContentLoaded', function() {
    const form = document.getElementById('usuario-form');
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

    // Carrega lojas disponíveis
    fetch('/api/lojas')
        .then(res => {
            if (!res.ok) throw new Error('Erro ao carregar lojas do servidor.');
            return res.json();
        })
        .then(data => {
            const results = Array.isArray(data.results) ? data.results : [];
            results.forEach(loja => {
                const opt = document.createElement('option');
                opt.value = loja.id;
                opt.textContent = loja.nome;
                disponiveisSelect.appendChild(opt);
            });
            ordenarSelect(disponiveisSelect);
        })
        .catch(err => {
            showError('Erro ao obter lojas: ' + err.message);
        });

    form.addEventListener('submit', function(e) {
        e.preventDefault();

        const username = document.getElementById('usuario-username').value.trim();
        const password = document.getElementById('usuario-password').value;
        const perfil = document.getElementById('usuario-perfil').value;
        const lojas = Array.from(selecionadasSelect.options).map(opt => opt.value);

        if (!username || !password) {
            showError('Usuário e Senha são obrigatórios.');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        hideError();
        hideSuccess();

        fetch('/api/usuarios/novo', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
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
                showSuccess('Usuário cadastrado com sucesso! Redirecionando...');
                alert('Usuário salvo com sucesso!');
                document.location.href = 'list.html';
            } else {
                const reason = data.errors ? data.errors.reason : 'Erro desconhecido';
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
