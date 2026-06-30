(function() {
    let activeReportController = null;
    // Initial setup when DOM is ready
    function init() {
        // Load comboboxes
        const username = getCookie('usuario') || window.usuario;
        populateCombo('/api/usuario/lojas?username=' + encodeURIComponent(username), 'filtro-loja', 'Selecione uma loja...');
        populateCombo('/api/fornecedores', 'filtro-fornecedor', 'Selecione um fornecedor...');
        populateCombo('/api/categorias', 'filtro-categoria', 'Selecione uma categoria...');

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
        const codigo = document.getElementById('filtro-codigo').value;
        const descricao = document.getElementById('filtro-descricao').value;
        const categoriaId = document.getElementById('filtro-categoria').value;
        const fornecedorId = document.getElementById('filtro-fornecedor').value;
        const lojaId = document.getElementById('filtro-loja').value;
        const ativo = document.getElementById('filtro-ativo').value;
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
            ativo: ativo,
            periodo: periodo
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
            html += '<thead>';
            html += '<tr>';
            html += '<th>Código</th>';
            html += '<th>Descrição</th>';
            if (isAdmin) {
                html += '<th style="text-align: right; width: 100px;">Custo</th>';
            }
            html += '<th style="text-align: right; width: 100px;">Venda</th>';

            data.lojas.forEach(l => {
                html += `<th style="text-align: right;">${l.nome}</th>`;
            });
            html += '<th style="text-align: right; font-weight: bold;">Total</th>';
            if (isAdmin) {
                html += '<th style="text-align: right; width: 120px;">Vendas Período</th>';
            }
            html += '</tr>';
            html += '</thead>';
            html += '<tbody>';

            const totalGeralLojas = {};
            data.lojas.forEach(l => { totalGeralLojas[l.nome] = 0; });
            let totalGeralTotal = 0;
            let totalGeralCusto = 0;
            let totalGeralVenda = 0;

            let currentForn = '';
            data.results.forEach(rec => {
                if (rec.fornecedor !== currentForn) {
                    const colsCount = 4 + data.lojas.length + (isAdmin ? 2 : 0);
                    html += `<tr style="font-weight: bold; background-color: rgba(37, 99, 235, 0.05);"><td colspan="${colsCount}">${rec.fornecedor}</td></tr>`;
                    currentForn = rec.fornecedor;
                }

                html += '<tr>';
                html += `<td>${rec.codigo}</td>`;
                html += `<td>${rec.descricao}</td>`;
                if (isAdmin) {
                    html += `<td style="text-align: right;">${formatDecimal(rec.valorCusto)}</td>`;
                }
                html += `<td style="text-align: right;">${formatDecimal(rec.valorVenda)}</td>`;

                data.lojas.forEach(l => {
                    const qtd = rec.lojas[l.nome] || 0;
                    html += `<td style="text-align: right;">${formatInt(qtd)}</td>`;
                    totalGeralLojas[l.nome] += qtd;
                });

                html += `<td style="text-align: right; font-weight: bold;">${formatInt(rec.total)}</td>`;
                totalGeralTotal += rec.total;
                totalGeralCusto += (rec.valorCusto * rec.total);
                totalGeralVenda += (rec.valorVenda * rec.total);

                if (isAdmin) {
                    html += `<td style="text-align: right;">${formatInt(rec.vendasPeriodo || 0)}</td>`;
                }
                html += '</tr>';
            });

            html += '</tbody>';
            html += '<tfoot>';
            // Total row
            html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
            html += `<td colspan="${isAdmin ? 3 : 2}">TOTAL</td>`;
            html += '<td>&nbsp;</td>';
            data.lojas.forEach(l => {
                html += `<td style="text-align: right;">${formatInt(totalGeralLojas[l.nome])}</td>`;
            });
            html += `<td style="text-align: right;">${formatInt(totalGeralTotal)}</td>`;
            if (isAdmin) {
                html += '<td>&nbsp;</td>';
            }
            html += '</tr>';

            if (isAdmin) {
                // Custo Total row
                html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
                html += '<td colspan="4">CUSTO TOTAL</td>';
                data.lojas.forEach(() => {
                    html += '<td>&nbsp;</td>';
                });
                html += `<td colspan="2" style="text-align: right;">${formatDecimal(totalGeralCusto)}</td>`;
                html += '</tr>';

                // Venda Total row
                html += '<tr style="font-weight: bold; background-color: #f1f5f9;">';
                html += '<td colspan="4">VENDA TOTAL</td>';
                data.lojas.forEach(() => {
                    html += '<td>&nbsp;</td>';
                });
                html += `<td colspan="2" style="text-align: right;">${formatDecimal(totalGeralVenda)}</td>`;
                html += '</tr>';
            }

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
