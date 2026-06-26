Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var lojasStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', id: 'ID' }, [{ name: 'ID' }, { name: 'NOME' }])
            });

            fetch('/api/usuario/lojas?username=' + encodeURIComponent(usuario))
                .then(res => res.json())
                .then(data => {
                    lojasStore.loadData(data);
                });

            var comboLojas = new Ext.form.ComboBox({
                mode: 'local',
                store: lojasStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Loja',
                displayField:'NOME',
                valueField: 'NOME',
                name: 'LOJA',
                width: 150,
                allowBlank: false
            });

            var simple = new Ext.FormPanel({
                labelAlign: 'right',
                frame:true,
                bodyStyle:'padding:5px 5px 0',
                width: 700,
                labelWidth: 150,
                title: 'Cadastro Movimento',
                url: '/api/movimentacoes/nova',

                items: [{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'datefield',
                            fieldLabel: 'Data Movimento',
                            name: 'DATA',
                            allowBlank: false
                        }]
                    },{
                        layout: 'form',
                        items: [comboLojas]
                    }]
               },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Movimento TOTAL - R$',
                            name: 'MOVIMENTO_TOTAL'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Planos - R$',
                            name: 'PLANOS'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Criações - R$',
                            name: 'CRIACOES'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Acessórios - R$',
                            name: 'ACESSORIOS'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Costuras - R$',
                            name: 'COSTURAS'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Moda Praia - R$',
                            name: 'MODA_PRAIA'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'VISA Crédito - R$',
                            name: 'VISA_CREDITO'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'VISA Débito - R$',
                            name: 'VISA_DEBITO'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'MASTER Crédito - R$',
                            name: 'MASTER_CREDITO'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'MASTER Débito - R$',
                            name: 'MASTER_DEBITO'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'AMEX Crédito - R$',
                            name: 'AMEX_CREDITO'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'HIPERCARD Crédito - R$',
                            name: 'HIPERCARD_CREDITO'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Dinheiro p/Depósito - R$',
                            name: 'DEPOSITO_DINHEIRO'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Cheque p/Depósito - R$',
                            name: 'DEPOSITO_CHEQUE'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Qtde Bonés Bordados',
                            name: 'QTDE_BONES_BORDADOS'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Qtde Bonés Lisos',
                            name: 'QTDE_BONES_LISOS'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 1 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 455,
                            xtype:'textarea',
                            fieldLabel: 'Despesas',
                            name: 'DESPESAS'
                        }]
                    }]
                },{
                    layout:'table',
                    layoutConfig: { columns: 1 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 455,
                            xtype:'textarea',
                            fieldLabel: 'Observações',
                            name: 'OBSERVACOES'
                        }]
                    }]
                },{
                    xtype: 'hidden',
                    name: 'username',
                    value: usuario
                }],
                
                buttons: [{
                    text: 'Adicionar Produto',
                    handler: function() {
                        simple.add(criarProduto('', ''));
                        simple.doLayout();
                    }
                },{
                    text: 'Salvar',
                    handler: function() {
                        simple.getForm().submit({
                            method: 'POST',
                            waitTitle: 'Salvando',
                            waitMsg: 'Salvando movimento...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Movimento salvo com sucesso!', function() {
                                    document.location.href = 'list.html';
                                });
                            },
                            failure: function(form, action) {
                                if(action.failureType == 'server'){
                                    var obj = Ext.util.JSON.decode(action.response.responseText);
                                    Ext.Msg.alert('Erro', obj.errors.reason);
                                } else {
                                    Ext.Msg.alert('Erro', 'Erro de comunicação: ' + action.response.responseText);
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

            function criarProduto(codigo, quantidade) {
                var table = new Ext.Panel({
                    layout:'table',
                    layoutConfig: { columns: 3 },
                    items: [{
                        labelWidth: 150,
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Código Produto',
                            name: 'codigo',
                            value: codigo,
                            allowBlank: false
                        }]
                    },{
                        labelWidth: 150,
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Quantidade',
                            name: 'quantidade',
                            value: quantidade,
                            allowBlank: false
                        }]
                    },{ 
                        layout: 'form',
                        items:[ 
                            new Ext.Button({
                                text: 'Remover',
                                handler: function() {
                                    simple.remove(table);
                                    simple.doLayout();
                                }
                            })
                        ]
                    }]
                });
                return table;
            }

            simple.render('newForm');
            // Adiciona um produto inicial
            simple.add(criarProduto('', ''));
            simple.doLayout();
        });