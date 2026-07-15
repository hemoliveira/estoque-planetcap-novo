(function () {
    let activeReportController = null;
    // Initial setup when DOM is ready
    function init() {
        // Set default dates
        document.getElementById('filtro-di').value = formatDateForApi(defaultStartDateFirstDayOfPreviousMonth());
        document.getElementById('filtro-df').value = formatDateForApi(defaultEndDateLastDayOfMonth());

        // Load comboboxes
        const username = getCookie('usuario') || window.usuario;
        populateCombo('/api/usuario/lojas?username=' + encodeURIComponent(username), 'filtro-loja', 'Selecione...');
        populateCombo('/api/fornecedores', 'filtro-fornecedor', 'Selecione...');
        populateCombo('/api/categorias', 'filtro-categoria', 'Selecione...');

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            gerarRelatorio();
        });

        gerarRelatorio();
    }

    function populateCombo(url, elementId, defaultOptionText) {
        return EstoqueDOM.fetchCached(url)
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
        const fornecedorId = document.getElementById('filtro-fornecedor').value;
        const categoriaId = document.getElementById('filtro-categoria').value;
        const codigo = document.getElementById('filtro-codigo').value;
        const username = getCookie('usuario') || window.usuario;

        const payload = {
            username: username,
            dataInicial: di,
            dataFinal: df,
            loja: loja || null,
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

        fetch('/api/relatorios/entradas', {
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
                html += '<th>Código</th>';
                html += '<th>Descrição</th>';
                html += '<th style="width: 100px;">Custo</th>';
                html += '<th style="width: 100px;">Venda</th>';

                data.lojas.forEach(l => {
                    html += `<th style="width: 100px;">${l.nome}</th>`;
                });
                html += '<th style="width: 100px; font-weight: bold;">Total</th>';
                html += '</tr>';

                const totalGeralLojas = {};
                const custoGeralLojas = {};
                data.lojas.forEach(l => {
                    totalGeralLojas[l.nome] = 0;
                    custoGeralLojas[l.nome] = 0;
                });
                let totalGeralTotal = 0;
                let custoGeralTotal = 0;

                let currentForn = '';
                data.results.forEach(rec => {
                    if (rec.fornecedor !== currentForn) {
                        const colsCount = 5 + data.lojas.length;
                        html += `<tr style="text-align: left; font-weight: bold; background-color: rgba(37, 99, 235, 0.05);"><td colspan="${colsCount}">${rec.fornecedor}</td></tr>`;
                        currentForn = rec.fornecedor;
                    }

                    html += '<tr>';
                    html += `<td>${rec.codigo}</td>`;
                    html += `<td style="text-align: left;" nowrap>${rec.descricao}</td>`;
                    html += `<td>${formatDecimal(rec.valorCusto)}</td>`;
                    html += `<td>${formatDecimal(rec.valorVenda)}</td>`;

                    data.lojas.forEach(l => {
                        const qtd = rec.lojas[l.nome] || 0;
                        html += `<td>${formatInt(qtd)}</td>`;
                        totalGeralLojas[l.nome] += qtd;
                        custoGeralLojas[l.nome] += rec.valorCusto * qtd;
                    });

                    html += `<td style="font-weight: bold;">${formatInt(rec.total)}</td>`;
                    totalGeralTotal += rec.total;
                    custoGeralTotal += rec.valorCusto * rec.total;
                    html += '</tr>';
                });

                html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
                html += '<td colspan="4" style="text-align: left;">TOTAL</td>';
                data.lojas.forEach(l => {
                    html += `<td>${formatInt(totalGeralLojas[l.nome])}</td>`;
                });
                html += `<td>${formatInt(totalGeralTotal)}</td>`;
                html += '</tr>';

                const perfilAtual = getCookie('perfil') || window.perfil;
                if (perfilAtual === 'ADMINISTRADOR') {
                    // CUSTO TOTAL Row
                    html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
                    html += '<td colspan="4" style="text-align: left;">CUSTO TOTAL</td>';
                    data.lojas.forEach(l => {
                        html += `<td>${formatDecimal(custoGeralLojas[l.nome])}</td>`;
                    });
                    html += `<td>${formatDecimal(custoGeralTotal)}</td>`;
                    html += '</tr>';
                }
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
