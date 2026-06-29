Ext.onReady(function(){
            var store = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({
                    root: 'results',
                    totalProperty: 'total',
                    id: 'id'
                }, [
                    { name: 'username' },
                    { name: 'perfil' }
                ])
            });

            function carregarUsuarios(filtroNome = '') {
                fetch('/api/usuarios')
                    .then(res => res.json())
                    .then(data => {
                        if (filtroNome !== '') {
                            data.results = data.results.filter(item => 
                                item.username.toLowerCase().includes(filtroNome.toLowerCase())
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
                    name: 'nome',
                    id: 'filtro-nome'
                }],
                buttons: [{
                    text: 'Buscar',
                    handler: function() {
                        const filtro = Ext.getCmp('filtro-nome').getValue();
                        carregarUsuarios(filtro);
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
                width:650,
                height:400,
                title:'Usuários',
                store: store,
                viewConfig: {
                    forceFit: true
                },

                tbar: [new Ext.Toolbar.Button({
                    text: 'Adicionar',
                    handler: function(){
                        document.location.href = 'new.html';
                    }
                }), new Ext.Toolbar.Button({
                    text: 'Editar',
                    handler: function(){
                        if(!selRecordStore) {
                            Ext.Msg.alert('Aviso', 'Selecione um usuário primeiro.');
                            return;
                        }
                        localStorage.setItem('edit_usuario_id', selRecordStore.id);
                        document.location.href = 'edit.html';
                    }
                }), new Ext.Toolbar.Button({
                    text: 'Remover',
                    handler: function(){
                        if(!selRecordStore) {
                            Ext.Msg.alert('Aviso', 'Selecione um usuário primeiro.');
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
                    dataIndex: 'username',
                    width: 100,
                    sortable: true
                },{
                    header: "Perfil",
                    dataIndex: 'perfil',
                    width: 100,
                    sortable: true
                }]
            });

            grid.render();
            carregarUsuarios();

            function remover(btn){
                if('yes' == btn && selRecordStore){
                    const id = selRecordStore.id;
                    fetch('/api/usuarios/deletar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: id })
                    })
                    .then(res => res.json())
                    .then(result => {
                        if (result.success) {
                            Ext.Msg.alert('Aviso', 'Usuário removido com sucesso!', function() {
                                carregarUsuarios();
                            });
                        } else {
                            Ext.Msg.alert('Erro', 'Erro ao deletar usuário: ' + (result.errors ? result.errors.reason : 'Erro desconhecido'));
                        }
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Erro ao deletar usuário: ' + err);
                    });
                }
            }        
        });