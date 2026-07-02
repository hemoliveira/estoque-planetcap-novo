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

        // Load comboboxes
        const username = getCookie('usuario') || window.usuario;
        populateCombo('/api/usuario/lojas?username=' + encodeURIComponent(username), 'filtro-loja', 'Selecione...');

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            gerarRelatorio();
        });
    }

    function populateCombo(url, elementId, defaultOptionText) {
        return fetch(url)
            .then(res => res.json())
            .then(data => {
                const select = document.getElementById(elementId);
                const items = data.results || (Array.isArray(data) ? data : []);
                EstoqueDOM.setSelectOptions(
                    select,
                    items,
                    defaultOptionText,
                    item => item.id,
                    item => item.nome || item.descricao || item.id
                );
            })
            .catch(err => {
            if (err.name === 'AbortError') return;
                console.error(`Erro ao preencher combo ${elementId}:`, err);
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
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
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

            tituloResultados.textContent = `Resumo Mensal - ${data.lojaNome || ''}`;

            let html = '<table class="modern-table" style="text-align: center;">';
            html += '<thead>';
            html += '<tr>';
            html += '<th style="text-align: center;">Data</th>';
            html += '<th style="text-align: right;">Mov. Total</th>';
            html += '<th style="text-align: right;">B.Bordado</th>';
            html += '<th style="text-align: right;">B.Liso</th>';
            html += '<th style="text-align: right;">Planos</th>';
            html += '<th style="text-align: right;">Criações</th>';
            html += '<th style="text-align: right;">Acessórios</th>';
            html += '<th style="text-align: right;">Costuras</th>';
            html += '<th style="text-align: right;">Moda Praia</th>';
            html += '<th style="text-align: right;">Dep. Dinheiro</th>';
            html += '<th style="text-align: right;">Dep. Cheque</th>';
            html += '<th style="text-align: left;">Observações</th>';
            html += '</tr>';
            html += '</thead>';
            html += '<tbody>';

            let totMov = 0, totBB = 0, totBL = 0, totPl = 0, totCr = 0, totAc = 0, totCo = 0, totMp = 0, totDepD = 0, totDepC = 0;

            data.results.forEach(rec => {
                const formattedDate = rec.data ? rec.data.split('-').reverse().join('/') : '';
                html += '<tr>';
                html += `<td>${formattedDate}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.movimentoTotal)}</td>`;
                html += `<td style="text-align: right;">${formatInt(rec.qtdeBonesBordados)}</td>`;
                html += `<td style="text-align: right;">${formatInt(rec.qtdeBonesLisos)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.planos)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.criacoes)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.acessorios)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.costuras)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.modaPraia)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.depositoDinheiro)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.depositoCheque)}</td>`;
                html += `<td style="text-align: left;">${rec.observacoes || ''}</td>`;
                html += '</tr>';

                totMov += (rec.movimentoTotal || 0);
                totBB += (rec.qtdeBonesBordados || 0);
                totBL += (rec.qtdeBonesLisos || 0);
                totPl += (rec.planos || 0);
                totCr += (rec.criacoes || 0);
                totAc += (rec.acessorios || 0);
                totCo += (rec.costuras || 0);
                totMp += (rec.modaPraia || 0);
                totDepD += (rec.depositoDinheiro || 0);
                totDepC += (rec.depositoCheque || 0);
            });

            html += '</tbody>';
            html += '<tfoot>';
            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += '<td>TOTAL</td>';
            html += `<td style="text-align: right;">${formatDecimal(totMov)}</td>`;
            html += `<td style="text-align: right;">${formatInt(totBB)}</td>`;
            html += `<td style="text-align: right;">${formatInt(totBL)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totPl)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totCr)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totAc)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totCo)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totMp)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totDepD)}</td>`;
            html += `<td style="text-align: right;">${formatDecimal(totDepC)}</td>`;
            html += '<td>&nbsp;</td>';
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
