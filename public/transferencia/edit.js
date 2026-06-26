const editId = localStorage.getItem('edit_transferencia_id');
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

            var comboLojaOrigem = new Ext.form.ComboBox({
                mode: 'local',
                store: lojasStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Loja Origem',
                displayField:'NOME',
                valueField: 'NOME',
                name: 'LOJA_ORIGEM',
                id: 'combo-origem-id',
                width: 150,
                allowBlank: false
            });

            var comboLojaDestino = new Ext.form.ComboBox({
                mode: 'local',
                store: lojasStore,
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Loja Destino',
                displayField:'NOME',
                valueField: 'NOME',
                name: 'LOJA_DESTINO',
                id: 'combo-destino-id',
                width: 150,
                allowBlank: false
            });

            var simple = new Ext.FormPanel({
                labelAlign: 'right',
                frame:true,
                bodyStyle:'padding:5px 5px 0',
                width: 600,
                title: 'Editar Transferência',
                url: '/api/transferencias/editar',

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
                            name: 'DATA',
                            id: 'trn-data',
                            allowBlank: false
                        }]
                    },{
                        layout: 'form',
                        items: []
                    },{
                        layout: 'form',
                        items: [ comboLojaOrigem ]
                    },{
                        layout: 'form',
                        items: [ comboLojaDestino ]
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
                                Ext.Msg.alert('Aviso', 'Transferência atualizada com sucesso!', function() {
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
                    return fetch('/api/transferencias/' + editId);
                })
                .then(res => res.json())
                .then(record => {
                    Ext.getCmp('trn-data').setValue(record.data);
                    Ext.getCmp('combo-origem-id').setValue(record.lojaOrigemNome);
                    Ext.getCmp('combo-destino-id').setValue(record.lojaDestinoNome);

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