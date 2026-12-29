'use strict';
(function (root) {
  const { escapar, dinheiro } = root.NexoFormato;
  const { dados: estadoAdmin } = root.NexoAdminInterno.estado;
  const { renderReauth } = root.NexoAdminInterno.api;

  function cardMetrica(titulo, valor, detalhe, destaque = '') {
    const textoValor = typeof valor === 'string' ? escapar(valor) : String(Number(valor) || 0);
    return `<article class="admin-kpi ${destaque}">
      <span>${escapar(titulo)}</span>
      <strong>${textoValor}</strong>
      ${detalhe ? `<small>${escapar(detalhe)}</small>` : ''}
    </article>`;
  }

  function renderDashboard() {
    const m = estadoAdmin.metricas;
    if (!m) return '<p>Carregando indicadores...</p>';
    return `<div class="admin-topo">
        <div><small>Visão geral</small><h1>Painel administrativo</h1></div>
        <button type="button" class="principal" data-admin-aba="produtos">Gerenciar produtos</button>
      </div>
      <div class="admin-kpis">
        ${cardMetrica('Produtos ativos', m.produtos_ativos, m.produtos_inativos ? `${m.produtos_inativos} inativo(s)` : 'Catálogo publicado')}
        ${cardMetrica('Sem estoque', m.sem_estoque, 'Ativos com 0 un.', m.sem_estoque > 0 ? 'kpi-alerta' : '')}
        ${cardMetrica('Estoque baixo', m.estoque_baixo, 'Entre 1 e 5 un.', m.estoque_baixo > 0 ? 'kpi-aviso' : '')}
        ${cardMetrica('Pedidos registrados', m.total_pedidos, `${m.pedidos_em_andamento || 0} em andamento`)}
        ${cardMetrica('Volume simulado', dinheiro(m.total_simulado_centavos), 'Valores fictícios (acadêmico)')}
        ${cardMetrica('Clientes', m.total_clientes, 'Contas cadastradas')}
        ${cardMetrica('Mensagens pendentes', m.mensagens_pendentes, 'Recebidas ou em atendimento', m.mensagens_pendentes > 0 ? 'kpi-aviso' : '')}
      </div>`;
  }

  function renderLayout(conteudoAba) {
    const avisoHtml = estadoAdmin.aviso.texto
      ? `<div id="admin-aviso" class="status-contato status-${estadoAdmin.aviso.tipo}" role="status" aria-live="polite">${escapar(estadoAdmin.aviso.texto)}</div>`
      : '<div id="admin-aviso" class="status-contato" role="status" aria-live="polite"></div>';

    return `<div class="admin-shell">
      <aside class="admin-sidebar" aria-label="Navegação administrativa">
        <small>Administração</small>
        <div class="admin-nav" role="navigation" aria-label="Seções do painel">
          <button type="button" data-admin-aba="dashboard" aria-current="${estadoAdmin.aba === 'dashboard' ? 'page' : 'false'}">Dashboard</button>
          <button type="button" data-admin-aba="produtos" aria-current="${estadoAdmin.aba === 'produtos' ? 'page' : 'false'}">Produtos</button>
          <button type="button" data-admin-aba="pedidos" aria-current="${estadoAdmin.aba === 'pedidos' ? 'page' : 'false'}">Pedidos</button>
          <button type="button" data-admin-aba="clientes" aria-current="${estadoAdmin.aba === 'clientes' ? 'page' : 'false'}">Clientes</button>
          <button type="button" data-admin-aba="atendimento" aria-current="${estadoAdmin.aba === 'atendimento' ? 'page' : 'false'}">Atendimento</button>
          <a href="#inicio" class="admin-voltar">← Voltar à loja</a>
        </div>
      </aside>
      <section class="painel admin-conteudo">
        ${avisoHtml}
        ${renderReauth()}
        ${conteudoAba}
      </section>
    </div>`;
  }

  function renderBloqueado(titulo, mensagem, mostrarLogin) {
    return `<section class="painel institucional">
      <small>Administração</small>
      <h1>${escapar(titulo)}</h1>
      <div class="status-contato status-aviso">${escapar(mensagem)}</div>
      <div class="acoes-rodape">
        ${mostrarLogin ? '<a class="acao principal" href="#conta">Ir para Minha conta</a>' : ''}
        <a class="link" href="#inicio">Voltar à loja</a>
      </div>
    </section>`;
  }

  root.NexoAdminInterno.painel = { renderDashboard, renderLayout, renderBloqueado };
})(typeof window !== 'undefined' ? window : globalThis);
