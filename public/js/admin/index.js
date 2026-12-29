'use strict';
(function (root) {
  const { estado, api, painel, produtos, pedidos, clientes, atendimento } = root.NexoAdminInterno;
  const estadoAdmin = estado.dados;

  function renderConteudoAba() {
    if (estadoAdmin.aba === 'produtos') return produtos.renderProdutos();
    if (estadoAdmin.aba === 'pedidos') return pedidos.renderPedidos();
    if (estadoAdmin.aba === 'clientes') return clientes.renderClientes();
    if (estadoAdmin.aba === 'atendimento') return atendimento.renderAtendimento();
    return painel.renderDashboard();
  }

  function vincularAbaAtiva(container, ctx) {
    if (estadoAdmin.aba === 'produtos') produtos.vincularProdutos(container, ctx);
    else if (estadoAdmin.aba === 'pedidos') pedidos.vincularPedidos(container, ctx);
    else if (estadoAdmin.aba === 'clientes') clientes.vincularClientes(container, ctx);
    else if (estadoAdmin.aba === 'atendimento') atendimento.vincularAtendimento(container, ctx);
  }

  function criarContexto(container, hooks) {
    const ctx = {
      hooks,
      desenhar() {
        estado.cancelarDebounce();
        container.innerHTML = painel.renderLayout(renderConteudoAba());
        vincularNavegacao(container, ctx);
      },
      async recarregar() {
        const g = estado.proximaGeracao();
        const r = await api.carregarDados(g);
        if (r.obsoleto || !estado.ehGeracaoAtual(g, container)) return;
        if (r.acesso !== 200) {
          container.innerHTML = painel.renderBloqueado('Acesso restrito', r.mensagem, r.acesso === 401);
          return;
        }
        ctx.desenhar();
      }
    };
    return ctx;
  }

  function vincularNavegacao(container, ctx) {
    api.vincularReauth(container, ctx);

    container.querySelectorAll('[data-admin-aba]').forEach(btn => {
      btn.addEventListener('click', () => {
        estado.cancelarDebounce();
        estadoAdmin.aba = btn.dataset.adminAba;
        estadoAdmin.aviso = { tipo: '', texto: '' };
        estadoAdmin.confirmarArquivar = null;
        ctx.recarregar();
      });
    });

    vincularAbaAtiva(container, ctx);
  }

  async function montar(container, hooks) {
    if (typeof document !== 'undefined' && document.body?.dataset?.modo === 'portatil') {
      container.innerHTML = painel.renderBloqueado(
        'Painel administrativo',
        'O painel administrativo exige o servidor PHP autenticado com banco de dados e não é simulado na versão portátil.',
        false
      );
      return;
    }

    if (root.NexoConta?.estaLogoutPendente?.()) {
      estado.limparEstado();
      container.innerHTML = painel.renderBloqueado(
        'Encerramento de sessão pendente',
        'A área administrativa está bloqueada até a confirmação do encerramento de sessão no servidor.',
        true
      );
      return;
    }

    container.innerHTML = '<section class="painel"><p>Verificando acesso administrativo...</p></section>';
    const g = estado.proximaGeracao();
    const acesso = await api.carregarDados(g);
    if (acesso.obsoleto || !estado.ehGeracaoAtual(g, container)) return;
    if (acesso.acesso !== 200) {
      container.innerHTML = painel.renderBloqueado('Acesso restrito', acesso.mensagem, acesso.acesso === 401);
      return;
    }

    criarContexto(container, hooks).desenhar();
  }

  root.NexoAdmin = {
    montar,
    parseCentavos: produtos.parseCentavos,
    limparEstado: estado.limparEstado
  };
})(typeof window !== 'undefined' ? window : globalThis);
