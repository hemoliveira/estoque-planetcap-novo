function criarLinhaProduto(container, options) {
    const opts = options || {};
    const codigo = opts.codigo || '';
    const quantidade = opts.quantidade != null ? opts.quantidade : '';
    const qtdLabel = opts.qtdLabel || 'Quantidade';
    const qtdMin = opts.qtdMin != null ? opts.qtdMin : '1';
    const required = !!opts.required;

    const row = document.createElement('div');
    row.className = 'produto-linha';
    if (opts.rowStyle) row.style.cssText = opts.rowStyle;

    const codigoGroup = document.createElement('div');
    codigoGroup.className = 'form-group';
    codigoGroup.style.marginBottom = '0';
    const codigoLabel = document.createElement('label');
    codigoLabel.className = 'form-label';
    codigoLabel.textContent = 'Código';
    const codigoInput = document.createElement('input');
    codigoInput.type = 'text';
    codigoInput.className = 'form-control produto-codigo';
    codigoInput.placeholder = 'Código do produto';
    codigoInput.autocomplete = 'off';
    if (required) codigoInput.required = true;
    codigoInput.value = codigo;
    codigoGroup.appendChild(codigoLabel);
    codigoGroup.appendChild(codigoInput);

    const qtdGroup = document.createElement('div');
    qtdGroup.className = 'form-group';
    qtdGroup.style.marginBottom = '0';
    const qtdLabelEl = document.createElement('label');
    qtdLabelEl.className = 'form-label';
    qtdLabelEl.textContent = qtdLabel;
    const qtdInput = document.createElement('input');
    qtdInput.type = 'number';
    qtdInput.className = 'form-control produto-quantidade';
    qtdInput.placeholder = 'Quantidade';
    qtdInput.min = qtdMin;
    qtdInput.autocomplete = 'off';
    if (required) qtdInput.required = true;
    qtdInput.value = quantidade;
    qtdGroup.appendChild(qtdLabelEl);
    qtdGroup.appendChild(qtdInput);

    const btnRemover = document.createElement('button');
    btnRemover.type = 'button';
    btnRemover.className = 'btn-remover-prod';
    btnRemover.textContent = 'Remover';
    if (opts.btnStyle) btnRemover.style.cssText = opts.btnStyle;
    btnRemover.addEventListener('click', function () {
        row.remove();
    });

    row.appendChild(codigoGroup);
    row.appendChild(qtdGroup);
    row.appendChild(btnRemover);
    container.appendChild(row);
    return row;
}

function coletarItens(container) {
    const codigos = [];
    const quantidades = [];
    container.querySelectorAll('.produto-linha').forEach(function (row) {
        const codigo = row.querySelector('.produto-codigo').value.trim();
        const quantidade = row.querySelector('.produto-quantidade').value;
        if (codigo) {
            codigos.push(codigo);
            quantidades.push(quantidade);
        }
    });
    return { codigos: codigos, quantidades: quantidades };
}

window.EstoqueDOM = window.EstoqueDOM || {};
window.EstoqueDOM.criarLinhaProduto = criarLinhaProduto;
window.EstoqueDOM.coletarItens = coletarItens;
