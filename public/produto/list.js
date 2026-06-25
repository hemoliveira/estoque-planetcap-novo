Ext.onReady(function(){
            var store = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({
                    root: 'results',
                    totalProperty: 'total',
                    id: 'ID'
                }, [
                    { name: 'CODIGO' },
                    { name: 'DESCRICAO' },
                    { name: 'VALOR_CUSTO' },
                    { name: 'VALOR_VENDA' },
                    { name: 'FORNECEDOR' },
                    { name: 'CATEGORIA' },
                    { name: 'ATIVO' }
                ])
            });

            // Stores auxiliares para carregar as opções dos Combos no Filtro
            var categoriasStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'ID' }, [{ name: 'ID' }, { name: 'NOME' }])
            });

            var fornecedoresStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'ID' }, [{ name: 'ID' }, { name: 'NOME' }])
            });

            var comboCategorias = new Ext.form.ComboBox({
                store: categoriasStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Categoria',
                name: 'CATEGORIA',
                id: 'filtro-categoria',
                displayField: 'NOME',
                valueField: 'ID',
                mode: 'local',
                emptyText: 'Selecione...'
            });

            var comboFornecedores = new Ext.form.ComboBox({
                store: fornecedoresStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Fornecedor',
                name: 'FORNECEDOR',
                id: 'filtro-fornecedor',
                displayField: 'NOME',
                valueField: 'ID',
                mode: 'local',
                emptyText: 'Selecione...'
            });

            var comboAtivo = new Ext.form.ComboBox({
                store: [['Sim','Sim'],['Não','Não']],
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Ativo',
                name: 'ATIVO',
                id: 'filtro-ativo',
                mode: 'local',
                emptyText: 'Selecione...'
            });

            function carregarFiltros() {
                fetch('/api/categorias')
                    .then(res => res.json())
                    .then(data => categoriasStore.loadData(data));

                fetch('/api/fornecedores')
                    .then(res => res.json())
                    .then(data => fornecedoresStore.loadData(data));
            }

            function carregarProdutos(codigo = '', descricao = '', categoriaId = '', fornecedorId = '', ativo = '') {
                var queryParams = [];
                if (codigo !== '') queryParams.push('CODIGO=' + encodeURIComponent(codigo));
                if (descricao !== '') queryParams.push('DESCRICAO=' + encodeURIComponent(descricao));
                if (categoriaId !== '') queryParams.push('CATEGORIA_ID=' + encodeURIComponent(categoriaId));
                if (fornecedorId !== '') queryParams.push('FORNECEDOR_ID=' + encodeURIComponent(fornecedorId));
                if (ativo !== '') queryParams.push('ATIVO=' + encodeURIComponent(ativo));

                var url = '/api/produtos' + (queryParams.length ? '?' + queryParams.join('&') : '');
                fetch(url)
                    .then(res => res.json())
                    .then(data => {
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
                    fieldLabel: 'Código',
                    name: 'CODIGO',
                    id: 'filtro-codigo'
                },{
                    fieldLabel: 'Descrição',
                    name: 'DESCRICAO',
                    id: 'filtro-descricao'
                }, 
                    comboCategorias, comboFornecedores, comboAtivo
                ],
                buttons: [{
                    text: 'Buscar',
                    handler: function() {
                        const cod = Ext.getCmp('filtro-codigo').getValue();
                        const desc = Ext.getCmp('filtro-descricao').getValue();
                        const cat = Ext.getCmp('filtro-categoria').getValue();
                        const forn = Ext.getCmp('filtro-fornecedor').getValue();
                        const active = Ext.getCmp('filtro-ativo').getValue();
                        carregarProdutos(cod, desc, cat, forn, active);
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
                title:'Produtos',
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
                            Ext.Msg.alert('Aviso', 'Selecione um produto primeiro.');
                            return;
                        }
                        localStorage.setItem('edit_produto_id', selRecordStore.id);
                        document.location.href = 'edit.html';
                    }
                }), new Ext.Toolbar.Button({
                    text: 'Remover',
                    handler: function(){
                        if(!selRecordStore) {
                            Ext.Msg.alert('Aviso', 'Selecione um produto primeiro.');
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
                    id: 'codigo',
                    header: "Código",
                    dataIndex: 'CODIGO',
                    width: 80,
                    sortable: true
                },{
                    header: "Descrição",
                    dataIndex: 'DESCRICAO',
                    width: 300,
                    sortable: true
                },{
                    header: "Valor Custo",
                    dataIndex: 'VALOR_CUSTO',
                    width: 70,
                    sortable: true
                },{
                    header: "Valor Venda",
                    dataIndex: 'VALOR_VENDA',
                    width: 70,
                    sortable: true
                },{
                    header: "Categoria",
                    dataIndex: 'CATEGORIA',
                    width: 120,
                    sortable: true
                },{
                    header: "Fornecedor",
                    dataIndex: 'FORNECEDOR',
                    width: 120,
                    sortable: true
                },{
                    header: "Ativo",
                    dataIndex: 'ATIVO',
                    width: 50,
                    sortable: true
                }]
            });

            grid.render();
            carregarFiltros();
            carregarProdutos();

            function remover(btn){
                if('yes' == btn && selRecordStore){
                    const id = selRecordStore.id;
                    fetch('/api/produtos/deletar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: id })
                    })
                    .then(res => res.json())
                    .then(result => {
                        if (result.success) {
                            Ext.Msg.alert('Aviso', 'Produto removido com sucesso!', function() {
                                carregarProdutos();
                            });
                        } else {
                            Ext.Msg.alert('Erro', 'Erro ao deletar produto: ' + (result.errors ? result.errors.reason : 'Erro desconhecido'));
                        }
                    })
                    .catch(err => {
                        Ext.Msg.alert('Erro', 'Erro ao deletar produto: ' + err);
                    });
                }
            }        
        });