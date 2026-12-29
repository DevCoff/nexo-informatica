'use strict';
(function (root) {
  const { escapar, dinheiro, formatarData, ROTULO_PEDIDO } = root.NexoFormato;
  const { dados: estadoAdmin, geracaoAtual, ehGeracaoAtual, renderPaginacao, vincularPaginacao, vincularBuscaDebounced } = root.NexoAdminInterno.estado;
  const { apiGet } = root.NexoAdminInterno.api;

  function renderHistoricoCliente(clienteId) {
    if (estadoAdmin.clienteAberto !== clienteId) return '';
    if (estadoAdmin.carregandoClientePedidos) {
      return '<div class="admin-detalhe-caixa"><p>Carregando histórico de pedidos...</p></div>';
    }
    if (!estadoAdmin.clientePedidos.length) {
      return '<div class="admin-detalhe-caixa"><p>Nenhum pedido registrado para este cliente até o momento.</p></div>';
    }
    return `<div class="admin-detalhe-caixa">
      <strong>Histórico de pedidos (${estadoAdmin.clientePedidos.length})</strong>
      <ul class="admin-sublista">${estadoAdmin.clientePedidos.map(p =>
        `<li><span><strong>${escapar(p.codigo)}</strong> · ${escapar(formatarData(p.criado_em))}</span><span><span class="badge badge-neutro">${escapar(ROTULO_PEDIDO[p.status] || p.status)}</span> <strong>${dinheiro(p.total_centavos)}</strong></span></li>`
      ).join('')}</ul>
    </div>`;
  }

  function renderClientes() {
    const f = estadoAdmin.filtrosClientes;
    const { itens, total, pagina, total_paginas } = estadoAdmin.listaClientes;
    const linhas = itens.length ? itens.map(c => {
      const aberto = estadoAdmin.clienteAberto === c.id;
      return `<article class="admin-card ${c.ativo ? '' : 'admin-inativo'}">
        <div class="admin-card-topo">
          <div class="admin-item-info">
            <div class="admin-item-cabecalho">
              <strong>${escapar(c.nome)}</strong>
              <span class="badge ${c.ativo ? 'badge-ok' : 'badge-neutro'}">${c.ativo ? 'Ativo' : 'Inativo'}</span>
              <span class="badge badge-neutro">${c.total_pedidos} pedido(s)</span>
            </div>
            <p>${escapar(c.email)} · Cadastro em ${escapar(formatarData(c.criado_em))}</p>
          </div>
          <div class="admin-item-acoes">
            <button type="button" class="botao-secundario" data-cliente-pedidos="${c.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar pedidos' : 'Ver pedidos'}</button>
          </div>
        </div>
        ${renderHistoricoCliente(c.id)}
      </article>`;
    }).join('') : '<p class="lead">Nenhum cliente encontrado para os filtros informados.</p>';

    return `<div class="admin-topo">
        <div><small>Relacionamento</small><h1>Clientes (${total})</h1></div>
      </div>
      <div class="admin-filtros admin-filtros-2">
        <input id="admin-cli-busca" type="search" aria-label="Pesquisar clientes" placeholder="Pesquisar por nome ou e-mail" value="${escapar(f.q)}">
        <select id="admin-cli-situacao" aria-label="Filtrar clientes por situação">
          <option value="todos" ${f.situacao === 'todos' ? 'selected' : ''}>Todas as situações</option>
          <option value="ativos" ${f.situacao === 'ativos' ? 'selected' : ''}>Somente ativos</option>
          <option value="inativos" ${f.situacao === 'inativos' ? 'selected' : ''}>Somente inativos</option>
        </select>
      </div>
      <div class="admin-lista">${linhas}</div>
      ${renderPaginacao('data-cli-pag', pagina, total_paginas)}`;
  }

  function vincularClientes(container, ctx) {
    container.querySelectorAll('[data-cliente-pedidos]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.clientePedidos);
        if (estadoAdmin.clienteAberto === id) {
          estadoAdmin.clienteAberto = null;
          estadoAdmin.clientePedidos = [];
          ctx.desenhar();
          return;
        }
        estadoAdmin.clienteAberto = id;
        estadoAdmin.clientePedidos = [];
        estadoAdmin.carregandoClientePedidos = true;
        ctx.desenhar();

        const g = geracaoAtual();
        const res = await apiGet({ acao: 'cliente_pedidos', cliente_id: id });
        if (!ehGeracaoAtual(g, container) || estadoAdmin.clienteAberto !== id) return;
        estadoAdmin.carregandoClientePedidos = false;
        if (res.status === 200 && res.dados?.ok) estadoAdmin.clientePedidos = res.dados.pedidos || [];
        else estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível carregar os pedidos do cliente.' };
        ctx.desenhar();
      });
    });

    vincularPaginacao(container, 'data-cli-pag', pag => {
      estadoAdmin.filtrosClientes.pagina = pag;
      estadoAdmin.clienteAberto = null;
      ctx.recarregar();
    });

    vincularBuscaDebounced(container, '#admin-cli-busca', val => {
      estadoAdmin.filtrosClientes.q = val;
      estadoAdmin.filtrosClientes.pagina = 1;
      estadoAdmin.clienteAberto = null;
    }, ctx.recarregar);

    const cliSit = container.querySelector('#admin-cli-situacao');
    if (cliSit) {
      cliSit.addEventListener('change', () => {
        estadoAdmin.filtrosClientes.situacao = cliSit.value;
        estadoAdmin.filtrosClientes.pagina = 1;
        estadoAdmin.clienteAberto = null;
        ctx.recarregar();
      });
    }
  }

  root.NexoAdminInterno.clientes = { renderClientes, vincularClientes };
})(typeof window !== 'undefined' ? window : globalThis);
