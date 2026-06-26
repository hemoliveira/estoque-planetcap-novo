Ext.onReady(function(){
            var comboPeriodo = new Ext.form.ComboBox({
                store: [['3','3 meses'],['6','6 meses'],['9','9 meses'],['12','12 meses'],['24','24 meses']],
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Vendas no Período',
                name: 'PERIODO',
                id: 'filtro-periodo',
                value: '3'
            });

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
                url: '/api/usuario/lojas?username=' + encodeURIComponent(usuario),
                listeners: {
                    blur: function(combo) {
                        // Limpa o valor interno quando o usuário apaga o texto do campo
                        if (combo.getRawValue() === '' || combo.getRawValue() === null) {
                            combo.clearValue();
                        }
                    },
                    select: function(combo, record) {
                        // garante que valor interno é sempre o id selecionado
                        combo.setValue(record.get(combo.valueField || 'id'));
                    }
                }
            });

            var comboAtivo = new Ext.form.ComboBox({
                store: [['Sim','Sim'],['Não','Não']],
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Ativo',
                name: 'ATIVO',
                id: 'filtro-ativo',
                value: 'Sim'
            });

            var simple = new Ext.FormPanel({
                labelWidth: 125,
                frame:true,
                title: 'Filtro',
                bodyStyle:'padding:5px 5px 0',
                width: 400,
                defaults: {
                    width: 230
                },
                items: [{
                    xtype: 'textfield',
                    fieldLabel: 'Código',
                    name: 'CODIGO',
                    id: 'filtro-codigo'
                },{
                    xtype: 'textfield',
                    fieldLabel: 'Descrição',
                    name: 'DESCRICAO',
                    id: 'filtro-descricao'
                },
                    comboCategorias, comboFornecedores, comboLojas, comboAtivo, comboPeriodo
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

                var payload = {
                    username: usuario,
                    CODIGO: Ext.getCmp('filtro-codigo').getValue(),
                    DESCRICAO: Ext.getCmp('filtro-descricao').getValue(),
                    CATEGORIA_ID: Ext.getCmp('filtro-categoria').getValue(),
                    FORNECEDOR_ID: Ext.getCmp('filtro-fornecedor').getValue(),
                    LOJA_ID: Ext.getCmp('filtro-loja').getValue(),
                    ATIVO: Ext.getCmp('filtro-ativo').getValue(),
                    PERIODO: Ext.getCmp('filtro-periodo').getValue()
                };

                var container = document.getElementById('estoque-tabela');
                container.innerHTML = '<h3>Carregando relatório...</h3>';

                fetch('/api/relatorios/estoque-geral', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                })
                .then(res => res.json())
                .then(data => {
                    var html = '<table border="1" cellpadding="5" cellspacing="0" style="font-family: verdana; font-size: 11px; border-collapse: collapse;">';
                    
                    // Header row
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>Código</td><td class="col-left">Descrição</td>';
                    if (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
                        html += '<td class="col-custo">Custo</td>';
                    }
                    html += '<td class="col-venda">Venda</td>';
                    
                    data.lojas.forEach(l => {
                        html += '<td>' + l.nome + '</td>';
                    });
                    html += '<td>Total</td>';
                    if (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
                        html += '<td>Vendas Período</td>';
                    }
                    html += '</tr>';

                    var totalGeralLojas = {};
                    data.lojas.forEach(l => { totalGeralLojas[l.nome] = 0; });
                    var totalGeralTotal = 0;
                    var totalGeralCusto = 0;
                    var totalGeralVenda = 0;

                    var currentForn = '';
                    data.results.forEach(rec => {
                        if (rec.fornecedor !== currentForn) {
                            var colsCount = 4 + data.lojas.length + (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR' ? 2 : 0);
                            html += '<tr style="font-weight: bold; background-color: #E0E0E0;"><td class="col-left" colspan="' + colsCount + '">' + rec.fornecedor + '</td></tr>';
                            currentForn = rec.fornecedor;
                        }

                        html += '<tr>';
                        html += '<td>' + rec.codigo + '</td>';
                        html += '<td class="col-left">' + rec.descricao + '</td>';
                        if (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
                            html += '<td class="col-custo">' + formatDecimal(rec.valorCusto) + '</td>';
                        }
                        html += '<td class="col-venda">' + formatDecimal(rec.valorVenda) + '</td>';

                        data.lojas.forEach(l => {
                            var qtd = rec.lojas[l.nome] || 0;
                            html += '<td>' + formatInt(qtd) + '</td>';
                            totalGeralLojas[l.nome] += qtd;
                        });

                        html += '<td style="font-weight: bold; background-color: #E5E5E5;">' + formatInt(rec.total) + '</td>';
                        totalGeralTotal += rec.total;
                        totalGeralCusto += (rec.valorCusto * rec.total);
                        totalGeralVenda += (rec.valorVenda * rec.total);

                        if (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
                            html += '<td>' + formatInt(rec.vendasPeriodo || 0) + '</td>';
                        }
                        html += '</tr>';
                    });

                    // Totais row
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td class="col-left" colspan="' + (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR' ? 3 : 2) + '">TOTAL</td>';
                    html += '<td>&nbsp;</td>';
                    data.lojas.forEach(l => {
                        html += '<td>' + formatInt(totalGeralLojas[l.nome]) + '</td>';
                    });
                    html += '<td>' + formatInt(totalGeralTotal) + '</td>';
                    if (perfil === 'SUPERVISOR' || perfil === 'ADMINISTRADOR') {
                        html += '<td>&nbsp;</td>';
                    }
                    html += '</tr>';

                    if (perfil === 'ADMINISTRADOR') {
                        // Custo Total row
                        html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                        html += '<td class="col-left" colspan="4">CUSTO TOTAL</td>';
                        data.lojas.forEach(l => {
                            html += '<td>&nbsp;</td>';
                        });
                        html += '<td colspan="' + (data.lojas.length + 2) + '">' + formatDecimal(totalGeralCusto) + '</td>';
                        html += '</tr>';

                        // Venda Total row
                        html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                        html += '<td class="col-left" colspan="4">VENDA TOTAL</td>';
                        data.lojas.forEach(l => {
                            html += '<td>&nbsp;</td>';
                        });
                        html += '<td colspan="' + (data.lojas.length + 2) + '">' + formatDecimal(totalGeralVenda) + '</td>';
                        html += '</tr>';
                    }

                    html += '</table>';
                    container.innerHTML = html;
                })
                .catch(err => {
                    container.innerHTML = '<h3>Erro ao carregar relatório: ' + err + '</h3>';
                });
            }
        });