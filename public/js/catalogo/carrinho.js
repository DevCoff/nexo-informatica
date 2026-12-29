'use strict';

(() => {
  const CHAVE_STORAGE = 'nexo-v1';
  const { dinheiro, escapar: texto } = window.NexoFormato;
  const { foto } = window.NexoVitrine;

  function carregarEstadoLocal() {
    const base = { sacola: {}, favoritos: [], pedidos: [] };
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_STORAGE));
      if (salvo && typeof salvo === 'object') {
        if (salvo.sacola && typeof salvo.sacola === 'object' && !Array.isArray(salvo.sacola)) base.sacola = salvo.sacola;
        if (Array.isArray(salvo.favoritos)) base.favoritos = salvo.favoritos.filter(Number.isInteger);
        if (Array.isArray(salvo.pedidos)) base.pedidos = salvo.pedidos;
      }
    } catch {}
    return base;
  }

  function listarSacola(produtos, sacola) {
    return produtos.filter(p => sacola[p.id] > 0);
  }

  function totalSacola(produtos, sacola) {
    return listarSacola(produtos, sacola).reduce((s, p) => s + p.centavos * sacola[p.id], 0);
  }

  function contarItens(produtos, sacola) {
    return listarSacola(produtos, sacola).reduce((s, p) => s + sacola[p.id], 0);
  }

  function salvarEstadoLocal(estado, totalItens, aoErroStorage) {
    const badge = document.querySelector('#itens');
    if (badge) {
      const anterior = badge.textContent;
      badge.textContent = totalItens;
      if (anterior !== '' && anterior !== String(totalItens) && badge.classList) {
        badge.classList.remove('pulso');
        void badge.offsetWidth;
        badge.classList.add('pulso');
      }
    }
    const menuItens = document.querySelector('#menu-itens');
    if (menuItens) menuItens.textContent = totalItens;
    try {
      localStorage.setItem(CHAVE_STORAGE, JSON.stringify(estado));
    } catch {
      aoErroStorage?.('Os dados ficarão apenas nesta aba.');
    }
  }

  function sincronizarEstado(produtos, estado, favoritosConta) {
    const porId = new Map(produtos.map(p => [p.id, p]));
    for (const id of Object.keys(estado.sacola)) {
      const p = porId.get(Number(id));
      if (!p || p.estoque <= 0 || estado.sacola[id] <= 0) delete estado.sacola[id];
      else estado.sacola[id] = Math.min(p.estoque, estado.sacola[id]);
    }
    estado.favoritos = estado.favoritos.filter(id => porId.has(id));
    return favoritosConta !== null ? favoritosConta.filter(id => porId.has(id)) : null;
  }

  function renderCarrinho(itens, sacola, totalCentavos) {
    if (!itens.length) return '<p>Seu carrinho está vazio.</p>';
    const linhas = itens.map(p => `<div class="item">${foto(p)}<div><strong>${texto(p.nome)}</strong><br>${dinheiro(p.centavos * sacola[p.id])}</div>
      <div class="qtd"><button aria-label="Diminuir ${texto(p.nome)}" data-menos="${p.id}">−</button>${sacola[p.id]}<button aria-label="Aumentar ${texto(p.nome)}" data-add="${p.id}">+</button></div></div>`).join('');
    return linhas + `<div class="flex total">Total <strong>${dinheiro(totalCentavos)}</strong></div>
      <a class="acao principal" href="#revisao">Revisar pedido</a><p>Simulação sem cobrança ou envio.</p>`;
  }

  function renderRevisaoOffline(itens, sacola, totalCentavos) {
    const linhas = itens.map(p => `<p>${sacola[p.id]} × ${texto(p.nome)} · ${dinheiro(sacola[p.id] * p.centavos)}</p>`).join('');
    return linhas + `<strong>Total de ${dinheiro(totalCentavos)}</strong><p>Demonstração offline salva apenas neste navegador. Nenhum pagamento será feito e nenhum pedido será enviado ao servidor.</p>
      <a href="#carrinho" class="link">Editar carrinho</a><button class="principal" data-confirmar>Confirmar simulação local</button><br>`;
  }

  function renderPedidosOffline(pedidos) {
    const lista = pedidos.map(p => `<strong>${texto(p.data)} · ${dinheiro(p.total)}</strong><p>${texto(p.resumo)}</p>`).join('');
    return '<p>Simulações armazenadas apenas neste navegador (modo portátil/offline, sem vínculo com banco de dados).</p>'
      + (lista || '<p>Nenhum pedido simulado neste navegador.</p>');
  }

  function consumirItens(sacola, itensConfirmados) {
    for (const item of itensConfirmados || []) {
      const id = Number(item.id || item.produto_id);
      const qtd = Number(item.quantidade || 0);
      if (!Number.isInteger(id) || !Number.isInteger(qtd) || qtd <= 0) continue;
      const restante = (sacola[id] || 0) - qtd;
      if (restante > 0) sacola[id] = restante;
      else delete sacola[id];
    }
  }

  function registrarPedidoLocal(estado, itens, totalCentavos) {
    estado.pedidos.unshift({
      data: new Date().toLocaleString('pt-BR'),
      total: totalCentavos,
      resumo: itens.map(p => estado.sacola[p.id] + ' × ' + p.nome).join(', '),
    });
    estado.sacola = {};
  }

  window.NexoCarrinho = {
    carregarEstadoLocal,
    salvarEstadoLocal,
    listarSacola,
    totalSacola,
    contarItens,
    sincronizarEstado,
    consumirItens,
    renderCarrinho,
    renderRevisaoOffline,
    renderPedidosOffline,
    registrarPedidoLocal,
  };
})();
