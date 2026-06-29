Ext.onReady(function() {
    const store = new Ext.data.Store({
        proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
        reader: new Ext.data.JsonReader({
            root: 'results',
            totalProperty: 'total',
            id: 'id'
        }, [
            { name: 'codigo' },
            { name: 'descricao' },
            { name: 'valorCusto' },
            { name: 'valorVenda' },
            { name: 'fornecedor' },
            { name: 'categoria' },
            { name: 'ativo' }
        ])
    });

    // Stores auxiliares para carregar as opções dos Combos no Filtro
    const categoriasStore = new Ext.data.Store({
        proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
        reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'id' }, [{ name: 'id' }, { name: 'nome' }])
    });

    const fornecedoresStore = new Ext.data.Store({
        proxy: new Ext.data.MemoryProxy({ total: 0, results: [] }),
        reader: new Ext.data.JsonReader({ root: 'results', totalProperty: 'total', id: 'id' }, [{ name: 'id' }, { name: 'nome' }])
    });

    const comboCategorias = new Ext.form.ComboBox({
        store: categoriasStore,
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: 'Categoria',
        name: 'categoria',
        id: 'filtro-categoria',
        displayField: 'nome',
        valueField: 'id',
        mode: 'local',
        emptyText: 'Selecione...'
    });

    const comboFornecedores = new Ext.form.ComboBox({
        store: fornecedoresStore,
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: 'Fornecedor',
        name: 'fornecedor',
        id: 'filtro-fornecedor',
        displayField: 'nome',
        valueField: 'id',
        mode: 'local',
        emptyText: 'Selecione...'
    });

    const comboAtivo = new Ext.form.ComboBox({
        store: [['Sim', 'Sim'], ['Não', 'Não']],
        typeAhead: true,
        forceSelection: true,
        triggerAction: 'all',
        fieldLabel: 'Ativo',
        name: 'ativo',
        id: 'filtro-ativo',
        mode: 'local',
        emptyText: 'Selecione...'
    });

    function carregarFiltros() {
        fetch('/api/categorias')
            .then(res => res.json())
            .then(data => categoriasStore.loadData(data));

        fetch('/api/fornecedores')
            .then(res => res.json())
            .then(data => fornecedoresStore.loadData(data));
    }

    function carregarProdutos(codigo = '', descricao = '', categoriaId = '', fornecedorId = '', ativo = '') {
        const gridEl = grid.getEl();
        if (gridEl) {
            gridEl.mask('Carregando produtos...');
        }

        const queryParams = [];
        if (codigo !== '') queryParams.push('codigo=' + encodeURIComponent(codigo));
        if (descricao !== '') queryParams.push('descricao=' + encodeURIComponent(descricao));
        if (categoriaId !== '') queryParams.push('categoriaId=' + encodeURIComponent(categoriaId));
        if (fornecedorId !== '') queryParams.push('fornecedorId=' + encodeURIComponent(fornecedorId));
        if (ativo !== '') queryParams.push('ativo=' + encodeURIComponent(ativo));

        const url = '/api/produtos' + (queryParams.length ? '?' + queryParams.join('&') : '');
        fetch(url)
            .then(res => res.json())
            .then(data => {
                store.loadData(data);
            })
            .catch(err => {
                Ext.Msg.alert('Erro', 'Falha ao carregar dados da API: ' + err);
            })
            .finally(() => {
                if (gridEl) {
                    gridEl.unmask();
                }
            });
    }

    const simple = new Ext.FormPanel({
        labelWidth: 75,
        frame: true,
        title: 'Filtro',
        bodyStyle: 'padding:5px 5px 0',
        width: 350,
        defaults: {
            width: 230
        },
        defaultType: 'textfield',
        items: [{
            inputType: 'hidden',
            id: 'id',
            name: 'id'
        }, {
            fieldLabel: 'Código',
            name: 'codigo',
            id: 'filtro-codigo'
        }, {
            fieldLabel: 'Descrição',
            name: 'descricao',
            id: 'filtro-descricao'
        }, 
            comboCategorias, comboFornecedores, comboAtivo
        ],
        buttons: [{
            text: 'Buscar',
            handler: function() {
                const cod = Ext.getCmp('filtro-codigo').getValue();
                const desc = Ext.getCmp('filtro-descricao').getValue();
                const cat = Ext.getCmp('filtro-categoria').getValue();
                const forn = Ext.getCmp('filtro-fornecedor').getValue();
                const active = Ext.getCmp('filtro-ativo').getValue();
                carregarProdutos(cod, desc, cat, forn, active);
            }
        }, {
            text: 'Cancelar',
            handler: function() {
                document.location.href = '../index.html';
            }
        }]
    });
    simple.render('filtro');
    
    let selRecordStore = null;

    const grid = new Ext.grid.GridPanel({
        el: 'lista',
        width: 900,
        height: 600,
        title: 'Produtos',
        store: store,
        loadMask: true,
        layout: 'fit',

        tbar: [new Ext.Toolbar.Button({
            text: 'Adicionar',
            handler: function() {
                document.location.href = 'new.html';
            }
        }), new Ext.Toolbar.Button({
            text: 'Editar',
            handler: function() {
                if (!selRecordStore) {
                    Ext.Msg.alert('Aviso', 'Selecione um produto primeiro.');
                    return;
                }
                localStorage.setItem('edit_produto_id', selRecordStore.id);
                document.location.href = 'edit.html';
            }
        }), new Ext.Toolbar.Button({
            text: 'Remover',
            handler: function() {
                if (!selRecordStore) {
                    Ext.Msg.alert('Aviso', 'Selecione um produto primeiro.');
                    return;
                }
                Ext.MessageBox.confirm('Confirmação', 'Você tem certeza que quer remover o registro?', remover);
            }
        })],

        sm: new Ext.grid.RowSelectionModel({
            singleSelect: true,
            listeners: {
                rowselect: function(smObj, rowIndex, record) {
                    selRecordStore = record;
                }
            }
        }),

        columns: [{
            id: 'codigo',
            header: "Código",
            dataIndex: 'codigo',
            width: 80,
            sortable: true
        }, {
            header: "Descrição",
            dataIndex: 'descricao',
            width: 300,
            sortable: true
        }, {
            header: "Valor Custo",
            dataIndex: 'valorCusto',
            width: 70,
            sortable: true
        }, {
            header: "Valor Venda",
            dataIndex: 'valorVenda',
            width: 70,
            sortable: true
        }, {
            header: "Categoria",
            dataIndex: 'categoria',
            width: 120,
            sortable: true
        }, {
            header: "Fornecedor",
            dataIndex: 'fornecedor',
            width: 120,
            sortable: true
        }, {
            header: "Ativo",
            dataIndex: 'ativo',
            width: 50,
            sortable: true
        }]
    });

    grid.render();
    carregarFiltros();
    carregarProdutos();

    function remover(btn) {
        if (btn === 'yes' && selRecordStore) {
            const id = selRecordStore.id;
            const gridEl = grid.getEl();
            if (gridEl) {
                gridEl.mask('Removendo produto...');
            }

            fetch('/api/produtos/deletar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: id })
            })
            .then(res => res.json())
            .then(result => {
                if (result.success) {
                    Ext.Msg.alert('Aviso', 'Produto removido com sucesso!', function() {
                        carregarProdutos();
                    });
                } else {
                    Ext.Msg.alert('Erro', 'Erro ao deletar produto: ' + (result.errors ? result.errors.reason : 'Erro desconhecido'));
                }
            })
            .catch(err => {
                Ext.Msg.alert('Erro', 'Erro ao deletar produto: ' + err);
            })
            .finally(() => {
                if (gridEl) {
                    gridEl.unmask();
                }
            });
        }
    }        
});