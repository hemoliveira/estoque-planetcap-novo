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

                fetch('/api/relatorios/resumo-mensal-loja', {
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
                    var html = '<h3>Resumo Mensal - ' + data.lojaNome + '</h3>';
                    html += '<table border="1" cellpadding="5" cellspacing="0" style="font-family: verdana; font-size: 11px; border-collapse: collapse; text-align: center;">';
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>Data</td><td>Mov. Total</td><td>B.Bordado</td><td>B.Liso</td><td>Planos</td><td>Criações</td><td>Acessórios</td><td>Costuras</td><td>Moda Praia</td><td>Dep. Dinheiro</td><td>Dep. Cheque</td><td>Observações</td>';
                    html += '</tr>';

                    var totMov = 0, totBB = 0, totBL = 0, totPl = 0, totCr = 0, totAc = 0, totCo = 0, totMp = 0, totDepD = 0, totDepC = 0;

                    data.results.forEach(rec => {
                        html += '<tr>';
                        html += '<td>' + (rec.data ? rec.data.split('-').reverse().join('/') : '') + '</td>';
                        html += '<td>' + formatDecimal(rec.movimentoTotal) + '</td>';
                        html += '<td>' + formatInt(rec.qtdeBonesBordados) + '</td>';
                        html += '<td>' + formatInt(rec.qtdeBonesLisos) + '</td>';
                        html += '<td>' + formatDecimal(rec.planos) + '</td>';
                        html += '<td>' + formatDecimal(rec.criacoes) + '</td>';
                        html += '<td>' + formatDecimal(rec.acessorios) + '</td>';
                        html += '<td>' + formatDecimal(rec.costuras) + '</td>';
                        html += '<td>' + formatDecimal(rec.modaPraia) + '</td>';
                        html += '<td>' + formatDecimal(rec.depositoDinheiro) + '</td>';
                        html += '<td>' + formatDecimal(rec.depositoCheque) + '</td>';
                        html += '<td style="text-align: left;">' + rec.observacoes + '</td>';
                        html += '</tr>';

                        totMov += rec.movimentoTotal;
                        totBB += rec.qtdeBonesBordados;
                        totBL += rec.qtdeBonesLisos;
                        totPl += rec.planos;
                        totCr += rec.criacoes;
                        totAc += rec.acessorios;
                        totCo += rec.costuras;
                        totMp += rec.modaPraia;
                        totDepD += rec.depositoDinheiro;
                        totDepC += rec.depositoCheque;
                    });

                    // Totais row
                    html += '<tr style="font-weight: bold; background-color: #C0C0C0;">';
                    html += '<td>TOTAL</td>';
                    html += '<td>' + formatDecimal(totMov) + '</td>';
                    html += '<td>' + formatInt(totBB) + '</td>';
                    html += '<td>' + formatInt(totBL) + '</td>';
                    html += '<td>' + formatDecimal(totPl) + '</td>';
                    html += '<td>' + formatDecimal(totCr) + '</td>';
                    html += '<td>' + formatDecimal(totAc) + '</td>';
                    html += '<td>' + formatDecimal(totCo) + '</td>';
                    html += '<td>' + formatDecimal(totMp) + '</td>';
                    html += '<td>' + formatDecimal(totDepD) + '</td>';
                    html += '<td>' + formatDecimal(totDepC) + '</td>';
                    html += '<td>&nbsp;</td>';
                    html += '</tr>';
                    html += '</table>';
                    
                    container.innerHTML = html;
                })
                .catch(err => {
                    container.innerHTML = '<h3>Erro ao carregar: ' + err + '</h3>';
                });
            }
        });