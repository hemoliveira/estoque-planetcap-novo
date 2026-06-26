Ext.onReady(function(){
            Ext.QuickTips.init();
            Ext.form.Field.prototype.msgTarget = 'side';

            var comboPerfil = new Ext.form.ComboBox({
                mode: 'local',
                store: [['LOJA','LOJA'],['GERENTE','GERENTE'],['SUPERVISOR','SUPERVISOR'],['ADMINISTRADOR','ADMINISTRADOR']],
                typeAhead: true,
                forceSelection: true,
                triggerAction: 'all',
                fieldLabel: 'Perfil',
                name: 'PERFIL',
                value: 'LOJA',
                allowBlank: false
            });

            var lojasStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', id: 'ID' }, [{ name: 'ID' }, { name: 'NOME' }])
            });

            // Carrega lojas disponíveis
            fetch('/api/lojas')
                .then(res => res.json())
                .then(data => {
                    lojasStore.loadData(data);
                });

            var selector = new Ext.ux.ItemSelector({
                name: "LOJAS",
                fieldLabel: "Acesso às Lojas",
                dataFields: ["ID", "NOME"],
                msWidth: 100,
                msHeight: 150,
                valueField: "ID",
                displayField: "NOME",
                imagePath: "/resources/images/",
                toLegend: "Selecionadas",
                fromLegend: "Disponíveis",
                toData: [],
                fromStore: lojasStore
            });

            var simple = new Ext.FormPanel({
                labelWidth: 170,
                labelAlign: 'right',
                url: '/api/usuarios/novo',
                frame:true,
                title: 'Cadastro Usuário',
                bodyStyle:'padding:5px 5px 0',
                width: 450,
                defaults: {
                    width: 230
                },
                defaultType: 'textfield',
                items: [{
                    fieldLabel: 'Usuário',
                    name: 'USERNAME',
                    allowBlank: false
                },{
                    fieldLabel: 'Senha',
                    name: 'PASSWORD',
                    allowBlank: false
                },
                    comboPerfil,
                    selector
                ],

                buttons: [{
                    text: 'Salvar',
                    handler: function() {
                        simple.getForm().submit({
                            method: 'POST',
                            waitTitle: 'Salvando',
                            waitMsg: 'Salvando usuário...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Usuário salvo com sucesso!', function() {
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
            simple.render('userForm');
        });