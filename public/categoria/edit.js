const editId = localStorage.getItem('edit_categoria_id');
        if(!editId) {
            document.location.href = 'list.html';
        }

        Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var simple = new Ext.FormPanel({
                labelWidth: 75,
                url: '/api/categorias/editar',
                frame:true,
                title: 'Cadastro Categoria',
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
                    fieldLabel: 'Nome',
                    name: 'nome',
                    id: 'categoria-nome',
                    allowBlank:false
                }],

                buttons: [{
                    text: 'Salvar',
                    handler: function() {
                        simple.getForm().submit({
                            method: 'POST',
                            waitTitle: 'Salvando',
                            waitMsg: 'Salvando alterações...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Categoria atualizada com sucesso!', function() {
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

            // Carrega os dados da categoria selecionada buscando na API
            fetch('/api/categorias')
                .then(res => res.json())
                .then(data => {
                    const record = data.results.find(item => item.ID === editId);
                    if(record) {
                        Ext.getCmp('categoria-nome').setValue(record.NOME);
                    } else {
                        Ext.Msg.alert('Erro', 'Categoria não encontrada!', function() {
                            document.location.href = 'list.html';
                        });
                    }
                })
                .catch(err => {
                    Ext.Msg.alert('Erro', 'Erro ao buscar categoria: ' + err);
                });
        });