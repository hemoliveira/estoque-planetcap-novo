const editId = localStorage.getItem('edit_troca_id');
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
                width: 600,
                title: 'Editar Troca de Produto',
                url: '/api/trocas/editar',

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
                            id: 'troca-data',
                            allowBlank: false
                        }]
                    },{
                        layout: 'form',
                        items: [ comboLojas ]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Código Entrou',
                            name: 'CODIGO_ORIGEM',
                            id: 'troca-codigo-entrou',
                            allowBlank: false
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Qtde Entrou',
                            name: 'QTDE_ORIGEM',
                            id: 'troca-qtde-entrou',
                            allowBlank: false
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Código Saiu',
                            name: 'CODIGO_DESTINO',
                            id: 'troca-codigo-saiu',
                            allowBlank: false
                        }]
                    },{
                        layout: 'form',
                        items: [{
                            width: 150,
                            xtype:'textfield',
                            fieldLabel: 'Qtde Saiu',
                            name: 'QTDE_DESTINO',
                            id: 'troca-qtde-saiu',
                            allowBlank: false
                        }]
                    }]
                },{
                    xtype: 'hidden',
                    name: 'username',
                    value: usuario
                }],
                
                buttons: [{
                    text: 'Salvar',
                    handler: function() {
                        simple.getForm().submit({
                            method: 'POST',
                            waitTitle: 'Salvando',
                            waitMsg: 'Salvando alterações...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Troca atualizada com sucesso!', function() {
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

            simple.render('editForm');

            fetch('/api/usuario/lojas?username=' + encodeURIComponent(usuario))
                .then(res => res.json())
                .then(data => {
                    lojasStore.loadData(data);
                    return fetch('/api/trocas/' + editId);
                })
                .then(res => res.json())
                .then(record => {
                    Ext.getCmp('troca-data').setValue(record.data);
                    Ext.getCmp('combo-lojas-id').setValue(record.lojaNome);
                    Ext.getCmp('troca-codigo-entrou').setValue(record.CODIGO_ORIGEM);
                    Ext.getCmp('troca-qtde-entrou').setValue(record.quantidadeEntrada);
                    Ext.getCmp('troca-codigo-saiu').setValue(record.CODIGO_DESTINO);
                    Ext.getCmp('troca-qtde-saiu').setValue(record.quantidadeSaida);
                })
                .catch(err => {
                    Ext.Msg.alert('Erro', 'Erro ao carregar dados: ' + err);
                });
        });