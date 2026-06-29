const editId = localStorage.getItem('edit_produto_id');
if (!editId) {
    document.location.href = 'list.html';
}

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
        allowBlank: false
    });

    const simple = new Ext.FormPanel({
        labelWidth: 75,
        url: '/api/produtos/editar',
        frame: true,
        title: 'Cadastro Produto',
        bodyStyle: 'padding:5px 5px 0',
        width: 350,
        defaults: {
            width: 230
        },
        defaultType: 'textfield',
        items: [{
            inputType: 'hidden',
            name: 'id',
            value: editId
        }, {
            fieldLabel: 'Código',
            name: 'codigo',
            id: 'cadastro-codigo',
            allowBlank: false
        }, {
            fieldLabel: 'Descrição',
            name: 'descricao',
            id: 'cadastro-descricao',
            allowBlank: false
        }, {
            fieldLabel: 'Valor Custo',
            name: 'valorCusto',
            id: 'cadastro-valor-custo',
            allowBlank: false
        }, {
            fieldLabel: 'Valor Venda',
            name: 'valorVenda',
            id: 'cadastro-valor-venda',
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
                        Ext.Msg.alert('Aviso', 'Produto atualizado com sucesso!', function() {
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
    simple.render('form');

    // Carrega os combos auxiliares e depois preenche o formulário
    const formEl = simple.getEl();
    if (formEl) {
        formEl.mask('Carregando dados do produto...');
    }

    Promise.all([
        fetch('/api/categorias').then(res => res.json()),
        fetch('/api/fornecedores').then(res => res.json()),
        fetch('/api/produtos/' + editId).then(res => res.json())
    ]).then(([cats, forns, prodResult]) => {
        categoriasStore.loadData(cats);
        fornecedoresStore.loadData(forns);

        if (prodResult.success && prodResult.data) {
            const record = prodResult.data;
            Ext.getCmp('cadastro-codigo').setValue(record.codigo);
            Ext.getCmp('cadastro-descricao').setValue(record.descricao);
            Ext.getCmp('cadastro-valor-custo').setValue(record.valorCusto);
            Ext.getCmp('cadastro-valor-venda').setValue(record.valorVenda);
            comboCategorias.setValue(record.categoria);
            comboFornecedores.setValue(record.fornecedor);
            comboAtivo.setValue(record.ativo);
        } else {
            Ext.Msg.alert('Erro', 'Produto não encontrado!', function() {
                document.location.href = 'list.html';
            });
        }
    }).catch(err => {
        Ext.Msg.alert('Erro', 'Erro ao carregar dados auxiliares: ' + err);
    }).finally(() => {
        if (formEl) {
            formEl.unmask();
        }
    });
});