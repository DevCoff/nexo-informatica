'use strict';
(function (root) {
  const {
    escapar,
    dinheiro,
    formatarData,
    ROTULO_PEDIDO: ROTULO_STATUS,
    BADGE_PEDIDO: BADGE_STATUS,
    ROTULO_PAGAMENTO: ROTULO_METODO
  } = root.NexoFormato;
  const api = root.NexoPedidosInterno.api;

  function passoAndamento(status) {
    if (status === 'cancelado') {
      return '<div class="pedido-trilha pedido-cancelado"><span class="trilha-passo ativo">Pedido cancelado</span></div>';
    }
    const ordem = ['confirmado', 'enviado', 'entregue'];
    const atual = status === 'pendente' ? -1 : ordem.indexOf(status);
    return `<div class="pedido-trilha" aria-label="Andamento do pedido">${ordem.map((etapa, i) =>
      `<span class="trilha-passo ${i <= atual ? 'ativo' : ''}">${escapar(ROTULO_STATUS[etapa])}</span>`
    ).join('')}</div>`;
  }

  function renderVisitantePedidos(locais) {
    const locaisHtml = locais.length
      ? `<div class="bloco-conta"><h2>Simulações salvas neste navegador</h2><p class="dica-campo">Registros locais de demonstração (não vinculados a uma conta online).</p>${locais.map(p =>
          `<article class="admin-card"><strong>${escapar(p.data)} · ${dinheiro(p.total)}</strong><p>${escapar(p.resumo)}</p></article>`
        ).join('')}</div>`
      : '';
    return `<section class="painel institucional">
      <small>Pedidos</small>
      <h1>Meus pedidos</h1>
      <div class="status-contato status-aviso">Entre na sua conta para acompanhar seus pedidos persistentes com status, endereço e pagamento simulado.</div>
      <div class="acoes-rodape">
        <a class="acao principal" href="#conta">Entrar ou criar conta</a>
        <a class="link" href="#catalogo">Voltar ao catálogo</a>
      </div>
      ${locaisHtml}
    </section>`;
  }

  function renderCartaoPedido(p, aberto) {
    const pagBadge = p.pagamento_status === 'aprovado' ? 'badge-ok' : 'badge-erro';
    const pagTexto = p.pagamento_status === 'aprovado' ? 'Simulação aprovada' : 'Simulação recusada';
    return `<article class="admin-card">
      <div class="admin-card-topo">
        <div class="admin-item-info">
          <div class="admin-item-cabecalho">
            <strong>${escapar(p.codigo)}</strong>
            <span class="badge ${BADGE_STATUS[p.status] || 'badge-neutro'}">${escapar(ROTULO_STATUS[p.status] || p.status)}</span>
            <span class="badge ${pagBadge}">${escapar(pagTexto)}</span>
          </div>
          <p>${escapar(formatarData(p.criado_em))} · ${escapar(ROTULO_METODO[p.metodo_pagamento] || p.metodo_pagamento)} · Total simulado: <strong>${dinheiro(p.total_centavos)}</strong></p>
        </div>
        <button type="button" class="botao-secundario" data-ped-toggle="${p.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar detalhes' : 'Ver detalhes'}</button>
      </div>
      ${passoAndamento(p.status)}
      ${aberto ? `<div class="admin-detalhe-caixa">
        ${p.endereco_resumo ? `<p><strong>Entrega:</strong> ${escapar(p.endereco_resumo)}</p>` : ''}
        <ul class="admin-sublista">${(p.itens || []).map(i =>
          `<li><span>${i.quantidade} × ${escapar(i.produto_nome)} (${dinheiro(i.preco_unitario_centavos)} un.)</span><strong>${dinheiro(i.subtotal_centavos)}</strong></li>`
        ).join('')}</ul>
      </div>` : ''}
    </article>`;
  }

  async function montarPedidos(container, hooks) {
    const sess = root.NexoConta?.estadoSessao?.() || { autenticado: false, bancoDisponivel: false };
    const locais = hooks.obterPedidosLocais();

    if (!sess.autenticado || root.NexoConta?.estaLogoutPendente?.()) {
      container.innerHTML = renderVisitantePedidos(locais);
      return;
    }

    const g = api.proximaGeracao();
    container.innerHTML = '<section class="painel"><p>Carregando seus pedidos...</p></section>';
    const res = await api.apiGet('pedidos.php');
    if (!api.ehGeracaoVigente(g, container, '#pedidos')) return;
    if (res.status !== 200 || !res.dados?.ok) {
      container.innerHTML = `<section class="painel institucional"><h1>Meus pedidos</h1><div class="status-contato status-erro">${escapar(res.dados?.mensagem || 'Não foi possível carregar seu histórico de pedidos.')}</div><a class="link" href="#catalogo">Voltar ao catálogo</a></section>`;
      return;
    }

    const pedidos = res.dados.pedidos || [];
    const aviso = api.consumirAvisoGlobal();
    const banner = aviso
      ? `<div class="status-contato status-sucesso" role="status" aria-live="polite">${escapar(aviso)}</div>`
      : '';

    const abertoSet = new Set(pedidos.length ? [pedidos[0].id] : []);
    const desenhar = () => {
      const cardsHtml = pedidos.length
        ? pedidos.map(p => renderCartaoPedido(p, abertoSet.has(p.id))).join('')
        : '<p class="lead">Você ainda não registrou nenhum pedido simulado nesta conta.</p>';

      container.innerHTML = `<section class="painel institucional">
        <small>Histórico persistente</small>
        <h1>Meus pedidos (${pedidos.length})</h1>
        ${banner}
        <p class="dica-campo">Pedidos registrados em banco de dados para demonstração acadêmica, sem cobrança ou envio real.</p>
        <div class="admin-lista">${cardsHtml}</div>
        <div class="acoes-rodape">
          <a class="acao principal" href="#catalogo">Explorar catálogo</a>
          <a class="link" href="#conta">Gerenciar endereços</a>
        </div>
      </section>`;

      container.querySelectorAll('[data-ped-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.pedToggle);
          if (abertoSet.has(id)) abertoSet.delete(id);
          else abertoSet.add(id);
          desenhar();
        });
      });
    };

    desenhar();
  }

  root.NexoPedidosInterno.historico = { montarPedidos };
})(typeof window !== 'undefined' ? window : globalThis);
