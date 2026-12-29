'use strict';

(() => {
  const { dinheiro, escapar: texto } = window.NexoFormato;
  const { icone, foto } = window.NexoVitrine;

  let focoOrigem = null;
  let produtoAtual = null;

  function textoEstoque(p, noCarrinho) {
    const restante = Math.max(0, p.estoque - noCarrinho);
    if (p.estoque === 0) return 'Produto sem estoque no momento';
    if (restante === 0) return `${p.estoque} unidades em estoque · limite atingido no carrinho`;
    if (noCarrinho > 0) return `${p.estoque} unidades em estoque (${noCarrinho} no carrinho)`;
    return `${p.estoque} unidades em estoque`;
  }

  function render(p, { noCarrinho, qtd, favoritado }) {
    const restante = Math.max(0, p.estoque - noCarrinho);
    const specs = p.descricao.split(/,\s+/).map(s => s.trim()).filter(Boolean);
    return `<button type="button" class="fechar" autofocus aria-label="Fechar" data-fechar>✕</button>
      <div class="detalhe-midia">${foto(p)}</div>
      <small>${texto(p.categoria)}</small>
      <h2>${texto(p.nome)}</h2>
      <strong class="preco">${dinheiro(p.centavos)}</strong>
      <p class="detalhe-desc">${texto(p.descricao)}</p>
      <div class="detalhe-specs">
        <h3>Especificações disponíveis</h3>
        <ul>
          <li>Código: NEXO-${String(p.id).padStart(3, '0')}</li>
          <li>Categoria: ${texto(p.categoria)}</li>
          ${specs.map(s => `<li>${texto(s)}</li>`).join('')}
        </ul>
      </div>
      <p class="detalhe-estoque" id="modal-estoque" aria-live="polite">${textoEstoque(p, noCarrinho)}</p>
      <div class="detalhe-compra">
        <span>Quantidade</span>
        <div class="qtd" role="group" aria-label="Selecionar quantidade">
          <button type="button" aria-label="Diminuir quantidade" data-modal-qtd="-1" ${restante === 0 ? 'disabled' : ''}>−</button>
          <span id="modal-qtd" aria-live="polite">${qtd}</span>
          <button type="button" aria-label="Aumentar quantidade" data-modal-qtd="1" ${restante === 0 ? 'disabled' : ''}>+</button>
        </div>
      </div>
      <div class="detalhe-acoes">
        <button type="button" class="principal" data-add="${p.id}" data-origem="modal" ${restante === 0 ? 'disabled' : ''}>${restante === 0 ? 'Limite em estoque atingido' : 'Adicionar ao carrinho'}</button>
        <button type="button" class="fav fav-modal" data-fav="${p.id}" aria-label="Favoritar ${texto(p.nome)}" aria-pressed="${favoritado}">${icone('salvos')}</button>
      </div>`;
  }

  function clicouFora(dialogo, e) {
    if (e.target !== dialogo || (!e.clientX && !e.clientY)) return false;
    const r = dialogo.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }

  function abrir(modal, p, { noCarrinho, favoritado, origem }) {
    focoOrigem = origem || null;
    produtoAtual = p;
    const qtd = Math.max(0, p.estoque - noCarrinho) > 0 ? 1 : 0;
    modal.innerHTML = render(p, { noCarrinho, qtd, favoritado });
    modal.showModal();
    return qtd;
  }

  function ajustarQuantidade(delta, qtdAtual, noCarrinho, avisar) {
    if (!produtoAtual) return qtdAtual;
    const restante = Math.max(0, produtoAtual.estoque - noCarrinho);
    const avisoEstoque = document.querySelector('#modal-estoque');
    if (restante === 0 || (delta > 0 && qtdAtual >= restante)) {
      const msg = 'Limite em estoque: ' + produtoAtual.estoque;
      if (avisoEstoque) {
        avisoEstoque.textContent = msg;
        avisoEstoque.classList?.add?.('detalhe-limite');
      }
      avisar?.(msg);
      return qtdAtual;
    }
    const novaQtd = Math.max(1, Math.min(restante, qtdAtual + delta));
    const visor = document.querySelector('#modal-qtd');
    if (visor) visor.textContent = novaQtd;
    if (avisoEstoque) {
      avisoEstoque.textContent = textoEstoque(produtoAtual, noCarrinho);
      avisoEstoque.classList?.remove?.('detalhe-limite');
    }
    return novaQtd;
  }

  function vincularModal(modal) {
    modal.onclick = e => { if (clicouFora(modal, e)) modal.close(); };
    modal.onclose = () => {
      if (focoOrigem?.isConnected) focoOrigem.focus?.();
      focoOrigem = null;
      produtoAtual = null;
    };
  }

  function produtoAberto() {
    return produtoAtual;
  }

  window.NexoDetalhe = {
    textoEstoque,
    render,
    clicouFora,
    abrir,
    ajustarQuantidade,
    vincularModal,
    produtoAberto,
  };
})();
