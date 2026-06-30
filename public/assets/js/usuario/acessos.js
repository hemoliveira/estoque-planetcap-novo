document.addEventListener('DOMContentLoaded', function () {
    function formatarData(dataStr) {
        if (!dataStr) return "";
        const tIdx = dataStr.indexOf("T");
        const parts = dataStr.split(" ");
        const datePart = tIdx !== -1 ? dataStr.substring(0, tIdx) : parts[0];
        const timePart = tIdx !== -1 ? dataStr.substring(tIdx + 1, tIdx + 9) : (parts[1] || "00:00:00");
        const dateParts = datePart.split("-");

        if (dateParts.length === 3) {
            return `${dateParts[2]}/${dateParts[1]}/${dateParts[0]} às ${timePart}`;
        }
        return dataStr;
    }

    const filtroForm = document.getElementById('filtro-form');
    const dataInicialInput = document.getElementById('filtro-data-inicial');
    const dataFinalInput = document.getElementById('filtro-data-final');
    const tbody = document.getElementById('acessos-tbody');
    const btnCancelar = document.getElementById('btn-cancelar');
    const submitButton = filtroForm.querySelector('button[type="submit"]');
    let activeController = null;
    let requestId = 0;

    const range = defaultDateRange30();
    dataInicialInput.value = formatDateForApi(range.dataInicial);
    dataFinalInput.value = formatDateForApi(range.dataFinal);

    btnCancelar.addEventListener('click', function () {
        document.location.href = '../index.html';
    });

    filtroForm.addEventListener('submit', function (e) {
        e.preventDefault();
        carregarAcessos(dataInicialInput.value, dataFinalInput.value);
    });

    function setLoading(isLoading) {
        submitButton.disabled = isLoading;
        submitButton.textContent = isLoading ? 'Buscando...' : 'Buscar';
    }

    function renderMensagem(texto, isError) {
        tbody.textContent = '';

        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 4;
        td.className = 'no-data-msg';
        if (isError) td.style.color = '#b91c1c';
        td.textContent = texto;
        tr.appendChild(td);
        tbody.appendChild(tr);
    }

    function criarLinha(item) {
        const tr = document.createElement('tr');
        const tdUsuario = document.createElement('td');
        const tdData = document.createElement('td');
        const tdSistema = document.createElement('td');
        const tdIp = document.createElement('td');

        tdUsuario.style.fontWeight = '600';
        tdUsuario.textContent = item.username || '';
        tdData.textContent = formatarData(item.data);
        tdSistema.textContent = item.sistema || '';
        tdIp.style.fontFamily = 'monospace';
        tdIp.textContent = item.ip || '';

        tr.appendChild(tdUsuario);
        tr.appendChild(tdData);
        tr.appendChild(tdSistema);
        tr.appendChild(tdIp);
        return tr;
    }

    function montarUrl(dataInicial, dataFinal) {
        const params = new URLSearchParams();
        if (dataInicial) params.set('dataInicial', dataInicial);
        if (dataFinal) params.set('dataFinal', dataFinal);
        const query = params.toString();
        return query ? `/api/usuarios/acessos?${query}` : '/api/usuarios/acessos';
    }

    function carregarAcessos(dataInicial, dataFinal) {
        if (activeController) activeController.abort();

        activeController = new AbortController();
        const currentRequestId = ++requestId;
        const url = montarUrl(dataInicial, dataFinal);

        setLoading(true);
        renderMensagem('Carregando histórico...', false);

        fetch(url, { signal: activeController.signal })
            .then(res => {
                if (!res.ok) throw new Error('Erro na requisição do servidor.');
                return res.json();
            })
            .then(data => {
                if (currentRequestId !== requestId) return;

                const results = Array.isArray(data.results) ? data.results : [];
                if (results.length === 0) {
                    renderMensagem('Nenhum registro de acesso encontrado no período.', false);
                    return;
                }

                const fragment = document.createDocumentFragment();
                results.forEach(item => fragment.appendChild(criarLinha(item)));
                tbody.textContent = '';
                tbody.appendChild(fragment);
            })
            .catch(err => {
                if (err.name === 'AbortError' || currentRequestId !== requestId) return;
                renderMensagem(`Falha ao carregar acessos: ${err.message}`, true);
            })
            .finally(() => {
                if (currentRequestId === requestId) setLoading(false);
            });
    }

    carregarAcessos(dataInicialInput.value, dataFinalInput.value);
});
