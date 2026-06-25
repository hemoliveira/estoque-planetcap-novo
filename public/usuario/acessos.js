Ext.onReady(function () {
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            // Store para carregar o histórico de acessos
            var store = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({
                    root: 'results',
                    totalProperty: 'total',
                    id: 'ID'
                }, [
                    { name: 'USERNAME' },
                    { name: 'DATA' },
                    { name: 'SISTEMA' },
                    { name: 'IP' }
                ])
            });

            // Formatação de data padrão DD/MM/YYYY HH:mm:ss
            function formatarData(dataStr) {
                if (!dataStr) return "";
                // Se for ISO ou formato yyyy-mm-dd
                const tIdx = dataStr.indexOf("T");
                let datePart = tIdx !== -1 ? dataStr.substring(0, tIdx) : dataStr.split(" ")[0];
                let timePart = tIdx !== -1 ? dataStr.substring(tIdx + 1, tIdx + 9) : (dataStr.split(" ")[1] || "00:00:00");

                const dateParts = datePart.split("-");
                if (dateParts.length === 3) {
                    return `${dateParts[2]}/${dateParts[1]}/${dateParts[0]} - ${timePart}`;
                }
                return dataStr;
            }

            function carregarAcessos(dataInicial = '', dataFinal = '') {
                let url = '/api/usuarios/acessos';
                let params = [];
                if (dataInicial) params.push('DATA_INICIAL=' + encodeURIComponent(dataInicial));
                if (dataFinal) params.push('DATA_FINAL=' + encodeURIComponent(dataFinal));
                if (params.length > 0) {
                    url += '?' + params.join('&');
                }

                fetch(url)
                    .then(res => res.json())
                    .then(data => {
                        // Formatar as datas no array
                        const formated = data.results.map(item => {
                            return {
                                ...item,
                                DATA: formatarData(item.DATA)
                            };
                        });
                        store.loadData({ total: formated.length, results: formated });
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Falha ao carregar acessos: ' + err);
                    });
            }

            var simple = new Ext.FormPanel({
                labelWidth: 75,
                frame: true,
                title: 'Filtro',
                bodyStyle: 'padding:5px 5px 0',
                width: 350,
                defaults: {
                    width: 230
                },
                items: [
                    new Ext.form.DateField({
                        fieldLabel: 'Data Inicial',
                        name: 'DATA_INICIAL',
                        id: 'filtro-data-inicial',
                        format: 'd/m/Y',
                        value: defaultStartDate30()
                    }),
                    new Ext.form.DateField({
                        fieldLabel: 'Data Final',
                        name: 'DATA_FINAL',
                        id: 'filtro-data-final',
                        format: 'd/m/Y',
                        value: defaultEndDate30()
                    })
                ],
                buttons: [{
                    text: 'Buscar',
                    handler: function () {
                        const periodo = getDateRangePayload('filtro-data-inicial', 'filtro-data-final');
                        carregarAcessos(periodo.DATA_INICIAL, periodo.DATA_FINAL);
                    }
                }, {
                    text: 'Cancelar',
                    handler: function () {
                        document.location.href = '../index.html';
                    }
                }]
            });
            simple.render('filtro');

            var grid = new Ext.grid.GridPanel({
                el: 'lista',
                width: 900,
                height: 600,
                title: 'Histórico de Acessos',
                store: store,
                viewConfig: {
                    forceFit: true
                },
                columns: [{
                    header: "Usuário",
                    dataIndex: 'USERNAME',
                    width: 150,
                    sortable: true
                }, {
                    header: "Data",
                    dataIndex: 'DATA',
                    width: 200,
                    sortable: true
                }, {
                    header: "Sistema",
                    dataIndex: 'SISTEMA',
                    width: 150,
                    sortable: true
                }, {
                    header: "IP",
                    dataIndex: 'IP',
                    width: 150,
                    sortable: true
                }]
            });

            grid.render();
            // Carrega com o período padrão dos últimos 30 dias.
            const periodo = getDateRangePayload('filtro-data-inicial', 'filtro-data-final');
            carregarAcessos(periodo.DATA_INICIAL, periodo.DATA_FINAL);
        });