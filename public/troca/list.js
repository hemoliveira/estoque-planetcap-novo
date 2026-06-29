Ext.onReady(function(){
            var store = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({
                    root: 'results',
                    totalProperty: 'total',
                    id: 'id'
                }, [
                    { name: 'data' },
                    { name: 'loja' },
                    { name: 'codigoOrigem' },
                    { name: 'qtdeOrigem' },
                    { name: 'codigoDestino' },
                    { name: 'qtdeDestino' }
                ])
            });

            var lojasStore = createRemoteComboStore([{ name: 'id' }, { name: 'nome' }]);
            loadRemoteComboStore(lojasStore, '/api/usuario/lojas?username=' + encodeURIComponent(usuario));
            var comboLojas = createRemoteCombo({
                store: lojasStore,
                fieldLabel: 'Loja',
                displayField: 'nome',
                valueField: 'id',
                name: 'LOJA',
                id: 'filtro-loja'
            });

            function carregarTrocas() {
                var lj = Ext.getCmp('filtro-loja').getValue();
                
                var queryParams = [];
                queryParams.push('username=' + encodeURIComponent(usuario));
                addDateRangeQueryParams(queryParams);
                if(lj) {
                    queryParams.push('LOJA=' + encodeURIComponent(lj));
                }

                fetch('/api/trocas?' + queryParams.join('&'))
                    .then(res => res.json())
                    .then(data => {
                        store.loadData(data);
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Falha ao carregar trocas: ' + err);
                    });
            }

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
                        value: defaultStartDate30()
                    }),
                    new Ext.form.DateField({
                        fieldLabel: 'Data Final',
                        name: 'DATA_FINAL',
                        id: 'filtro-df',
                        value: defaultEndDate30()
                    }),
                    comboLojas
                ],
                buttons: [{
                    text: 'Buscar',
                    handler: function() {
                        carregarTrocas();
                    }
                },{
                    text: 'Cancelar',
                    handler: function() {
                        document.location.href = '../index.html';
                    }
                }]
            });
            simple.render('filtro');
            
            var selRecordStore = null;

            var grid = new Ext.grid.GridPanel({
                el:'lista',
                width:900,
                height:600,
                title:'Trocas',
                store: store,
                loadMask: true,
                layout: 'fit',

                tbar: [new Ext.Toolbar.Button({
                    text: 'Adicionar',
                    handler: function(){
                        document.location.href = 'new.html';
                    }
                }), new Ext.Toolbar.Button({
                    text: 'Editar',
                    handler: function(){
                        if(!selRecordStore) {
                            Ext.Msg.alert('Aviso', 'Selecione um registro primeiro.');
                            return;
                        }
                        localStorage.setItem('edit_troca_id', selRecordStore.id);
                        document.location.href = 'edit.html';
                    }
                }), new Ext.Toolbar.Button({
                    text: 'Remover',
                    handler: function(){
                        if(!selRecordStore) {
                            Ext.Msg.alert('Aviso', 'Selecione um registro primeiro.');
                            return;
                        }
                        Ext.MessageBox.confirm('Confirmação', 'Você tem certeza que quer remover o registro?', remover);
                    }
                })],

                sm: new Ext.grid.RowSelectionModel({
                    singleSelect: true,
                    listeners: {
                        rowselect: function(smObj, rowIndex, record) {
                            selRecordStore = record;
                        }
                    }
                }),

                columns:[{
                    header: "Data",
                    dataIndex: 'data',
                    width: 100,
                    sortable: true
                },{
                    header: "Loja",
                    dataIndex: 'loja',
                    width: 150,
                    sortable: true
                },{
                    header: "Código Entrou",
                    dataIndex: 'codigoOrigem',
                    width: 120,
                    sortable: true
                },{
                    header: "Qtde Entrou",
                    dataIndex: 'qtdeOrigem',
                    width: 80,
                    sortable: true
                },{
                    header: "Código Saiu",
                    dataIndex: 'codigoDestino',
                    width: 120,
                    sortable: true
                },{
                    header: "Qtde Saiu",
                    dataIndex: 'qtdeDestino',
                    width: 80,
                    sortable: true
                }]
            });

            grid.render();
            carregarTrocas();

            function remover(btn){
                if('yes' == btn && selRecordStore){
                    fetch('/api/trocas/deletar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: selRecordStore.id })
                    })
                    .then(res => res.json())
                    .then(result => {
                        if (result.success) {
                            Ext.Msg.alert('Aviso', 'Troca removida com sucesso!', function() {
                                carregarTrocas();
                            });
                        } else {
                            Ext.Msg.alert('Erro', 'Erro ao deletar: ' + result.errors.reason);
                        }
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Erro de comunicação: ' + err);
                    });
                }
            }        
        });