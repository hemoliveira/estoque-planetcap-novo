Ext.onReady(function(){
            var dataFinalPadrao = new Date();
            var dataInicialPadrao = new Date();
            dataInicialPadrao.setDate(dataInicialPadrao.getDate() - 30);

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

            var comboOrigem = createRemoteCombo({
                fieldLabel: 'Loja Origem',
                name: 'LOJA_ORIGEM',
                id: 'filtro-origem',
                url: '/api/usuario/lojas?username=' + encodeURIComponent(usuario)
            });

            var comboDestino = createRemoteCombo({
                fieldLabel: 'Loja Destino',
                name: 'LOJA_DESTINO',
                id: 'filtro-destino',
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
                        value: dataInicialPadrao
                    }),
                    new Ext.form.DateField({
                        fieldLabel: 'Data Final',
                        name: 'DATA_FINAL',
                        id: 'filtro-df',
                        value: dataFinalPadrao
                    }),
                    comboOrigem, comboDestino, comboFornecedores, comboCategorias,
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
            gerarRelatorio();

            function gerarRelatorio() {
                var periodo = getDateRangePayload();
                
                var payload = {
                    username: usuario,
                    DATA_INICIAL: periodo.DATA_INICIAL,
                    DATA_FINAL: periodo.DATA_FINAL,
                    LOJA_ORIGEM: Ext.getCmp('filtro-origem').getValue(),
                    LOJA_DESTINO: Ext.getCmp('filtro-destino').getValue(),
                    FORNECEDOR_ID: Ext.getCmp('filtro-fornecedor').getValue(),
                    CATEGORIA_ID: Ext.getCmp('filtro-categoria').getValue(),
                    CODIGO: Ext.getCmp('filtro-codigo').getValue()
                };

                var container = document.getElementById('relatorio-tabela');
                container.innerHTML = '<h3>Carregando relatório...</h3>';

                fetch('/api/relatorios/transferencias', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                })
                .then(res => res.json())
                .then(data => {
                    var html = '<table border="1" cellpadding="5" cellspacing="0" style="font-family: verdana; font-size: 11px; border-collapse: collapse;">';
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>Data</td><td>Origem</td><td>Destino</td><td>Código</td><td>Descrição</td><td>Quantidade</td><td class="col-custo">Custo</td><td class="col-venda">Venda</td>';
                    html += '</tr>';

                    var totalQtd = 0;
                    data.results.forEach(rec => {
                        html += '<tr>';
                        html += '<td>' + (rec.data ? rec.data.split('-').reverse().join('/') : '') + '</td>';
                        html += '<td>' + rec.origem + '</td>';
                        html += '<td>' + rec.destino + '</td>';
                        html += '<td>' + rec.codigo + '</td>';
                        html += '<td class="col-left">' + rec.descricao + '</td>';
                        html += '<td>' + formatInt(rec.quantidade) + '</td>';
                        html += '<td class="col-custo">' + formatDecimal(rec.custo) + '</td>';
                        html += '<td class="col-venda">' + formatDecimal(rec.venda) + '</td>';
                        html += '</tr>';
                        totalQtd += rec.quantidade;
                    });

                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td class="col-left" colspan="5">TOTAL</td>';
                    html += '<td>' + formatInt(totalQtd) + '</td>';
                    html += '<td colspan="2">&nbsp;</td>';
                    html += '</tr>';
                    html += '</table>';
                    
                    container.innerHTML = html;
                })
                .catch(err => {
                    container.innerHTML = '<h3>Erro ao carregar: ' + err + '</h3>';
                });
            }
        });