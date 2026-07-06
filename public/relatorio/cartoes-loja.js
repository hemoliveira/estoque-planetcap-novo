(function() {
    let activeReportController = null;

    EstoqueDOM.requireAdminAccess();
    window.addEventListener('estoque:session-ready', EstoqueDOM.requireAdminAccess);

    // Initial setup when DOM is ready
    function init() {
        // Set default dates
        document.getElementById('filtro-di').value = formatDateForApi(defaultStartDateFirstDayOfCurrentMonth());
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
                if (select.options.length > 1) {
                    select.selectedIndex = 1;
                    gerarRelatorio();
                }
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
                return;
            }

            let html = '<table class="modern-table" style="text-align: center;">';
            html += '<tbody>';
            html += '<tr>';
            html += '<th>Data</th>';
            html += '<th>Visa Cred</th>';
            html += '<th>Visa Deb</th>';
            html += '<th>Master Cred</th>';
            html += '<th>Master Deb</th>';
            html += '<th>Amex</th>';
            html += '<th>Hipercard</th>';
            html += '<th>PIX/TED</th>';
            html += '<th>Boleto</th>';
            html += '<th style="font-weight: bold;">Total</th>';
            html += '</tr>';

            let totVC = 0, totVD = 0, totMC = 0, totMD = 0, totAX = 0, totHC = 0, totPixTed = 0, totBoleto = 0, totT = 0;

            data.results.forEach(rec => {
                const formattedDate = EstoqueDOM.formatDateBR(rec.data);
                html += '<tr>';
                html += `<td>${formattedDate}</td>`;
                html += `<td style="text-align: right;">${rec.visaCredito ? formatDecimal(rec.visaCredito) : '-'}</td>`;
                html += `<td style="text-align: right;">${rec.visaDebito ? formatDecimal(rec.visaDebito) : '-'}</td>`;
                html += `<td style="text-align: right;">${rec.masterCredito ? formatDecimal(rec.masterCredito) : '-'}</td>`;
                html += `<td style="text-align: right;">${rec.masterDebito ? formatDecimal(rec.masterDebito) : '-'}</td>`;
                html += `<td style="text-align: right;">${rec.amexCredito ? formatDecimal(rec.amexCredito) : '-'}</td>`;
                html += `<td style="text-align: right;">${rec.hipercardCredito ? formatDecimal(rec.hipercardCredito) : '-'}</td>`;
                html += `<td style="text-align: right;">${rec.pixTed ? formatDecimal(rec.pixTed) : '-'}</td>`;
                html += `<td style="text-align: right;">${rec.boleto ? formatDecimal(rec.boleto) : '-'}</td>`;
                html += `<td style="text-align: right; font-weight: bold;">${formatDecimal(rec.total)}</td>`;
                html += '</tr>';

                totVC += rec.visaCredito || 0;
                totVD += rec.visaDebito || 0;
                totMC += rec.masterCredito || 0;
                totMD += rec.masterDebito || 0;
                totAX += rec.amexCredito || 0;
                totHC += rec.hipercardCredito || 0;
                totPixTed += rec.pixTed || 0;
                totBoleto += rec.boleto || 0;
                totT += rec.total || 0;
            });

            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += '<td>TOTAL</td>';
            html += `<td style="text-align: right;">${formatDecimal(totVC)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totVD)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totMC)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totMD)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totAX)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totHC)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totPixTed)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totBoleto)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totT)}</td>`;
            html += '</tr>';
            html += '</tbody>';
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
