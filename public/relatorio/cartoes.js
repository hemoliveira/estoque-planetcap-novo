(function() {
    let activeReportController = null;

    EstoqueDOM.requireAdminAccess();
    window.addEventListener('estoque:session-ready', EstoqueDOM.requireAdminAccess);

    // Initial setup when DOM is ready
    function init() {
        // Set default dates
        document.getElementById('filtro-di').value = formatDateForApi(defaultStartDateFirstDayOfCurrentMonth());
        document.getElementById('filtro-df').value = formatDateForApi(defaultEndDateLastDayOfMonth());

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            gerarRelatorio();
        });

        gerarRelatorio();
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

            let html = '<table class="modern-table" style="text-align: center;">';
            html += '<tbody>';

            // Top header row
            html += '<tr>';
            html += '<th rowspan="2" style="vertical-align: middle;">Data</th>';
            data.lojas.forEach(l => {
                html += `<th colspan="8" style="text-align: center;">${l.nome}</th>`;
            });
            html += '<th rowspan="2" style="vertical-align: middle;" nowrap>Total</th>';
            html += '</tr>';

            // Sub header row
            html += '<tr>';
            data.lojas.forEach((l, idx) => {
                const isLast = idx === data.lojas.length - 1;
                html += '<th style="text-align: right; font-size: 11px;" nowrap>Visa Cred</th>';
                html += '<th style="text-align: right; font-size: 11px;" nowrap>Visa Deb</th>';
                html += '<th style="text-align: right; font-size: 11px;" nowrap>Master Cred</th>';
                html += '<th style="text-align: right; font-size: 11px;" nowrap>Master Deb</th>';
                html += '<th style="text-align: right; font-size: 11px;" nowrap>Amex</th>';
                html += '<th style="text-align: right; font-size: 11px;" nowrap>Hiper</th>';
                html += '<th style="text-align: right; font-size: 11px;" nowrap>PIX/TED</th>';
                html += `<th style="text-align: right; font-size: 11px;${isLast ? ' border-right: 1px solid var(--card-border);' : ''}" nowrap>Boleto</th>`;
            });
            html += '</tr>';

            const totaisLojas = {};
            data.lojas.forEach(l => {
                totaisLojas[l.nome] = {
                    visaCredito: 0, visaDebito: 0, masterCredito: 0, masterDebito: 0, amexCredito: 0, hipercardCredito: 0, pixTed: 0, boleto: 0
                };
            });

            let totalGeral = 0;

            data.results.forEach(rec => {
                const formattedDate = EstoqueDOM.formatDateBR(rec.data);
                html += '<tr>';
                html += `<td>${formattedDate}</td>`;

                let totalLinha = 0;

                data.lojas.forEach(l => {
                    const ljInfo = rec.lojas[l.nome] || {};
                    html += `<td style="text-align: right;">${ljInfo.visaCredito ? formatDecimal(ljInfo.visaCredito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.visaDebito ? formatDecimal(ljInfo.visaDebito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.masterCredito ? formatDecimal(ljInfo.masterCredito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.masterDebito ? formatDecimal(ljInfo.masterDebito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.amexCredito ? formatDecimal(ljInfo.amexCredito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.hipercardCredito ? formatDecimal(ljInfo.hipercardCredito) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.pixTed ? formatDecimal(ljInfo.pixTed) : '-'}</td>`;
                    html += `<td style="text-align: right;">${ljInfo.boleto ? formatDecimal(ljInfo.boleto) : '-'}</td>`;

                    totaisLojas[l.nome].visaCredito += (ljInfo.visaCredito || 0);
                    totaisLojas[l.nome].visaDebito += (ljInfo.visaDebito || 0);
                    totaisLojas[l.nome].masterCredito += (ljInfo.masterCredito || 0);
                    totaisLojas[l.nome].masterDebito += (ljInfo.masterDebito || 0);
                    totaisLojas[l.nome].amexCredito += (ljInfo.amexCredito || 0);
                    totaisLojas[l.nome].hipercardCredito += (ljInfo.hipercardCredito || 0);
                    totaisLojas[l.nome].pixTed += (ljInfo.pixTed || 0);
                    totaisLojas[l.nome].boleto += (ljInfo.boleto || 0);

                    totalLinha += (ljInfo.visaCredito || 0) + (ljInfo.visaDebito || 0)
                        + (ljInfo.masterCredito || 0) + (ljInfo.masterDebito || 0)
                        + (ljInfo.amexCredito || 0) + (ljInfo.hipercardCredito || 0)
                        + (ljInfo.pixTed || 0) + (ljInfo.boleto || 0);
                });

                html += `<td style="text-align: right; font-weight: bold;">${formatDecimal(totalLinha)}</td>`;
                totalGeral += totalLinha;
                html += '</tr>';
            });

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
                html += `<td style="text-align: right;">${formatDecimal(tot.pixTed)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(tot.boleto)}</td>`;
            });
            html += `<td style="text-align: right;">${formatDecimal(totalGeral)}</td>`;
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
