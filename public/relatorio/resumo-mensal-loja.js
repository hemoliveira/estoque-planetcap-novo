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
        const loja = document.getElementById('filtro-loja').value;
        const username = getCookie('usuario') || window.usuario;

        if (!di || !df || !loja) {
            alert('Preencha todos os filtros.');
            return;
        }

        const payload = {
            username: username,
            dataInicial: di,
            dataFinal: df,
            loja: loja
        };

        const containerResultados = document.getElementById('container-resultados');
        const tabelaResultados = document.getElementById('tabela-resultados');
        const tituloResultados = document.getElementById('titulo-resultados');
        const totaisGeraisEl = document.getElementById('totais-gerais');
        const periodoTituloEl = document.getElementById('periodo-titulo');
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
        periodoTituloEl.textContent = `Resumo Mensal de ${EstoqueDOM.formatDateBR(di)} até ${EstoqueDOM.formatDateBR(df)}`;
        EstoqueDOM.renderHtml(totaisGeraisEl, '');
        EstoqueDOM.renderStatusMessage(tabelaResultados, 'Carregando relatório...');

        fetch('/api/relatorios/resumo-mensal-loja', {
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

            periodoTituloEl.textContent = `Resumo Mensal de ${EstoqueDOM.formatDateBR(di)} até ${EstoqueDOM.formatDateBR(df)} - ${data.lojaNome || ''}`;

            let html = '<table class="modern-table" style="text-align: center;">';
            html += '<tbody>';
            html += '<tr>';
            html += '<th style="text-align: center;">Data</th>';
            html += '<th style="text-align: center;">Mov. Total</th>';
            html += '<th style="text-align: center;">B.Bordado</th>';
            html += '<th style="text-align: center;">B.Liso</th>';
            html += '<th style="text-align: center;">Planos</th>';
            html += '<th style="text-align: center;">Criações</th>';
            html += '<th style="text-align: center;">Acessórios</th>';
            html += '<th style="text-align: center;">Costuras</th>';
            html += '<th style="text-align: center;">Moda Praia</th>';
            html += '<th style="text-align: center;">PIX/TED</th>';
            html += '<th style="text-align: center;">Boleto</th>';
            html += '</tr>';

            let totMov = 0, totBB = 0, totBL = 0, totPl = 0, totCr = 0, totAc = 0, totCo = 0, totMp = 0, totDepD = 0, totDepC = 0, totPixTed = 0, totBoleto = 0;

            data.results.forEach(rec => {
                const formattedDate = EstoqueDOM.formatDateBR(rec.data);
                html += '<tr>';
                html += `<td>${formattedDate}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.movimentoTotal)}</td>`;
                html += `<td style="text-align: center;">${formatInt(rec.qtdeBonesBordados)}</td>`;
                html += `<td style="text-align: center;">${formatInt(rec.qtdeBonesLisos)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.planos)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.criacoes)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.acessorios)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.costuras)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.modaPraia)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.pixTed)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.boleto)}</td>`;
                html += '</tr>';

                totMov += (rec.movimentoTotal || 0);
                totBB += (rec.qtdeBonesBordados || 0);
                totBL += (rec.qtdeBonesLisos || 0);
                totPl += (rec.planos || 0);
                totCr += (rec.criacoes || 0);
                totAc += (rec.acessorios || 0);
                totCo += (rec.costuras || 0);
                totMp += (rec.modaPraia || 0);
                totPixTed += (rec.pixTed || 0);
                totBoleto += (rec.boleto || 0);
            });

            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += '<td>TOTAL</td>';
            html += `<td style="text-align: right;">${formatDecimal(totMov)}</td>`;
            html += `<td style="text-align: center;">${formatInt(totBB)}</td>`;
            html += `<td style="text-align: center;">${formatInt(totBL)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totPl)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totCr)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totAc)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totCo)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totMp)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totPixTed)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totBoleto)}</td>`;
            html += '</tr>';
            html += '</tbody>';
            html += '</table>';

            EstoqueDOM.renderHtml(tabelaResultados, html);

            const totaisItens = [
                ['TOTAL MOVIMENTO', formatDecimal(totMov)],
                ['TOTAL BB', formatInt(totBB)],
                ['TOTAL BL', formatInt(totBL)],
                ['TOTAL PLANOS', formatDecimal(totPl)],
                ['TOTAL CRIACOES', formatDecimal(totCr)],
                ['TOTAL ACESSORIOS', formatDecimal(totAc)],
                ['TOTAL COSTURAS', formatDecimal(totCo)],
                ['TOTAL MODA PRAIA', formatDecimal(totMp)],
                ['TOTAL PIX/TED', formatDecimal(totPixTed)],
                ['TOTAL BOLETO', formatDecimal(totBoleto)]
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
