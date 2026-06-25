Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var simple = new Ext.FormPanel({
                labelWidth: 75,
                url: '/api/fornecedores/novo',
                frame:true,
                title: 'Cadastro Fornecedor',
                bodyStyle:'padding:5px 5px 0',
                width: 350,
                defaults: {
                    width: 230
                },
                defaultType: 'textfield',
                items: [{
                    fieldLabel: 'Nome',
                    name: 'nome',
                    allowBlank:false
                },{
                    fieldLabel: 'Ordem',
                    name: 'ordem',
                    allowBlank:false
                }],

                buttons: [{
                    text: 'Salvar',
                    handler: function() {
                        simple.getForm().submit({
                            method: 'POST',
                            waitTitle: 'Salvando',
                            waitMsg: 'Salvando fornecedor...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Fornecedor salvo com sucesso!', function() {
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
            simple.render('fornecedorForm');
        });