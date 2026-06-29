const editId = localStorage.getItem('edit_usuario_id');
        if(!editId) {
            document.location.href = 'list.html';
        }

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
                name: 'perfil',
                id: 'cadastro-perfil',
                allowBlank: false
            });

            var lojasStore = new Ext.data.Store({
                proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
                reader: new Ext.data.JsonReader({ root: 'results', id: 'id' }, [{ name: 'id' }, { name: 'nome' }])
            });

            var selector = new Ext.ux.ItemSelector({
                name: "lojas",
                fieldLabel: "Acesso às Lojas",
                dataFields: ["id", "nome"],
                msWidth: 100,
                msHeight: 150,
                valueField: "id",
                displayField: "nome",
                imagePath: "/resources/images/",
                toLegend: "Selecionadas",
                fromLegend: "Disponíveis",
                toData: [],
                fromStore: lojasStore
            });

            function aplicarLojasSelecionadas(ids) {
                const idsSelecionados = (ids || []).map(String);
                const selecionadas = [];

                idsSelecionados.forEach(id => {
                    lojasStore.each(record => {
                        if (String(record.get('id')) === id) {
                            selecionadas.push(record);
                            return false;
                        }
                    });
                });

                selecionadas.forEach(record => {
                    lojasStore.remove(record);
                    selector.toStore.add(record);
                });
                selector.valueChanged(selector.toStore);
            }

            var simple = new Ext.FormPanel({
                labelWidth: 170,
                labelAlign: 'right',
                url: '/api/usuarios/editar',
                frame:true,
                title: 'Cadastro Usuário',
                bodyStyle:'padding:5px 5px 0',
                width: 450,
                defaults: {
                    width: 230
                },
                defaultType: 'textfield',
                items: [{
                    inputType: 'hidden',
                    name: 'id',
                    value: editId
                },{
                    fieldLabel: 'Usuário',
                    name: 'username',
                    id: 'cadastro-username',
                    allowBlank: false
                },{
                    fieldLabel: 'Senha',
                    name: 'password',
                    id: 'cadastro-password',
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
                            params: {
                                lojas: selector.getValue()
                            },
                            waitTitle: 'Salvando',
                            waitMsg: 'Salvando usuário...',
                            success: function() {
                                Ext.Msg.alert('Aviso', 'Usuário atualizado com sucesso!', function() {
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

            // Carrega lojas e dados do usuário
            Promise.all([
                fetch('/api/lojas').then(res => res.json()),
                fetch('/api/usuarios').then(res => res.json())
            ]).then(([lojasData, usuariosData]) => {
                lojasStore.loadData(lojasData);

                const record = usuariosData.results.find(item => item.id === editId);
                if(record) {
                    Ext.getCmp('cadastro-username').setValue(record.username);
                    Ext.getCmp('cadastro-password').setValue(record.password || '');
                    comboPerfil.setValue(record.perfil);

                    // Carrega as lojas que este usuário possui permissão de acesso
                    if (record.lojas && record.lojas.length > 0) {
                        aplicarLojasSelecionadas(record.lojas);
                    }
                } else {
                    Ext.Msg.alert('Erro', 'Usuário não encontrado!', function() {
                        document.location.href = 'list.html';
                    });
                }
            }).catch(err => {
                Ext.Msg.alert('Erro', 'Erro ao obter dados: ' + err);
            });
        });
