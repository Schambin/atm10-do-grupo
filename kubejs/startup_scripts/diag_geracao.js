// Contador de recargas dos scripts de diagnóstico (diag_cliente.js e diag_dano.js).
// No KubeJS só startup script pode escrever em `global`; os scripts de cliente e de
// servidor só leem. Então o contador fica dentro deste objeto, e eles mexem nos campos dele.
global.diagGeracao = global.diagGeracao || { cliente: 0, dano: 0 }
