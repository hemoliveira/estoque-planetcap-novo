if (perfil !== 'ADMINISTRADOR') {
            window.location.href = '/index.html';
        }

        Ext.onReady(function(){
            var comboLojas = createRemoteCombo({
                fieldLabel: 'Loja',
                name: 'LOJA',
                id: 'filtro-loja',
                url: '/api/usuario/lojas?username=' + encodeURIComponent(usuario),
                allowBlank: false
            });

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
                        allowBlank: false,
                        value: defaultStartDate30()
                    }),
                    new Ext.form.DateField({
                        fieldLabel: 'Data Final',
                        name: 'DATA_FINAL',
                        id: 'filtro-df',
                        format: 'd/m/Y',
                        allowBlank: false,
                        value: defaultEndDate30()
                    }),
                    comboLojas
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
                var di = Ext.getCmp('filtro-di').getValue();
                var df = Ext.getCmp('filtro-df').getValue();
                var lj = Ext.getCmp('filtro-loja').getValue();
                var periodo = getDateRangePayload();

                if (!di || !df || !lj) {
                    Ext.Msg.alert('Erro', 'Preencha todos os filtros.');
                    return;
                }
                
                var payload = {
                    username: usuario,
                    DATA_INICIAL: periodo.DATA_INICIAL,
                    DATA_FINAL: periodo.DATA_FINAL,
                    LOJA: lj
                };

                var container = document.getElementById('relatorio-tabela');
                container.innerHTML = '<h3>Carregando relatório...</h3>';

                fetch('/api/relatorios/cartoes-loja', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                })
                .then(res => res.json())
                .then(data => {
                    if (!data.results) {
                        container.innerHTML = '<h3>Nenhum resultado encontrado.</h3>';
                        return;
                    }
                    var html = '<h3>Relatório de Cartões - ' + data.lojaNome + '</h3>';
                    html += '<table border="1" cellpadding="5" cellspacing="0" style="font-family: verdana; font-size: 11px; border-collapse: collapse; text-align: center;">';
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>Data</td><td>Visa Cred</td><td>Visa Deb</td><td>Master Cred</td><td>Master Deb</td><td>Amex</td><td>Hipercard</td><td>Total</td>';
                    html += '</tr>';

                    var totVC = 0, totVD = 0, totMC = 0, totMD = 0, totAX = 0, totHC = 0, totT = 0;

                    data.results.forEach(rec => {
                        html += '<tr>';
                        html += '<td>' + (rec.data ? rec.data.split('-').reverse().join('/') : '') + '</td>';
                        html += '<td>' + formatDecimal(rec.visaCredito) + '</td>';
                        html += '<td>' + formatDecimal(rec.visaDebito) + '</td>';
                        html += '<td>' + formatDecimal(rec.masterCredito) + '</td>';
                        html += '<td>' + formatDecimal(rec.masterDebito) + '</td>';
                        html += '<td>' + formatDecimal(rec.amexCredito) + '</td>';
                        html += '<td>' + formatDecimal(rec.hipercardCredito) + '</td>';
                        html += '<td style="font-weight: bold;">' + formatDecimal(rec.total) + '</td>';
                        html += '</tr>';

                        totVC += rec.visaCredito;
                        totVD += rec.visaDebito;
                        totMC += rec.masterCredito;
                        totMD += rec.masterDebito;
                        totAX += rec.amexCredito;
                        totHC += rec.hipercardCredito;
                        totT += rec.total;
                    });

                    // Totais row
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>TOTAL</td>';
                    html += '<td>' + formatDecimal(totVC) + '</td>';
                    html += '<td>' + formatDecimal(totVD) + '</td>';
                    html += '<td>' + formatDecimal(totMC) + '</td>';
                    html += '<td>' + formatDecimal(totMD) + '</td>';
                    html += '<td>' + formatDecimal(totAX) + '</td>';
                    html += '<td>' + formatDecimal(totHC) + '</td>';
                    html += '<td>' + formatDecimal(totT) + '</td>';
                    html += '</tr>';
                    html += '</table>';
                    
                    container.innerHTML = html;
                })
                .catch(err => {
                    container.innerHTML = '<h3>Erro ao carregar: ' + err + '</h3>';
                });
            }
        });