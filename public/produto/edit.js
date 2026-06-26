const editId = localStorage.getItem('edit_produto_id');
        if(!editId) {
            document.location.href = 'list.html';
        }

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
                allowBlank: false
            });

            var simple = new Ext.FormPanel({
                labelWidth: 75,
                url: '/api/produtos/editar',
                frame:true,
                title: 'Cadastro Produto',
                bodyStyle:'padding:5px 5px 0',
                width: 350,
                defaults: {
                    width: 230
                },
                defaultType: 'textfield',
                items: [{
                    inputType: 'hidden',
                    name: 'id',
                    value: editId
                },{
                    fieldLabel: 'Código',
                    name: 'CODIGO',
                    id: 'cadastro-codigo',
                    allowBlank: false
                },{
                    fieldLabel: 'Descrição',
                    name: 'DESCRICAO',
                    id: 'cadastro-descricao',
                    allowBlank: false
                },{
                    fieldLabel: 'Valor Custo',
                    name: 'VALOR_CUSTO',
                    id: 'cadastro-valor-custo',
                    allowBlank: false
                },{
                    fieldLabel: 'Valor Venda',
                    name: 'VALOR_VENDA',
                    id: 'cadastro-valor-venda',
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
                                Ext.Msg.alert('Aviso', 'Produto atualizado com sucesso!', function() {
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
            simple.render('form');

            // Carrega os combos auxiliares e depois preenche o formulário
            Promise.all([
                fetch('/api/categorias').then(res => res.json()),
                fetch('/api/fornecedores').then(res => res.json()),
                fetch('/api/produtos/' + editId).then(res => res.json())
            ]).then(([cats, forns, prodResult]) => {
                categoriasStore.loadData(cats);
                fornecedoresStore.loadData(forns);

                if (prodResult.success && prodResult.data) {
                    const record = prodResult.data;
                    Ext.getCmp('cadastro-codigo').setValue(record.CODIGO);
                    Ext.getCmp('cadastro-descricao').setValue(record.DESCRICAO);
                    Ext.getCmp('cadastro-valor-custo').setValue(record.VALOR_CUSTO);
                    Ext.getCmp('cadastro-valor-venda').setValue(record.VALOR_VENDA);
                    comboCategorias.setValue(record.CATEGORIA);
                    comboFornecedores.setValue(record.FORNECEDOR);
                    comboAtivo.setValue(record.ATIVO);
                } else {
                    Ext.Msg.alert('Erro', 'Produto não encontrado!', function() {
                        document.location.href = 'list.html';
                    });
                }
            }).catch(err => {
                Ext.Msg.alert('Erro', 'Erro ao carregar dados auxiliares: ' + err);
            });
        });