Ext.onReady(function(){
            var data = { total: 0, results: [] };
            var store = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy(data),
                reader: new Ext.data.JsonReader({
                    root: 'results',
                    totalProperty: 'total',
                    id: 'ID'
                }, [
                    { name: 'NOME' },
                    { name: 'ORDEM' }
                ])
            });

            function carregarFornecedores(filtroNome = '') {
                fetch('/api/fornecedores')
                    .then(res => res.json())
                    .then(data => {
                        if (filtroNome !== '') {
                            data.results = data.results.filter(item => 
                                item.NOME.toLowerCase().includes(filtroNome.toLowerCase())
                            );
                            data.total = data.results.length;
                        }
                        store.loadData(data);
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Falha ao carregar dados da API: ' + err);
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
                defaultType: 'textfield',
                items: [{
                    inputType: 'hidden',
                    id: 'id',
                    name: 'id'
                },{
                    fieldLabel: 'Nome',
                    name: 'NOME',
                    id: 'filtro-nome'
                }],
                buttons: [{
                    text: 'Buscar',
                    handler: function() {
                        const filtro = Ext.getCmp('filtro-nome').getValue();
                        carregarFornecedores(filtro);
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
                width:600,
                height:600,
                title:'Fornecedores',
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
                            Ext.Msg.alert('Aviso', 'Selecione um fornecedor primeiro.');
                            return;
                        }
                        localStorage.setItem('edit_fornecedor_id', selRecordStore.id);
                        document.location.href = 'edit.html';
                    }
                }), new Ext.Toolbar.Button({
                    text: 'Remover',
                    handler: function(){
                        if(!selRecordStore) {
                            Ext.Msg.alert('Aviso', 'Selecione um fornecedor primeiro.');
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
                    id: 'nome',
                    header: "Nome",
                    dataIndex: 'NOME',
                    width: 200,
                    sortable: true
                },{
                    header: "Ordem",
                    dataIndex: 'ORDEM',
                    width: 200,
                    sortable: true
                }]
            });

            grid.render();
            carregarFornecedores();

            function remover(btn){
                if('yes' == btn && selRecordStore){
                    const id = selRecordStore.id;
                    fetch('/api/fornecedores/deletar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: id })
                    })
                    .then(res => res.json())
                    .then(result => {
                        if (result.success) {
                            Ext.Msg.alert('Aviso', 'Fornecedor removido com sucesso!', function() {
                                carregarFornecedores();
                            });
                        } else {
                            Ext.Msg.alert('Erro', 'Erro ao deletar fornecedor: ' + (result.errors ? result.errors.reason : 'Erro desconhecido'));
                        }
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Erro ao deletar fornecedor: ' + err);
                    });
                }
            }        
        });