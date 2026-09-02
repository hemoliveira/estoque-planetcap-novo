(function() {
    let activeReportController = null;

    // Filtro "Vendas no Período" só é útil pra quem também vê a coluna
    // Vendas/Custo (isAdmin em gerarRelatorio) — some pra quem não é admin,
    // igual ao comboPeriodo do relatório original.
    function atualizarVisibilidadePeriodo() {
        const perfilAtual = getCookie('perfil') || window.perfil;
        if (perfilAtual && perfilAtual !== 'ADMINISTRADOR') {
            // #form-filtros .form-group tem display:flex !important no CSS,
            // que sobrescreveria um style.display normal — precisa setProperty
            // com "important" pra realmente esconder.
            document.getElementById('filtro-periodo-group').style.setProperty('display', 'none', 'important');
        }
    }

    atualizarVisibilidadePeriodo();
    window.addEventListener('estoque:session-ready', atualizarVisibilidadePeriodo);

    // Initial setup when DOM is ready
    function init() {
        // Load comboboxes
        const username = getCookie('usuario') || window.usuario;
        populateCombo('/api/usuario/lojas?username=' + encodeURIComponent(username), 'filtro-loja', 'Selecione...');
        populateCombo('/api/fornecedores', 'filtro-fornecedor', 'Selecione...');
        populateCombo('/api/categorias', 'filtro-categoria', 'Selecione...');

        const form = document.getElementById('form-filtros');
        form.addEventListener('submit', function(e) {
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
        const codigo = document.getElementById('filtro-codigo').value;
        const descricao = document.getElementById('filtro-descricao').value;
        const categoriaId = document.getElementById('filtro-categoria').value;
        const fornecedorId = document.getElementById('filtro-fornecedor').value;
        const lojaId = document.getElementById('filtro-loja').value;
        const status = document.getElementById('filtro-status').value;
        const periodo = document.getElementById('filtro-periodo').value;
        const username = getCookie('usuario') || window.usuario;
        const perfilAtual = getCookie('perfil') || window.perfil;
        const isAdmin = perfilAtual === 'ADMINISTRADOR';

        const payload = {
            username: username,
            codigo: codigo || null,
            descricao: descricao || null,
            categoriaId: categoriaId || null,
            fornecedorId: fornecedorId || null,
            lojaId: lojaId || null,
            status: status,
            periodo: isAdmin ? periodo : null
        };

        const containerResultados = document.getElementById('container-resultados');
        const tabelaResultados = document.getElementById('tabela-resultados');
        if (activeReportController) activeReportController.abort();
        activeReportController = new AbortController();


        containerResultados.style.display = 'block';
        EstoqueDOM.renderStatusMessage(tabelaResultados, 'Carregando relatório...');

        fetch('/api/relatorios/estoque-geral', {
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
            html += '<tbody>';
            html += '<tr style="text-align: center; font-weight: bold;">';
            html += '<th>Código</th>';
            html += '<th>Descrição</th>';
            if (isAdmin) {
                html += '<th>Custo</th>';
            }
            html += '<th>Venda</th>';

            data.lojas.forEach(l => {
                html += `<th>${l.nome}</th>`;
            });
            html += '<th>Total</th>';
            if (isAdmin) {
                html += '<th>Vendas</th>';
            }
            html += '</tr>';

            const totalGeralLojas = {};
            data.lojas.forEach(l => { totalGeralLojas[l.nome] = 0; });
            let totalGeralTotal = 0;
            let totalGeralCusto = 0;
            let totalGeralVenda = 0;
            let totalGeralVendasPeriodo = 0;

            let currentForn = '';
            data.results.forEach(rec => {
                if (rec.fornecedor !== currentForn) {
                    const colsCount = 4 + data.lojas.length + (isAdmin ? 2 : 0);
                    html += `<tr style="font-weight: bold; background-color: rgba(37, 99, 235, 0.05);"><td colspan="${colsCount}">${rec.fornecedor}</td></tr>`;
                    currentForn = rec.fornecedor;
                }

                html += '<tr style="text-align: center;">';
                html += `<td>${rec.codigo}</td>`;
                html += `<td style="text-align: left;" nowrap>${rec.descricao}</td>`;
                if (isAdmin) {
                    html += `<td style="text-align: right;">${formatDecimal(rec.valorCusto)}</td>`;
                }
                html += `<td style="text-align: right;">${formatDecimal(rec.valorVenda)}</td>`;

                data.lojas.forEach(l => {
                    const qtd = rec.lojas[l.nome] || 0;
                    html += `<td>${formatInt(qtd)}</td>`;
                    totalGeralLojas[l.nome] += qtd;
                });

                html += `<td style="font-weight: bold;">${formatInt(rec.total)}</td>`;
                totalGeralTotal += rec.total;
                totalGeralCusto += (rec.valorCusto * rec.total);
                totalGeralVenda += (rec.valorVenda * rec.total);

                if (isAdmin) {
                    html += `<td>${formatInt(rec.vendasPeriodo || 0)}</td>`;
                    totalGeralVendasPeriodo += (rec.vendasPeriodo || 0);
                }
                html += '</tr>';
            });

            // Total row
            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += `<td colspan="${isAdmin ? 3 : 2}">TOTAL</td>`;
            html += '<td>&nbsp;</td>';
            data.lojas.forEach(l => {
                html += `<td style="text-align: center;">${formatInt(totalGeralLojas[l.nome])}</td>`;
            });
            html += `<td style="text-align: center;">${formatInt(totalGeralTotal)}</td>`;
            if (isAdmin) {
                html += `<td style="text-align: center;">${formatInt(totalGeralVendasPeriodo)}</td>`;
            }
            html += '</tr>';

            if (isAdmin) {
                // Custo Total row
                html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
                html += '<td colspan="4">CUSTO TOTAL</td>';
                data.lojas.forEach(() => {
                    html += '<td>&nbsp;</td>';
                });
                html += `<td colspan="2" style="text-align: center;">${formatDecimal(totalGeralCusto)}</td>`;
                html += '</tr>';

                // Venda Total row
                html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
                html += '<td colspan="4">VENDA TOTAL</td>';
                data.lojas.forEach(() => {
                    html += '<td>&nbsp;</td>';
                });
                html += `<td colspan="2" style="text-align: center;">${formatDecimal(totalGeralVenda)}</td>`;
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
