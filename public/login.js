// Helper para definir Cookies
function setCookie(name, value, days) {
    let expires = "";
    if (days) {
        const date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = `; expires=${date.toUTCString()}`;
    }
    document.cookie = `${name}=${value || ""}${expires}; path=/`;
}

Ext.onReady(function() {
    Ext.QuickTips.init();
 
    const login = new Ext.FormPanel({ 
        labelWidth: 80,
        url: '/api/login', 
        frame: true, 
        title: 'Entrada do Sistema', 
        defaultType: 'textfield',
        monitorValid: true,
        items: [{ 
            fieldLabel: 'Usuário', 
            name: 'username', 
            allowBlank: false 
        }, { 
            fieldLabel: 'Senha', 
            name: 'password', 
            inputType: 'password', 
            allowBlank: false 
        }],
 
        buttons: [{ 
            text: 'Entrar',
            formBind: true,  
            handler: function() { 
                login.getForm().submit({ 
                    method: 'POST', 
                    waitTitle: 'Entrando', 
                    waitMsg: 'Enviando dados...',
 
                    success: function(form, action) {
                        const result = action.result;
                        setCookie("usuario", result.user.username, 1);
                        setCookie("perfil", result.user.perfil, 1);
                        window.location = '/index.html';
                    },
  
                    failure: function(form, action) { 
                        if (action.failureType === 'server') { 
                            const obj = action.result; 
                            Ext.Msg.alert('Falha no Login', obj.errors.reason); 
                        } else { 
                            Ext.Msg.alert('Erro', 'Servidor inacessível.'); 
                        } 
                        login.getForm().reset(); 
                    } 
                }); 
            } 
        }] 
    });
 
    const win = new Ext.Window({
        layout: 'fit',
        width: 300,
        height: 150,
        closable: false,
        resizable: false,
        plain: true,
        border: false,
        items: [login]
    });
    win.show();
});