(function() {
    let activeReportController = null;
    // Initial setup when DOM is ready
    function init() {
        // Set default dates
        document.getElementById('filtro-di').value = formatDateForApi(defaultStartDateFirstDayOfPreviousMonth());
        document.getElementById('filtro-df').value = formatDateForApi(defaultEndDateLastDayOfMonth());

        // Load comboboxes
        const username = getCookie('usuario') || window.usuario;
        populateCombo('/api/usuario/lojas?username=' + encodeURIComponent(username), 'filtro-origem', 'Selecione a loja de origem...');
        populateCombo('/api/usuario/lojas?username=' + encodeURIComponent(username), 'filtro-destino', 'Selecione a loja de destino...');
        populateCombo('/api/fornecedores', 'filtro-fornecedor', 'Selecione...');
        populateCombo('/api/categorias', 'filtro-categoria', 'Selecione...');

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            gerarRelatorio();
        });

        // Run automatically on load
        gerarRelatorio();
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
        const origem = document.getElementById('filtro-origem').value;
        const destino = document.getElementById('filtro-destino').value;
        const fornecedorId = document.getElementById('filtro-fornecedor').value;
        const categoriaId = document.getElementById('filtro-categoria').value;
        const codigo = document.getElementById('filtro-codigo').value;
        const username = getCookie('usuario') || window.usuario;

        if (!di || !df) {
            alert('Preencha as datas inicial e final.');
            return;
        }

        const payload = {
            username: username,
            dataInicial: di,
            dataFinal: df,
            lojaOrigem: origem || null,
            lojaDestino: destino || null,
            fornecedorId: fornecedorId || null,
            categoriaId: categoriaId || null,
            codigo: codigo || null
        };

        const containerResultados = document.getElementById('container-resultados');
        const tabelaResultados = document.getElementById('tabela-resultados');
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
        EstoqueDOM.renderStatusMessage(tabelaResultados, 'Carregando relatório...');

        fetch('/api/relatorios/transferencias', {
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

            let html = '<table class="modern-table">';
            html += '<thead>';
            html += '<tr>';
            html += '<th>Data</th>';
            html += '<th>Origem</th>';
            html += '<th>Destino</th>';
            html += '<th>Código</th>';
            html += '<th>Descrição</th>';
            html += '<th style="text-align: right; width: 100px;">Quantidade</th>';
            html += '<th style="text-align: right; width: 100px;">Custo</th>';
            html += '<th style="text-align: right; width: 100px;">Venda</th>';
            html += '</tr>';
            html += '</thead>';
            html += '<tbody>';

            let totalQtd = 0;

            data.results.forEach(rec => {
                const formattedDate = rec.data ? rec.data.split('-').reverse().join('/') : '';
                html += '<tr>';
                html += `<td>${formattedDate}</td>`;
                html += `<td>${rec.origem || ''}</td>`;
                html += `<td>${rec.destino || ''}</td>`;
                html += `<td>${rec.codigo || ''}</td>`;
                html += `<td>${rec.descricao || ''}</td>`;
                html += `<td style="text-align: right;">${formatInt(rec.quantidade)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.custo)}</td>`;
                html += `<td style="text-align: right;">${formatDecimal(rec.venda)}</td>`;
                html += '</tr>';
                totalQtd += (rec.quantidade || 0);
            });

            html += '</tbody>';
            html += '<tfoot>';
            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += '<td colspan="5">TOTAL</td>';
            html += `<td style="text-align: right;">${formatInt(totalQtd)}</td>`;
            html += '<td colspan="2">&nbsp;</td>';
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
