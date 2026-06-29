Ext.onReady(function() {
    Ext.QuickTips.init();
    Ext.form.Field.prototype.msgTarget = 'side';

    const categoriasStore = new Ext.data.Store({
        proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
        reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'id' }, [{ name: 'nome' }])
    });

    const fornecedoresStore = new Ext.data.Store({
        proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
        reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'id' }, [{ name: 'nome' }])
    });

    const comboCategorias = new Ext.form.ComboBox({
        store: categoriasStore,
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: 'Categoria',
        name: 'categoria',
        id: 'cadastro-categoria',
        displayField: 'nome',
        valueField: 'nome',
        mode: 'local',
        allowBlank: false,
        emptyText: 'Selecione...'
    });

    const comboFornecedores = new Ext.form.ComboBox({
        store: fornecedoresStore,
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: 'Fornecedor',
        name: 'fornecedor',
        id: 'cadastro-fornecedor',
        displayField: 'nome',
        valueField: 'nome',
        mode: 'local',
        allowBlank: false,
        emptyText: 'Selecione...'
    });

    const comboAtivo = new Ext.form.ComboBox({
        store: [['Sim', 'Sim'], ['Não', 'Não']],
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: 'Ativo',
        name: 'ativo',
        id: 'cadastro-ativo',
        mode: 'local',
        allowBlank: false,
        value: 'Sim'
    });

    // Carrega os combos auxiliares
    fetch('/api/categorias')
        .then(res => res.json())
        .then(data => categoriasStore.loadData(data));

    fetch('/api/fornecedores')
        .then(res => res.json())
        .then(data => fornecedoresStore.loadData(data));

    const simple = new Ext.FormPanel({
        labelWidth: 75,
        url: '/api/produtos/novo',
        frame: true,
        title: 'Cadastro Produto',
        bodyStyle: 'padding:5px 5px 0',
        width: 350,
        defaults: {
            width: 230
        },
        defaultType: 'textfield',
        items: [{
            fieldLabel: 'Código',
            name: 'codigo',
            allowBlank: false
        }, {
            fieldLabel: 'Descrição',
            name: 'descricao',
            allowBlank: false
        }, {
            fieldLabel: 'Valor Custo',
            name: 'valorCusto',
            allowBlank: false
        }, {
            fieldLabel: 'Valor Venda',
            name: 'valorVenda',
            allowBlank: false
        }, 
            comboCategorias, comboFornecedores, comboAtivo
        ],

        buttons: [{
            text: 'Salvar',
            handler: function() {
                simple.getForm().submit({
                    method: 'POST',
                    waitTitle: 'Salvando',
                    waitMsg: 'Salvando produto...',
                    success: function() {
                        Ext.Msg.alert('Aviso', 'Produto saved com sucesso!', function() {
                            document.location.href = 'list.html';
                        });
                    },
                    failure: function(form, action) {
                        if (action.failureType === 'server') {
                            const obj = Ext.util.JSON.decode(action.response.responseText);
                            Ext.Msg.alert('Erro', obj.errors.reason);
                        } else {
                            Ext.Msg.alert('Erro', 'Servidor inacessível: ' + action.response.responseText);
                        }
                    }
                });
            }
        }, {
            text: 'Cancelar',
            handler: function() {
                document.location.href = 'list.html';
            }
        }]
    });
    simple.render('newForm');
});