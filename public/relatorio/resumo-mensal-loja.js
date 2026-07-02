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

        populateCombo('/api/usuario/lojas?username=' + encodeURIComponent(username), 'filtro-loja', 'Selecione...')
            .then(() => {
                const lojaSelect = document.getElementById('filtro-loja');
                if (lojaSelect.options.length > 1) {
                    lojaSelect.selectedIndex = 1;
                    gerarRelatorio();
                }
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
        const totaisGeraisEl = document.getElementById('totais-gerais');
        const periodoTituloEl = document.getElementById('periodo-titulo');
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
        periodoTituloEl.textContent = `Resumo Mensal de ${di.split('-').reverse().join('/')} até ${df.split('-').reverse().join('/')}`;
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

            periodoTituloEl.textContent = `Resumo Mensal de ${di.split('-').reverse().join('/')} até ${df.split('-').reverse().join('/')} - ${data.lojaNome || ''}`;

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
            html += '</tr>';

            let totMov = 0, totBB = 0, totBL = 0, totPl = 0, totCr = 0, totAc = 0, totCo = 0, totMp = 0, totDepD = 0, totDepC = 0;

            data.results.forEach(rec => {
                const formattedDate = rec.data ? rec.data.split('-').reverse().join('/') : '';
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
                html += '</tr>';

                totMov += (rec.movimentoTotal || 0);
                totBB += (rec.qtdeBonesBordados || 0);
                totBL += (rec.qtdeBonesLisos || 0);
                totPl += (rec.planos || 0);
                totCr += (rec.criacoes || 0);
                totAc += (rec.acessorios || 0);
                totCo += (rec.costuras || 0);
                totMp += (rec.modaPraia || 0);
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
