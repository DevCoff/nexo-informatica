'use strict';
(function (root) {
  const { escapar, dinheiro, formatarData, ROTULO_PEDIDO, BADGE_PEDIDO, ROTULO_PAGAMENTO } = root.NexoFormato;
  const { dados: estadoAdmin, geracaoAtual, ehGeracaoAtual, renderPaginacao, vincularPaginacao, vincularBuscaDebounced } = root.NexoAdminInterno.estado;
  const { apiGet, apiPost } = root.NexoAdminInterno.api;

  function renderDetalhePedido(p, transicoes) {
    if (estadoAdmin.pedidoAberto !== p.id) return '';
    const detalhe = estadoAdmin.pedidoDetalhe?.id === p.id ? estadoAdmin.pedidoDetalhe : null;
    if (estadoAdmin.carregandoPedidoDetalhe || !detalhe) {
      return '<div class="admin-detalhe-caixa"><p>Carregando detalhes do pedido...</p></div>';
    }
    const proximos = (transicoes && transicoes[p.status]) || [];
    const itensHtml = (detalhe.itens || []).map(i =>
      `<li><span>${i.quantidade} × ${escapar(i.produto_nome)} (${dinheiro(i.preco_unitario_centavos)} un.)</span><strong>${dinheiro(i.subtotal_centavos)}</strong></li>`
    ).join('');
    const estoqueNota = detalhe.estoque_restituido
      ? '<p><span class="badge badge-ok">Estoque já restituído</span></p>'
      : (detalhe.estoque_baixado ? '<p class="dica-campo">Ao cancelar este pedido, o estoque baixado será restituído uma única vez.</p>' : '<p class="dica-campo">Este pedido não baixou estoque (pagamento simulado recusado).</p>');
    const controleStatus = proximos.length
      ? `<div class="admin-status-linha">
          <label for="ped-st-${detalhe.id}">Nova situação</label>
          <select id="ped-st-${detalhe.id}" data-pedido-select="${detalhe.id}">
            ${proximos.map(st => `<option value="${st}">${escapar(ROTULO_PEDIDO[st] || st)}</option>`).join('')}
          </select>
          <button type="button" class="principal" data-pedido-salvar="${detalhe.id}">Atualizar situação</button>
        </div>`
      : '<p class="dica-campo">Este pedido atingiu um estado final e não permite novas transições.</p>';
    return `<div class="admin-detalhe-caixa">
      <p><strong>Cliente:</strong> ${escapar(detalhe.cliente_nome)}${detalhe.cliente_email ? ' (' + escapar(detalhe.cliente_email) + ')' : ''}</p>
      ${detalhe.endereco_resumo ? `<p><strong>Entrega:</strong> ${escapar(detalhe.endereco_resumo)}</p>` : ''}
      <p><strong>Pagamento simulado:</strong> ${escapar(ROTULO_PAGAMENTO[detalhe.metodo_pagamento] || detalhe.metodo_pagamento)} · ${detalhe.pagamento_status === 'aprovado' ? 'Aprovado' : 'Recusado'}</p>
      <ul class="admin-sublista">${itensHtml}</ul>
      ${estoqueNota}
      ${controleStatus}
    </div>`;
  }

  function renderPedidos() {
    const f = estadoAdmin.filtrosPedidos;
    const { itens, total, pagina, total_paginas, transicoes } = estadoAdmin.listaPedidos;
    const linhas = itens.length ? itens.map(p => {
      const aberto = estadoAdmin.pedidoAberto === p.id;
      const pagBadge = p.pagamento_status === 'aprovado' ? 'badge-ok' : 'badge-erro';
      return `<article class="admin-card ${p.status === 'cancelado' ? 'admin-inativo' : ''}">
        <div class="admin-card-topo">
          <div class="admin-item-info">
            <div class="admin-item-cabecalho">
              <strong>${escapar(p.codigo)}</strong>
              <span class="badge ${BADGE_PEDIDO[p.status] || 'badge-neutro'}">${escapar(ROTULO_PEDIDO[p.status] || p.status)}</span>
              <span class="badge ${pagBadge}">${p.pagamento_status === 'aprovado' ? 'Simulação aprovada' : 'Simulação recusada'}</span>
            </div>
            <p>${escapar(p.cliente_nome)} · ${p.total_itens} item(ns) · ${escapar(formatarData(p.criado_em))} · Total simulado: <strong>${dinheiro(p.total_centavos)}</strong></p>
          </div>
          <div class="admin-item-acoes">
            <button type="button" class="botao-secundario" data-pedido-abrir="${p.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar detalhes' : 'Ver detalhes'}</button>
          </div>
        </div>
        ${renderDetalhePedido(p, transicoes)}
      </article>`;
    }).join('') : '<p class="lead">Nenhum pedido encontrado para os filtros informados.</p>';

    return `<div class="admin-topo">
        <div><small>Operação simulada</small><h1>Pedidos (${total})</h1></div>
      </div>
      <p class="dica-campo">Todos os valores exibidos são simulados para demonstração acadêmica, sem transações financeiras reais.</p>
      <div class="admin-filtros admin-filtros-2">
        <input id="admin-ped-busca" type="search" aria-label="Pesquisar pedidos" placeholder="Pesquisar por código ou cliente" value="${escapar(f.q)}">
        <select id="admin-ped-status" aria-label="Filtrar pedidos por situação">
          <option value="todos" ${f.status === 'todos' ? 'selected' : ''}>Todas as situações</option>
          <option value="pendente" ${f.status === 'pendente' ? 'selected' : ''}>Pendente</option>
          <option value="confirmado" ${f.status === 'confirmado' ? 'selected' : ''}>Confirmado</option>
          <option value="enviado" ${f.status === 'enviado' ? 'selected' : ''}>Enviado</option>
          <option value="entregue" ${f.status === 'entregue' ? 'selected' : ''}>Entregue</option>
          <option value="cancelado" ${f.status === 'cancelado' ? 'selected' : ''}>Cancelado</option>
        </select>
      </div>
      <div class="admin-lista">${linhas}</div>
      ${renderPaginacao('data-ped-pag', pagina, total_paginas)}`;
  }

  async function executarAtualizacaoPedido(id, novoStatus, ctx) {
    if (estadoAdmin.ocupado) return;
    const g = geracaoAtual();
    estadoAdmin.ocupado = true;
    try {
      const res = await apiPost({ acao: 'atualizar_pedido', id, status: novoStatus });
      if (!ehGeracaoAtual(g)) return;
      if (res.status === 200 && res.dados?.ok) {
        if (res.dados.metricas) estadoAdmin.metricas = res.dados.metricas;
        if (res.dados.pedido) estadoAdmin.pedidoDetalhe = res.dados.pedido;
        estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
        if (res.dados.estoque_restituido_agora) await ctx.hooks.recarregarCatalogo();
        if (!ehGeracaoAtual(g)) return;
        await ctx.recarregar();
      } else if (res.status === 403 && res.dados?.reautenticacao_necessaria) {
        estadoAdmin.reauthPendente = {
          mensagem: res.dados.mensagem || 'Confirme sua senha de administrador para cancelar este pedido.',
          retomar: () => executarAtualizacaoPedido(id, novoStatus, ctx)
        };
        ctx.desenhar();
      } else {
        estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível atualizar a situação do pedido.' };
        await ctx.recarregar();
      }
    } finally {
      estadoAdmin.ocupado = false;
    }
  }

  function vincularPedidos(container, ctx) {
    container.querySelectorAll('[data-pedido-abrir]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.pedidoAbrir);
        if (estadoAdmin.pedidoAberto === id) {
          estadoAdmin.pedidoAberto = null;
          estadoAdmin.pedidoDetalhe = null;
          ctx.desenhar();
          return;
        }
        estadoAdmin.pedidoAberto = id;
        estadoAdmin.pedidoDetalhe = null;
        estadoAdmin.carregandoPedidoDetalhe = true;
        ctx.desenhar();

        const g = geracaoAtual();
        const res = await apiGet({ acao: 'pedido_detalhe', id });
        if (!ehGeracaoAtual(g, container) || estadoAdmin.pedidoAberto !== id) return;
        estadoAdmin.carregandoPedidoDetalhe = false;
        if (res.status === 200 && res.dados?.ok) estadoAdmin.pedidoDetalhe = res.dados.pedido;
        else estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível carregar os detalhes do pedido.' };
        ctx.desenhar();
      });
    });

    container.querySelectorAll('[data-pedido-salvar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.pedidoSalvar);
        const sel = container.querySelector(`[data-pedido-select="${id}"]`);
        if (sel) executarAtualizacaoPedido(id, sel.value, ctx);
      });
    });

    vincularPaginacao(container, 'data-ped-pag', pag => {
      estadoAdmin.filtrosPedidos.pagina = pag;
      estadoAdmin.pedidoAberto = null;
      estadoAdmin.pedidoDetalhe = null;
      ctx.recarregar();
    });

    vincularBuscaDebounced(container, '#admin-ped-busca', val => {
      estadoAdmin.filtrosPedidos.q = val;
      estadoAdmin.filtrosPedidos.pagina = 1;
      estadoAdmin.pedidoAberto = null;
      estadoAdmin.pedidoDetalhe = null;
    }, ctx.recarregar);

    const pedStatus = container.querySelector('#admin-ped-status');
    if (pedStatus) {
      pedStatus.addEventListener('change', () => {
        estadoAdmin.filtrosPedidos.status = pedStatus.value;
        estadoAdmin.filtrosPedidos.pagina = 1;
        estadoAdmin.pedidoAberto = null;
        estadoAdmin.pedidoDetalhe = null;
        ctx.recarregar();
      });
    }
  }

  root.NexoAdminInterno.pedidos = { renderPedidos, vincularPedidos };
})(typeof window !== 'undefined' ? window : globalThis);
