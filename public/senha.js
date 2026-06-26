Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var simple = new Ext.FormPanel({
                labelWidth: 125,
                url: '/api/usuarios/alterar-senha',
                frame:true,
                title: 'Alterar Senha',
                bodyStyle:'padding:5px 5px 0',
                width: 350,
                defaults: {
                    width: 180
                },
                defaultType: 'textfield',
                items: [{
                    xtype: 'hidden',
                    name: 'username',
                    value: usuario
                },{
                    fieldLabel: 'Senha Atual',
                    name: 'currentPassword',
                    inputType: 'password',
                    allowBlank: false
                },{
                    fieldLabel: 'Nova Senha',
                    name: 'newPassword',
                    inputType: 'password',
                    allowBlank: false
                }],

                buttons: [{
                    text: 'Salvar',
                    handler: function() {
                        simple.getForm().submit({
                            method: 'POST',
                            waitTitle: 'Alterando',
                            waitMsg: 'Salvando nova senha...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Senha alterada com sucesso!', function() {
                                    document.location.href = '/index.html';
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
                        document.location.href = '/index.html';
                    }
                }]
            });
            simple.render('form');
        });