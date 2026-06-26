if (perfil !== 'ADMINISTRADOR') {
            window.location.href = '/index.html';
        }

        Ext.onReady(function(){
            var simple = new Ext.FormPanel({
                labelWidth: 75,
                frame:true,
                title: 'Filtro',
                bodyStyle:'padding:5px 5px 0',
                width: 350,
                defaults: {
                    width: 230
                },
                items: [
                    new Ext.form.DateField({
                        fieldLabel: 'Data Inicial',
                        name: 'DATA_INICIAL',
                        id: 'filtro-di',
                        format: 'd/m/Y',
                        value: defaultStartDate30()
                    }),
                    new Ext.form.DateField({
                        fieldLabel: 'Data Final',
                        name: 'DATA_FINAL',
                        id: 'filtro-df',
                        format: 'd/m/Y',
                        value: defaultEndDate30()
                    })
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
                var periodo = getDateRangePayload();
                
                var payload = {
                    username: usuario,
                    DATA_INICIAL: periodo.DATA_INICIAL,
                    DATA_FINAL: periodo.DATA_FINAL
                };

                var container = document.getElementById('relatorio-tabela');
                container.innerHTML = '<h3>Carregando relatório...</h3>';

                fetch('/api/relatorios/resumo-mensal', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                })
                .then(res => res.json())
                .then(data => {
                    var html = '<table border="1" cellpadding="5" cellspacing="0" style="font-family: verdana; font-size: 11px; border-collapse: collapse; text-align: center;">';
                    
                    // Top header
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td rowspan="2">Data</td>';
                    data.lojas.forEach(l => {
                        html += '<td colspan="8">' + l.nome + '</td>';
                    });
                    html += '</tr>';

                    // Sub header
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    data.lojas.forEach(l => {
                        html += '<td>Mov. Total</td><td>BB</td><td>BL</td><td>PL</td><td>CRIA</td><td>ACESS</td><td>COSTU</td><td>MODA PRAIA</td>';
                    });
                    html += '</tr>';

                    var totaisLojas = {};
                    data.lojas.forEach(l => {
                        totaisLojas[l.nome] = {
                            movimentoTotal: 0, bb: 0, bl: 0, plans: 0, criacoes: 0, acessorios: 0, costuras: 0, modaPraia: 0
                        };
                    });

                    data.results.forEach(rec => {
                        html += '<tr>';
                        html += '<td>' + (rec.data ? rec.data.split('-').reverse().join('/') : '') + '</td>';
                        
                        data.lojas.forEach(l => {
                            var ljInfo = rec.lojas[l.nome] || {};
                            html += '<td>' + (ljInfo.movimentoTotal ? formatDecimal(ljInfo.movimentoTotal) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.qtdeBonesBordados ? formatInt(ljInfo.qtdeBonesBordados) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.qtdeBonesLisos ? formatInt(ljInfo.qtdeBonesLisos) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.planos ? formatDecimal(ljInfo.planos) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.criacoes ? formatDecimal(ljInfo.criacoes) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.acessorios ? formatDecimal(ljInfo.acessorios) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.costuras ? formatDecimal(ljInfo.costuras) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.modaPraia ? formatDecimal(ljInfo.modaPraia) : '&nbsp;') + '</td>';

                            totaisLojas[l.nome].movimentoTotal += (ljInfo.movimentoTotal || 0);
                            totaisLojas[l.nome].bb += (ljInfo.qtdeBonesBordados || 0);
                            totaisLojas[l.nome].bl += (ljInfo.qtdeBonesLisos || 0);
                            totaisLojas[l.nome].plans += (ljInfo.planos || 0);
                            totaisLojas[l.nome].criacoes += (ljInfo.criacoes || 0);
                            totaisLojas[l.nome].acessorios += (ljInfo.acessorios || 0);
                            totaisLojas[l.nome].costuras += (ljInfo.costuras || 0);
                            totaisLojas[l.nome].modaPraia += (ljInfo.modaPraia || 0);
                        });
                        html += '</tr>';
                    });

                    // Totals row
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>TOTAL</td>';
                    data.lojas.forEach(l => {
                        var tot = totaisLojas[l.nome];
                        html += '<td>' + formatDecimal(tot.movimentoTotal) + '</td>';
                        html += '<td>' + formatInt(tot.bb) + '</td>';
                        html += '<td>' + formatInt(tot.bl) + '</td>';
                        html += '<td>' + formatDecimal(tot.plans) + '</td>';
                        html += '<td>' + formatDecimal(tot.criacoes) + '</td>';
                        html += '<td>' + formatDecimal(tot.acessorios) + '</td>';
                        html += '<td>' + formatDecimal(tot.costuras) + '</td>';
                        html += '<td>' + formatDecimal(tot.modaPraia) + '</td>';
                    });
                    html += '</tr>';
                    html += '</table>';
                    
                    container.innerHTML = html;
                })
                .catch(err => {
                    container.innerHTML = '<h3>Erro ao carregar: ' + err + '</h3>';
                });
            }
        });