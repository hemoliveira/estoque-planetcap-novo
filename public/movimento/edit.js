const editId = localStorage.getItem('edit_movimento_id');
        if(!editId) {
            document.location.href = 'list.html';
        }

        Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var lojasStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', id: 'ID' }, [{ name: 'ID' }, { name: 'NOME' }])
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
                id: 'combo-lojas-id',
                width: 150,
                allowBlank: false
            });

            var simple = new Ext.FormPanel({
                labelAlign: 'right',
                frame:true,
                bodyStyle:'padding:5px 5px 0',
                width: 700,
                labelWidth: 150,
                title: 'Editar Movimento',
                url: '/api/movimentacoes/editar',

                items: [{
                    xtype: 'hidden',
                    name: 'id',
                    value: editId
                },{
                    layout:'table',
                    layoutConfig: { columns: 2 }, 
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'datefield',
                            fieldLabel: 'Data Movimento',
                            name: 'DATA',
                            id: 'mov-data',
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
                            name: 'MOVIMENTO_TOTAL',
                            id: 'mov-total'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Planos - R$',
                            name: 'PLANOS',
                            id: 'mov-planos'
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
                            name: 'CRIACOES',
                            id: 'mov-criacoes'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Acessórios - R$',
                            name: 'ACESSORIOS',
                            id: 'mov-acessorios'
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
                            name: 'COSTURAS',
                            id: 'mov-costuras'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Moda Praia - R$',
                            name: 'MODA_PRAIA',
                            id: 'mov-modapraia'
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
                            name: 'VISA_CREDITO',
                            id: 'mov-visa-c'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'VISA Débito - R$',
                            name: 'VISA_DEBITO',
                            id: 'mov-visa-d'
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
                            name: 'MASTER_CREDITO',
                            id: 'mov-master-c'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'MASTER Débito - R$',
                            name: 'MASTER_DEBITO',
                            id: 'mov-master-d'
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
                            name: 'AMEX_CREDITO',
                            id: 'mov-amex-c'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'HIPERCARD Crédito - R$',
                            name: 'HIPERCARD_CREDITO',
                            id: 'mov-hiper-c'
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
                            name: 'DEPOSITO_DINHEIRO',
                            id: 'mov-dep-din'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Cheque p/Depósito - R$',
                            name: 'DEPOSITO_CHEQUE',
                            id: 'mov-dep-chq'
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
                            name: 'QTDE_BONES_BORDADOS',
                            id: 'mov-bones-b'
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Qtde Bonés Lisos',
                            name: 'QTDE_BONES_LISOS',
                            id: 'mov-bones-l'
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
                            name: 'DESPESAS',
                            id: 'mov-desp'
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
                            name: 'OBSERVACOES',
                            id: 'mov-obs'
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
                            waitMsg: 'Salvando alterações...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Movimento atualizado com sucesso!', function() {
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

            simple.render('editForm');

            // Carregar dados
            fetch('/api/usuario/lojas?username=' + encodeURIComponent(usuario))
                .then(res => res.json())
                .then(data => {
                    lojasStore.loadData(data);
                    return fetch('/api/movimentacoes/' + editId);
                })
                .then(res => res.json())
                .then(record => {
                    Ext.getCmp('mov-data').setValue(record.data);
                    Ext.getCmp('combo-lojas-id').setValue(record.lojaNome);
                    Ext.getCmp('mov-total').setValue(record.movimentoTotal);
                    Ext.getCmp('mov-planos').setValue(record.planos);
                    Ext.getCmp('mov-criacoes').setValue(record.criacoes);
                    Ext.getCmp('mov-acessorios').setValue(record.acessorios);
                    Ext.getCmp('mov-costuras').setValue(record.costuras);
                    Ext.getCmp('mov-modapraia').setValue(record.modaPraia);
                    Ext.getCmp('mov-visa-c').setValue(record.visaCredito);
                    Ext.getCmp('mov-visa-d').setValue(record.visaDebito);
                    Ext.getCmp('mov-master-c').setValue(record.masterCredito);
                    Ext.getCmp('mov-master-d').setValue(record.masterDebito);
                    Ext.getCmp('mov-amex-c').setValue(record.amexCredito);
                    Ext.getCmp('mov-hiper-c').setValue(record.hipercardCredito);
                    Ext.getCmp('mov-dep-din').setValue(record.depositoDinheiro);
                    Ext.getCmp('mov-dep-chq').setValue(record.depositoCheque);
                    Ext.getCmp('mov-bones-b').setValue(record.qtdeBonesBordados);
                    Ext.getCmp('mov-bones-l').setValue(record.qtdeBonesLisos);
                    Ext.getCmp('mov-desp').setValue(record.despesas);
                    Ext.getCmp('mov-obs').setValue(record.observacoes);

                    if (record.itens && record.itens.length > 0) {
                        record.itens.forEach(it => {
                            simple.add(criarProduto(it.codigo, it.quantidade));
                        });
                    } else {
                        simple.add(criarProduto('', ''));
                    }
                    simple.doLayout();
                })
                .catch(err => {
                    Ext.Msg.alert('Erro', 'Erro ao carregar dados: ' + err);
                });
        });