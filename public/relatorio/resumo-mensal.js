(function () {
    let activeReportController = null;

    EstoqueDOM.requireAdminAccess();
    window.addEventListener('estoque:session-ready', EstoqueDOM.requireAdminAccess);

    // Initial setup when DOM is ready
    function init() {
        // Set default dates
        document.getElementById('filtro-di').value = formatDateForApi(defaultStartDateFirstDayOfCurrentMonth());
        document.getElementById('filtro-df').value = formatDateForApi(defaultEndDateLastDayOfMonth());

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            gerarRelatorio();
        });

        gerarRelatorio();
    }

    function gerarRelatorio() {
        const di = document.getElementById('filtro-di').value;
        const df = document.getElementById('filtro-df').value;
        const username = getCookie('usuario') || window.usuario;

        const payload = {
            username: username,
            dataInicial: di,
            dataFinal: df
        };

        const containerResultados = document.getElementById('container-resultados');
        const tabelaResultados = document.getElementById('tabela-resultados');
        const totaisGeraisEl = document.getElementById('totais-gerais');
        const periodoTituloEl = document.getElementById('periodo-titulo');
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
        periodoTituloEl.textContent = `Resumo Mensal de ${EstoqueDOM.formatDateBR(di)} até ${EstoqueDOM.formatDateBR(df)}`;
        EstoqueDOM.renderHtml(totaisGeraisEl, '');
        EstoqueDOM.renderStatusMessage(tabelaResultados, 'Carregando relatório...');

        fetch('/api/relatorios/resumo-mensal', {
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
                html += '<th rowspan="2" style="vertical-align: middle; border-bottom: 2px solid rgba(37, 99, 235, 0.08); text-align: center;">Data</th>';
                data.lojas.forEach(l => {
                    html += `<th colspan="10" style="text-align: center; border-bottom: 1px solid rgba(37, 99, 235, 0.08);">${l.nome}</th>`;
                });
                html += '</tr>';

                // Sub header row
                html += '<tr>';
                data.lojas.forEach(() => {
                    html += '<th style="font-size: 11px;">Mov. Total</th>';
                    html += '<th style="font-size: 11px;">BB</th>';
                    html += '<th style="font-size: 11px;">BL</th>';
                    html += '<th style="font-size: 11px;">PL</th>';
                    html += '<th style="font-size: 11px;">CRIA</th>';
                    html += '<th style="font-size: 11px;">ACESS</th>';
                    html += '<th style="font-size: 11px;">COSTU</th>';
                    html += '<th style="font-size: 11px;">MODA PRAIA</th>';
                    html += '<th style="font-size: 11px;">PIX/TED</th>';
                    html += '<th style="font-size: 11px;">BOLETO</th>';
                });
                html += '</tr>';

                const totaisLojas = {};
                data.lojas.forEach(l => {
                    totaisLojas[l.nome] = {
                        movimentoTotal: 0, bb: 0, bl: 0, plans: 0, criacoes: 0, acessorios: 0, costuras: 0, modaPraia: 0, pixTed: 0, boleto: 0
                    };
                });

                data.results.forEach(rec => {
                    const formattedDate = EstoqueDOM.formatDateBR(rec.data);
                    html += '<tr>';
                    html += `<td>${formattedDate}</td>`;

                    data.lojas.forEach(l => {
                        const ljInfo = rec.lojas[l.nome] || {};
                        html += `<td style="text-align: right;">${ljInfo.movimentoTotal ? formatDecimal(ljInfo.movimentoTotal) : '-'}</td>`;
                        html += `<td>${ljInfo.qtdeBonesBordados ? formatInt(ljInfo.qtdeBonesBordados) : '-'}</td>`;
                        html += `<td>${ljInfo.qtdeBonesLisos ? formatInt(ljInfo.qtdeBonesLisos) : '-'}</td>`;
                        html += `<td style="text-align: right;">${ljInfo.planos ? formatDecimal(ljInfo.planos) : '-'}</td>`;
                        html += `<td style="text-align: right;">${ljInfo.criacoes ? formatDecimal(ljInfo.criacoes) : '-'}</td>`;
                        html += `<td style="text-align: right;">${ljInfo.acessorios ? formatDecimal(ljInfo.acessorios) : '-'}</td>`;
                        html += `<td style="text-align: right;">${ljInfo.costuras ? formatDecimal(ljInfo.costuras) : '-'}</td>`;
                        html += `<td style="text-align: right;">${ljInfo.modaPraia ? formatDecimal(ljInfo.modaPraia) : '-'}</td>`;
                        html += `<td style="text-align: right;">${ljInfo.pixTed ? formatDecimal(ljInfo.pixTed) : '-'}</td>`;
                        html += `<td style="text-align: right;">${ljInfo.boleto ? formatDecimal(ljInfo.boleto) : '-'}</td>`;

                        totaisLojas[l.nome].movimentoTotal += (ljInfo.movimentoTotal || 0);
                        totaisLojas[l.nome].bb += (ljInfo.qtdeBonesBordados || 0);
                        totaisLojas[l.nome].bl += (ljInfo.qtdeBonesLisos || 0);
                        totaisLojas[l.nome].plans += (ljInfo.planos || 0);
                        totaisLojas[l.nome].criacoes += (ljInfo.criacoes || 0);
                        totaisLojas[l.nome].acessorios += (ljInfo.acessorios || 0);
                        totaisLojas[l.nome].costuras += (ljInfo.costuras || 0);
                        totaisLojas[l.nome].modaPraia += (ljInfo.modaPraia || 0);
                        totaisLojas[l.nome].pixTed += (ljInfo.pixTed || 0);
                        totaisLojas[l.nome].boleto += (ljInfo.boleto || 0);
                    });
                    html += '</tr>';
                });

                const totaisGerais = {
                    movimentoTotal: 0, bb: 0, bl: 0, plans: 0, criacoes: 0, acessorios: 0, costuras: 0, modaPraia: 0, pixTed: 0, boleto: 0
                };

                html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
                html += '<td>TOTAL</td>';
                data.lojas.forEach(l => {
                    const tot = totaisLojas[l.nome];
                    html += `<td style="text-align: right;">${formatDecimal(tot.movimentoTotal)}</td>`;
                    html += `<td style="text-align: right;">${formatInt(tot.bb)}</td>`;
                    html += `<td style="text-align: right;">${formatInt(tot.bl)}</td>`;
                    html += `<td style="text-align: right;">${formatDecimal(tot.plans)}</td>`;
                    html += `<td style="text-align: right;">${formatDecimal(tot.criacoes)}</td>`;
                    html += `<td style="text-align: right;">${formatDecimal(tot.acessorios)}</td>`;
                    html += `<td style="text-align: right;">${formatDecimal(tot.costuras)}</td>`;
                    html += `<td style="text-align: right;">${formatDecimal(tot.modaPraia)}</td>`;
                    html += `<td style="text-align: right;">${formatDecimal(tot.pixTed)}</td>`;
                    html += `<td style="text-align: right;">${formatDecimal(tot.boleto)}</td>`;

                    totaisGerais.movimentoTotal += tot.movimentoTotal;
                    totaisGerais.bb += tot.bb;
                    totaisGerais.bl += tot.bl;
                    totaisGerais.plans += tot.plans;
                    totaisGerais.criacoes += tot.criacoes;
                    totaisGerais.acessorios += tot.acessorios;
                    totaisGerais.costuras += tot.costuras;
                    totaisGerais.modaPraia += tot.modaPraia;
                    totaisGerais.pixTed += tot.pixTed;
                    totaisGerais.boleto += tot.boleto;
                });
                html += '</tr>';
                html += '</tbody>';
                html += '</table>';

                EstoqueDOM.renderHtml(tabelaResultados, html);

                const totaisItens = [
                    ['TOTAL MOVIMENTO', formatDecimal(totaisGerais.movimentoTotal)],
                    ['TOTAL BB', formatInt(totaisGerais.bb)],
                    ['TOTAL BL', formatInt(totaisGerais.bl)],
                    ['TOTAL PLANOS', formatDecimal(totaisGerais.plans)],
                    ['TOTAL CRIACOES', formatDecimal(totaisGerais.criacoes)],
                    ['TOTAL ACESSORIOS', formatDecimal(totaisGerais.acessorios)],
                    ['TOTAL COSTURAS', formatDecimal(totaisGerais.costuras)],
                    ['TOTAL MODA PRAIA', formatDecimal(totaisGerais.modaPraia)],
                    ['TOTAL PIX/TED', formatDecimal(totaisGerais.pixTed)],
                    ['TOTAL BOLETO', formatDecimal(totaisGerais.boleto)]
                ];
                let totaisHtml = '';
                totaisItens.forEach(([label, valor]) => {
                    totaisHtml += '<div class="totais-gerais-item">';
                    totaisHtml += `<span class="totais-gerais-label">${label}</span>`;
                    totaisHtml += `<span class="totais-gerais-value">${valor}</span>`;
                    totaisHtml += '</div>';
                });
                EstoqueDOM.renderHtml(totaisGeraisEl, totaisHtml);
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
