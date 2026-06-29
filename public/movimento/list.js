Ext.onReady(function(){
            var store = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({
                    root: 'results',
                    totalProperty: 'total',
                    id: 'id'
                }, [
                    { name: 'data' },
                    { name: 'loja' }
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

            function carregarMovimentos() {
                var lj = Ext.getCmp('filtro-loja').getValue();
                
                var queryParams = [];
                queryParams.push('username=' + encodeURIComponent(usuario));
                addDateRangeQueryParams(queryParams);
                if(lj) {
                    queryParams.push('LOJA=' + encodeURIComponent(lj));
                }

                const url = '/api/movimentacoes?' + queryParams.join('&');
                fetch(url)
                    .then(res => res.json())
                    .then(data => {
                        store.loadData(data);
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Falha ao carregar movimentos: ' + err);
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
                        carregarMovimentos();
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
                title:'Movimentos',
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
                             Ext.Msg.alert('Aviso', 'Selecione um movimento primeiro.');
                             return;
                        }
                        localStorage.setItem('edit_movimento_id', selRecordStore.id);
                        document.location.href = 'edit.html';
                    }
                }), new Ext.Toolbar.Button({
                    text: 'Remover',
                    handler: function(){
                        if(!selRecordStore) {
                            Ext.Msg.alert('Aviso', 'Selecione um movimento primeiro.');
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
                    id: 'data',
                    header: "Data Movimento",
                    dataIndex: 'data',
                    width: 150,
                    sortable: true
                },{
                    header: "Loja",
                    dataIndex: 'loja',
                    width: 250,
                    sortable: true
                }]
            });

            grid.render();
            carregarMovimentos();

            function remover(btn){
                if('yes' == btn && selRecordStore){
                    fetch('/api/movimentacoes/deletar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: selRecordStore.id })
                    })
                    .then(res => res.json())
                    .then(result => {
                        if (result.success) {
                            Ext.Msg.alert('Aviso', 'Movimento removido com sucesso!', function() {
                                carregarMovimentos();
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