Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var categoriasStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'ID' }, [{ name: 'NOME' }])
            });

            var fornecedoresStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'ID' }, [{ name: 'NOME' }])
            });

            var comboCategorias = new Ext.form.ComboBox({
                store: categoriasStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Categoria',
                name: 'CATEGORIA',
                id: 'cadastro-categoria',
                displayField: 'NOME',
                valueField: 'NOME',
                mode: 'local',
                allowBlank: false,
                emptyText: 'Selecione...'
            });

            var comboFornecedores = new Ext.form.ComboBox({
                store: fornecedoresStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Fornecedor',
                name: 'FORNECEDOR',
                id: 'cadastro-fornecedor',
                displayField: 'NOME',
                valueField: 'NOME',
                mode: 'local',
                allowBlank: false,
                emptyText: 'Selecione...'
            });

            var comboAtivo = new Ext.form.ComboBox({
                store: [['Sim','Sim'],['Não','Não']],
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Ativo',
                name: 'ATIVO',
                id: 'cadastro-ativo',
                mode: 'local',
                allowBlank: false,
                value: 'Sim'
            });

            // Carrega os combos auxiliares
            fetch('/api/categorias')
                .then(res => res.json())
                .then(data => categoriasStore.loadData(data));

            fetch('/api/fornecedores')
                .then(res => res.json())
                .then(data => fornecedoresStore.loadData(data));

            var simple = new Ext.FormPanel({
                labelWidth: 75,
                url: '/api/produtos/novo',
                frame:true,
                title: 'Cadastro Produto',
                bodyStyle:'padding:5px 5px 0',
                width: 350,
                defaults: {
                    width: 230
                },
                defaultType: 'textfield',
                items: [{
                    fieldLabel: 'Código',
                    name: 'CODIGO',
                    allowBlank: false
                },{
                    fieldLabel: 'Descrição',
                    name: 'DESCRICAO',
                    allowBlank: false
                },{
                    fieldLabel: 'Valor Custo',
                    name: 'VALOR_CUSTO',
                    allowBlank: false
                },{
                    fieldLabel: 'Valor Venda',
                    name: 'VALOR_VENDA',
                    allowBlank: false
                }, 
                    comboCategorias, comboFornecedores, comboAtivo
                ],

                buttons: [{
                    text: 'Salvar',
                    handler: function() {
                        simple.getForm().submit({
                            method: 'POST',
                            waitTitle: 'Salvando',
                            waitMsg: 'Salvando produto...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Produto salvo com sucesso!', function() {
                                    document.location.href = 'list.html';
                                });
                            },
                            failure: function(form, action) {
                                if(action.failureType == 'server'){
                                    var obj = Ext.util.JSON.decode(action.response.responseText);
                                    Ext.Msg.alert('Erro', obj.errors.reason);
                                } else {
                                    Ext.Msg.alert('Erro', 'Servidor inacessível: ' + action.response.responseText);
                                }
                            }
                        });
                    }
                },{
                    text: 'Cancelar',
                    handler: function() {
                        document.location.href = 'list.html';
                    }
                }]
            });
            simple.render('newForm');
        });