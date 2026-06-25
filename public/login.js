// Helper para definir Cookies
        function setCookie(name, value, days) {
            var expires = "";
            if (days) {
                var date = new Date();
                date.setTime(date.getTime() + (days*24*60*60*1000));
                expires = "; expires=" + date.toUTCString();
            }
            document.cookie = name + "=" + (value || "")  + expires + "; path=/";
        }

        // Redireciona as requisições /api para produção quando rodando localmente
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            // Intercepta ExtJS Ajax requests
            if (typeof Ext !== 'undefined') {
                Ext.Ajax.on('beforerequest', function(conn, options) {
                    if (options.url && options.url.startsWith('/api/')) {
                        options.url = 'https://api-gchbaaojxa-uc.a.run.app' + options.url;
                    }
                });
            }
            // Intercepta native fetch requests
            const originalFetch = window.fetch;
            window.fetch = function(input, init) {
                if (typeof input === 'string' && input.startsWith('/api/')) {
                    input = 'https://api-gchbaaojxa-uc.a.run.app' + input;
                } else if (input instanceof URL && input.pathname.startsWith('/api/')) {
                    return originalFetch(new URL(input.pathname, 'https://api-gchbaaojxa-uc.a.run.app'), init);
                }
                return originalFetch(input, init);
            };
        }

        Ext.onReady(function(){
            Ext.QuickTips.init();
         
            var login = new Ext.FormPanel({ 
                labelWidth:80,
                url:'/api/login', 
                frame:true, 
                title:'Entrada do Sistema', 
                defaultType:'textfield',
                monitorValid:true,
                items:[{ 
                        fieldLabel:'Usuário', 
                        name:'username', 
                        allowBlank:false 
                    },{ 
                        fieldLabel:'Senha', 
                        name:'password', 
                        inputType:'password', 
                        allowBlank:false 
                    }],
         
                buttons:[{ 
                        text:'Entrar',
                        formBind: true,  
                        handler:function(){ 
                            login.getForm().submit({ 
                                method:'POST', 
                                waitTitle:'Entrando', 
                                waitMsg:'Enviando dados...',
         
                                success:function(form, action){
                                    var result = action.result;
                                    // Salva cookies assim como o PHP fazia
                                    setCookie("usuario", result.user.username, 1);
                                    setCookie("perfil", result.user.perfil, 1);
                                    window.location = '/index.html';
                                },
          
                                failure:function(form, action){ 
                                    if(action.failureType == 'server'){ 
                                        var obj = action.result; 
                                        Ext.Msg.alert('Falha no Login', obj.errors.reason); 
                                    }else{ 
                                        Ext.Msg.alert('Erro', 'Servidor inacessível.'); 
                                    } 
                                    login.getForm().reset(); 
                                } 
                            }); 
                        } 
                    }] 
            });
         
            var win = new Ext.Window({
                layout:'fit',
                width:300,
                height:150,
                closable: false,
                resizable: false,
                plain: true,
                border: false,
                items: [login]
            });
            win.show();
        });