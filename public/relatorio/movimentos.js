Ext.onReady(function(){
            var comboCategorias = createRemoteCombo({
                fieldLabel: 'Categoria',
                name: 'CATEGORIA',
                id: 'filtro-categoria',
                url: '/api/categorias'
            });

            var comboFornecedores = createRemoteCombo({
                fieldLabel: 'Fornecedor',
                name: 'FORNECEDOR',
                id: 'filtro-fornecedor',
                url: '/api/fornecedores'
            });

            var comboLojas = createRemoteCombo({
                fieldLabel: 'Loja',
                name: 'LOJA',
                id: 'filtro-loja',
                url: '/api/usuario/lojas?username=' + encodeURIComponent(usuario)
            });

            var simple = new Ext.FormPanel({
                labelWidth: 100,
                frame:true,
                title: 'Filtro',
                bodyStyle:'padding:5px 5px 0',
                width: 400,
                defaults: {
                    width: 230
                },
                items: [
                    new Ext.form.DateField({
                        fieldLabel: 'Data Inicial',
                        name: 'DATA_INICIAL',
                        id: 'filtro-di',
                        value: defaultStartDate30()
                    }),
                    new Ext.form.DateField({
                        fieldLabel: 'Data Final',
                        name: 'DATA_FINAL',
                        id: 'filtro-df',
                        value: defaultEndDate30()
                    }),
                    comboLojas, comboFornecedores, comboCategorias,
                    {
                        xtype: 'textfield',
                        fieldLabel: 'Código Produto',
                        name: 'CODIGO',
                        id: 'filtro-codigo'
                    }
                ],
                buttons: [{
                    text: 'Buscar',
                    handler: function() {
                        gerarRelatorio();
                    }
                },{
                    text: 'Cancelar',
                    handler: function() {
                        document.location.href = '../index.html';
                    }
                }]
            });
            simple.render('filtro');

            function gerarRelatorio() {
                function formatDecimal(val) {
                    if (val === undefined || val === null || isNaN(val)) return '0,00';
                    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val);
                }
                function formatInt(val) {
                    if (val === undefined || val === null || isNaN(val)) return '0';
                    return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(val);
                }

                var periodo = getDateRangePayload();
                
                var payload = {
                    username: usuario,
                    DATA_INICIAL: periodo.DATA_INICIAL,
                    DATA_FINAL: periodo.DATA_FINAL,
                    LOJA: Ext.getCmp('filtro-loja').getValue(),
                    FORNECEDOR_ID: Ext.getCmp('filtro-fornecedor').getValue(),
                    CATEGORIA_ID: Ext.getCmp('filtro-categoria').getValue(),
                    CODIGO: Ext.getCmp('filtro-codigo').getValue()
                };

                var container = document.getElementById('relatorio-tabela');
                container.innerHTML = '<h3>Carregando relatório...</h3>';

                fetch('/api/relatorios/movimentos', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                })
                .then(res => res.json())
                .then(data => {
                    var html = '<table border="1" cellpadding="5" cellspacing="0" style="font-family: verdana; font-size: 11px; border-collapse: collapse;">';
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>Código</td><td>Descrição</td><td class="col-custo">Custo</td><td class="col-venda">Venda</td>';
                    data.lojas.forEach(l => {
                        html += '<td>' + l.nome + '</td>';
                    });
                    html += '<td>Total</td>';
                    html += '</tr>';

                    var totalGeralLojas = {};
                    data.lojas.forEach(l => { totalGeralLojas[l.nome] = 0; });
                    var totalGeralTotal = 0;

                    var currentForn = '';
                    data.results.forEach(rec => {
                        if (rec.fornecedor !== currentForn) {
                            var colsCount = 5 + data.lojas.length;
                            html += '<tr style="font-weight: bold; background-color: #E0E0E0;"><td class="col-left" colspan="' + colsCount + '">' + rec.fornecedor + '</td></tr>';
                            currentForn = rec.fornecedor;
                        }

                        html += '<tr>';
                        html += '<td>' + rec.codigo + '</td>';
                        html += '<td class="col-left">' + rec.descricao + '</td>';
                        html += '<td class="col-custo">' + formatDecimal(rec.valorCusto) + '</td>';
                        html += '<td class="col-venda">' + formatDecimal(rec.valorVenda) + '</td>';

                        data.lojas.forEach(l => {
                            var qtd = rec.lojas[l.nome] || 0;
                            html += '<td>' + formatInt(qtd) + '</td>';
                            totalGeralLojas[l.nome] += qtd;
                        });

                        html += '<td style="font-weight: bold;">' + formatInt(rec.total) + '</td>';
                        totalGeralTotal += rec.total;
                        html += '</tr>';
                    });

                    // Totais row
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td class="col-left" colspan="4">TOTAL</td>';
                    data.lojas.forEach(l => {
                        html += '<td>' + formatInt(totalGeralLojas[l.nome]) + '</td>';
                    });
                    html += '<td>' + formatInt(totalGeralTotal) + '</td>';
                    html += '</tr>';
                    html += '</table>';
                    
                    container.innerHTML = html;
                })
                .catch(err => {
                    container.innerHTML = '<h3>Erro ao carregar: ' + err + '</h3>';
                });
            }
        });