(function() {
    let activeReportController = null;
    // Role verification
    function verificarAcesso() {
        const perfilAtual = getCookie('perfil') || window.perfil;
        if (perfilAtual && perfilAtual !== 'ADMINISTRADOR') {
            window.location.href = '/index.html';
        }
    }

    verificarAcesso();
    window.addEventListener('estoque:session-ready', verificarAcesso);

    // Initial setup when DOM is ready
    function init() {
        // Set default dates
        document.getElementById('filtro-di').value = formatDateForApi(defaultStartDateFirstDayOfPreviousMonth());
        document.getElementById('filtro-df').value = formatDateForApi(defaultEndDateLastDayOfMonth());

        carregarLojas();

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            gerarRelatorio();
        });
    }

    function carregarLojas() {
        const username = getCookie('usuario') || window.usuario;
        if (!username) {
            window.addEventListener('estoque:session-ready', () => carregarLojas(), { once: true });
            return;
        }

        const select = document.getElementById('filtro-loja');
        fetch('/api/usuario/lojas?username=' + encodeURIComponent(username))
            .then(res => res.json())
            .then(data => {
                const lojas = data.results || data;
                EstoqueDOM.setSelectOptions(
                    select,
                    lojas,
                    'Selecione...',
                    loja => loja.id,
                    loja => loja.nome
                );
            })
            .catch(err => {
            if (err.name === 'AbortError') return;
                console.error('Erro ao carregar lojas:', err);
                EstoqueDOM.setSelectOptions(select, [], 'Erro ao carregar lojas', loja => loja.id, loja => loja.nome);
            });
    }

    function gerarRelatorio() {
        const di = document.getElementById('filtro-di').value;
        const df = document.getElementById('filtro-df').value;
        const lj = document.getElementById('filtro-loja').value;
        const username = getCookie('usuario') || window.usuario;

        if (!di || !df || !lj) {
            alert('Preencha todos os filtros.');
            return;
        }

        const payload = {
            username: username,
            dataInicial: di,
            dataFinal: df,
            loja: lj
        };

        const containerResultados = document.getElementById('container-resultados');
        const tabelaResultados = document.getElementById('tabela-resultados');
        const tituloResultados = document.getElementById('titulo-resultados');
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
        EstoqueDOM.renderStatusMessage(tabelaResultados, 'Carregando relatório...');

        fetch('/api/relatorios/cartoes-loja', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: activeReportController.signal
        })
        .then(res => res.json())
        .then(data => {
            if (!data.results || data.results.length === 0) {
                EstoqueDOM.renderStatusMessage(tabelaResultados, 'Nenhum resultado encontrado.');
                tituloResultados.textContent = 'Resultados';
                return;
            }

            tituloResultados.textContent = 'Relatório de Cartões - ' + (data.lojaNome || '');

            let html = '<table class="modern-table">';
            html += '<thead>';
            html += '<tr>';
            html += '<th>Data</th>';
            html += '<th style="text-align: right;">Visa Cred</th>';
            html += '<th style="text-align: right;">Visa Deb</th>';
            html += '<th style="text-align: right;">Master Cred</th>';
            html += '<th style="text-align: right;">Master Deb</th>';
            html += '<th style="text-align: right;">Amex</th>';
            html += '<th style="text-align: right;">Hipercard</th>';
            html += '<th style="text-align: right; font-weight: bold;">Total</th>';
            html += '</tr>';
            html += '</thead>';
            html += '<tbody>';

            let totVC = 0, totVD = 0, totMC = 0, totMD = 0, totAX = 0, totHC = 0, totT = 0;

            data.results.forEach(rec => {
                const formattedDate = rec.data ? rec.data.split('-').reverse().join('/') : '';
                html += '<tr>';
                html += `<td>${formattedDate}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.visaCredito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.visaDebito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.masterCredito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.masterDebito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.amexCredito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.hipercardCredito)}</td>`;
                html += `<td style="text-align: right; font-weight: bold;">${formatDecimal(rec.total)}</td>`;
                html += '</tr>';

                totVC += rec.visaCredito || 0;
                totVD += rec.visaDebito || 0;
                totMC += rec.masterCredito || 0;
                totMD += rec.masterDebito || 0;
                totAX += rec.amexCredito || 0;
                totHC += rec.hipercardCredito || 0;
                totT += rec.total || 0;
            });

            html += '</tbody>';
            html += '<tfoot>';
            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += '<td>TOTAL</td>';
            html += `<td style="text-align: right;">${formatDecimal(totVC)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totVD)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totMC)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totMD)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totAX)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totHC)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totT)}</td>`;
            html += '</tr>';
            html += '</tfoot>';
            html += '</table>';

            EstoqueDOM.renderHtml(tabelaResultados, html);
        })
        .catch(err => {
            if (err.name === 'AbortError') return;
            console.error('Erro ao gerar relatório:', err);
            EstoqueDOM.renderStatusMessage(tabelaResultados, 'Erro ao carregar relatório: ' + err.message, 'error-message');
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
