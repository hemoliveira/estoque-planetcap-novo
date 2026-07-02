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

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            gerarRelatorio();
        });
    }

    function gerarRelatorio() {
        const di = document.getElementById('filtro-di').value;
        const df = document.getElementById('filtro-df').value;
        const username = getCookie('usuario') || window.usuario;

        if (!di || !df) {
            alert('Preencha todos os filtros.');
            return;
        }

        const payload = {
            username: username,
            dataInicial: di,
            dataFinal: df
        };

        const containerResultados = document.getElementById('container-resultados');
        const tabelaResultados = document.getElementById('tabela-resultados');
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
        EstoqueDOM.renderStatusMessage(tabelaResultados, 'Carregando relatório...');

        fetch('/api/relatorios/cartoes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: activeReportController.signal
        })
        .then(res => res.json())
        .then(data => {
            if (!data.results || data.results.length === 0 || !data.lojas || data.lojas.length === 0) {
                EstoqueDOM.renderStatusMessage(tabelaResultados, 'Nenhum resultado encontrado.');
                return;
            }

            let html = '<table class="modern-table">';
            html += '<thead>';

            // Top header row
            html += '<tr>';
            html += '<th rowspan="2" style="vertical-align: middle; border-bottom: 2px solid rgba(37, 99, 235, 0.08);">Data</th>';
            data.lojas.forEach(l => {
                html += `<th colspan="6" style="text-align: center; border-bottom: 1px solid rgba(37, 99, 235, 0.08);">${l.nome}</th>`;
            });
            html += '</tr>';

            // Sub header row
            html += '<tr>';
            data.lojas.forEach(() => {
                html += '<th style="text-align: right; font-size: 11px;">Visa Cr</th>';
                html += '<th style="text-align: right; font-size: 11px;">Visa Db</th>';
                html += '<th style="text-align: right; font-size: 11px;">Mast Cr</th>';
                html += '<th style="text-align: right; font-size: 11px;">Mast Db</th>';
                html += '<th style="text-align: right; font-size: 11px;">Amex</th>';
                html += '<th style="text-align: right; font-size: 11px;">Hiper</th>';
            });
            html += '</tr>';
            html += '</thead>';
            html += '<tbody>';

            const totaisLojas = {};
            data.lojas.forEach(l => {
                totaisLojas[l.nome] = {
                    visaCredito: 0, visaDebito: 0, masterCredito: 0, masterDebito: 0, amexCredito: 0, hipercardCredito: 0
                };
            });

            data.results.forEach(rec => {
                const formattedDate = rec.data ? rec.data.split('-').reverse().join('/') : '';
                html += '<tr>';
                html += `<td>${formattedDate}</td>`;

                data.lojas.forEach(l => {
                    const ljInfo = rec.lojas[l.nome] || {};
                    html += `<td style="text-align: right;">${ljInfo.visaCredito ? formatDecimal(ljInfo.visaCredito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.visaDebito ? formatDecimal(ljInfo.visaDebito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.masterCredito ? formatDecimal(ljInfo.masterCredito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.masterDebito ? formatDecimal(ljInfo.masterDebito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.amexCredito ? formatDecimal(ljInfo.amexCredito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.hipercardCredito ? formatDecimal(ljInfo.hipercardCredito) : '-'}</td>`;

                    totaisLojas[l.nome].visaCredito += (ljInfo.visaCredito || 0);
                    totaisLojas[l.nome].visaDebito += (ljInfo.visaDebito || 0);
                    totaisLojas[l.nome].masterCredito += (ljInfo.masterCredito || 0);
                    totaisLojas[l.nome].masterDebito += (ljInfo.masterDebito || 0);
                    totaisLojas[l.nome].amexCredito += (ljInfo.amexCredito || 0);
                    totaisLojas[l.nome].hipercardCredito += (ljInfo.hipercardCredito || 0);
                });
                html += '</tr>';
            });

            html += '</tbody>';
            html += '<tfoot>';
            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += '<td>TOTAL</td>';
            data.lojas.forEach(l => {
                const tot = totaisLojas[l.nome];
                html += `<td style="text-align: right;">${formatDecimal(tot.visaCredito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(tot.visaDebito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(tot.masterCredito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(tot.masterDebito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(tot.amexCredito)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(tot.hipercardCredito)}</td>`;
            });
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
