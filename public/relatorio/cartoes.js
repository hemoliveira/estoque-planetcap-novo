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

                fetch('/api/relatorios/cartoes', {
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
                        html += '<td colspan="6">' + l.nome + '</td>';
                    });
                    html += '</tr>';

                    // Sub header
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    data.lojas.forEach(l => {
                        html += '<td>Visa Cred</td><td>Visa Deb</td><td>Master Cred</td><td>Master Deb</td><td>Amex</td><td>Hipercard</td>';
                    });
                    html += '</tr>';

                    var totaisLojas = {};
                    data.lojas.forEach(l => {
                        totaisLojas[l.nome] = {
                            visaCredito: 0, visaDebito: 0, masterCredito: 0, masterDebito: 0, amexCredito: 0, hipercardCredito: 0
                        };
                    });

                    data.results.forEach(rec => {
                        html += '<tr>';
                        html += '<td>' + (rec.data ? rec.data.split('-').reverse().join('/') : '') + '</td>';
                        
                        data.lojas.forEach(l => {
                            var ljInfo = rec.lojas[l.nome] || {};
                            html += '<td>' + (ljInfo.visaCredito ? formatDecimal(ljInfo.visaCredito) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.visaDebito ? formatDecimal(ljInfo.visaDebito) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.masterCredito ? formatDecimal(ljInfo.masterCredito) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.masterDebito ? formatDecimal(ljInfo.masterDebito) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.amexCredito ? formatDecimal(ljInfo.amexCredito) : '&nbsp;') + '</td>';
                            html += '<td>' + (ljInfo.hipercardCredito ? formatDecimal(ljInfo.hipercardCredito) : '&nbsp;') + '</td>';

                            totaisLojas[l.nome].visaCredito += (ljInfo.visaCredito || 0);
                            totaisLojas[l.nome].visaDebito += (ljInfo.visaDebito || 0);
                            totaisLojas[l.nome].masterCredito += (ljInfo.masterCredito || 0);
                            totaisLojas[l.nome].masterDebito += (ljInfo.masterDebito || 0);
                            totaisLojas[l.nome].amexCredito += (ljInfo.amexCredito || 0);
                            totaisLojas[l.nome].hipercardCredito += (ljInfo.hipercardCredito || 0);
                        });
                        html += '</tr>';
                    });

                    // Totals row
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>TOTAL</td>';
                    data.lojas.forEach(l => {
                        var tot = totaisLojas[l.nome];
                        html += '<td>' + formatDecimal(tot.visaCredito) + '</td>';
                        html += '<td>' + formatDecimal(tot.visaDebito) + '</td>';
                        html += '<td>' + formatDecimal(tot.masterCredito) + '</td>';
                        html += '<td>' + formatDecimal(tot.masterDebito) + '</td>';
                        html += '<td>' + formatDecimal(tot.amexCredito) + '</td>';
                        html += '<td>' + formatDecimal(tot.hipercardCredito) + '</td>';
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