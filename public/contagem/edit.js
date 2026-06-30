const editId = localStorage.getItem('edit_contagem_id');
        if(!editId) {
            document.location.href = 'list.html';
        }

        Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var lojasStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', id: 'id' }, [{ name: 'id' }, { name: 'nome' }])
            });

            var comboLojas = new Ext.form.ComboBox({
                mode: 'local',
                store: lojasStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Loja',
                displayField:'nome',
                valueField: 'nome',
                name: 'loja',
                id: 'combo-lojas-id',
                width: 150,
                allowBlank: false
            });

            var simple = new Ext.FormPanel({
                labelAlign: 'right',
                frame:true,
                bodyStyle:'padding:5px 5px 0',
                width: 600,
                title: 'Editar Contagem de Estoque',
                url: '/api/contagens/editar',

                items: [{
                    xtype: 'hidden',
                    name: 'id',
                    value: editId
                },{
                    id:'tabela', 
                    layout:'table',
                    layoutConfig: { columns: 2 },
                    items:[{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'datefield',
                            fieldLabel: 'Data',
                            name: 'data',
                            id: 'cnt-data',
                            allowBlank: false
                        }]
                    },{
                        layout: 'form',
                        items: [ comboLojas ]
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
                            waitMsg: 'Salvando...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Contagem atualizada com sucesso!', function() {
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

            fetch('/api/usuario/lojas?username=' + encodeURIComponent(usuario))
                .then(res => res.json())
                .then(data => {
                    lojasStore.loadData(data);
                    return fetch('/api/contagens/' + editId);
                })
                .then(res => res.json())
                .then(record => {
                    Ext.getCmp('cnt-data').setValue(record.data);
                    Ext.getCmp('combo-lojas-id').setValue(record.lojaNome);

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