const editId = localStorage.getItem('edit_fornecedor_id');
        if(!editId) {
            document.location.href = 'list.html';
        }

        Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var simple = new Ext.FormPanel({
                labelWidth: 75,
                url: '/api/fornecedores/editar',
                frame:true,
                title: 'Cadastro Fornecedor',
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
                    id: 'fornecedor-nome',
                    allowBlank:false
                },{
                    fieldLabel: 'Ordem',
                    name: 'ordem',
                    id: 'fornecedor-ordem',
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
                                Ext.Msg.alert('Aviso', 'Fornecedor atualizado com sucesso!', function() {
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

            // Carrega os dados do fornecedor selecionado buscando na API
            fetch('/api/fornecedores')
                .then(res => res.json())
                .then(data => {
                    const record = data.results.find(item => item.ID === editId);
                    if(record) {
                        Ext.getCmp('fornecedor-nome').setValue(record.NOME);
                        Ext.getCmp('fornecedor-ordem').setValue(record.ORDEM);
                    } else {
                        Ext.Msg.alert('Erro', 'Fornecedor não encontrado!', function() {
                            document.location.href = 'list.html';
                        });
                    }
                })
                .catch(err => {
                    Ext.Msg.alert('Erro', 'Erro ao buscar fornecedor: ' + err);
                });
        });