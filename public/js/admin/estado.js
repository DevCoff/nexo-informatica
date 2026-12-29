'use strict';
(function (root) {
  const estadoAdmin = {
    aba: 'dashboard',
    csrf: '',
    metricas: null,
    categorias: [],
    imagens: [],
    filtros: { q: '', categoria_id: '', status: 'todos', estoque: 'todos', pagina: 1 },
    lista: { itens: [], total: 0, pagina: 1, total_paginas: 1 },
    filtrosPedidos: { q: '', status: 'todos', pagina: 1 },
    listaPedidos: { itens: [], total: 0, pagina: 1, total_paginas: 1, transicoes: {} },
    pedidoAberto: null,
    pedidoDetalhe: null,
    carregandoPedidoDetalhe: false,
    filtrosClientes: { q: '', situacao: 'todos', pagina: 1 },
    listaClientes: { itens: [], total: 0, pagina: 1, total_paginas: 1 },
    clienteAberto: null,
    clientePedidos: [],
    carregandoClientePedidos: false,
    filtrosContatos: { q: '', situacao: 'todos', pagina: 1 },
    listaContatos: { itens: [], total: 0, pagina: 1, total_paginas: 1 },
    contatoAberto: null,
    confirmarArquivar: null,
    editando: null,
    reauthPendente: null,
    aviso: { tipo: '', texto: '' },
    ocupado: false
  };

  let timerDebounce = null;
  let geracao = 0;

  function cancelarDebounce() {
    if (timerDebounce !== null) {
      clearTimeout(timerDebounce);
      timerDebounce = null;
    }
  }

  function proximaGeracao() {
    cancelarDebounce();
    return ++geracao;
  }

  function ehGeracaoAtual(g, container) {
    if (g !== geracao) return false;
    if (root.NexoConta?.estaLogoutPendente?.()) return false;
    if (typeof location !== 'undefined' && location.hash !== '#admin') return false;
    if (container && container.isConnected === false) return false;
    return true;
  }

  function limparEstado(manterGeracao = false) {
    if (manterGeracao) cancelarDebounce();
    else proximaGeracao();
    estadoAdmin.csrf = '';
    estadoAdmin.metricas = null;
    estadoAdmin.lista = { itens: [], total: 0, pagina: 1, total_paginas: 1 };
    estadoAdmin.listaPedidos = { itens: [], total: 0, pagina: 1, total_paginas: 1, transicoes: {} };
    estadoAdmin.pedidoAberto = null;
    estadoAdmin.pedidoDetalhe = null;
    estadoAdmin.listaClientes = { itens: [], total: 0, pagina: 1, total_paginas: 1 };
    estadoAdmin.clienteAberto = null;
    estadoAdmin.clientePedidos = [];
    estadoAdmin.listaContatos = { itens: [], total: 0, pagina: 1, total_paginas: 1 };
    estadoAdmin.contatoAberto = null;
    estadoAdmin.confirmarArquivar = null;
    estadoAdmin.editando = null;
    estadoAdmin.reauthPendente = null;
    estadoAdmin.aviso = { tipo: '', texto: '' };
  }

  function renderPaginacao(atributo, pagina, totalPaginas) {
    return `<div class="admin-paginacao">
      <button type="button" class="botao-secundario" ${atributo}="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''}>Anterior</button>
      <span>Página ${pagina} de ${totalPaginas}</span>
      <button type="button" class="botao-secundario" ${atributo}="${pagina + 1}" ${pagina >= totalPaginas ? 'disabled' : ''}>Próxima</button>
    </div>`;
  }

  function vincularPaginacao(container, atributo, aoMudarPagina) {
    const prop = atributo.replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    container.querySelectorAll(`[${atributo}]`).forEach(btn => {
      btn.addEventListener('click', () => {
        aoMudarPagina(Math.max(1, Number(btn.dataset[prop])));
      });
    });
  }

  function vincularBuscaDebounced(container, seletor, aoAlterar, recarregar) {
    const campo = container.querySelector(seletor);
    if (!campo) return;
    campo.addEventListener('input', () => {
      aoAlterar(campo.value);
      cancelarDebounce();
      timerDebounce = setTimeout(() => {
        timerDebounce = null;
        recarregar().then(() => {
          const novo = container.querySelector(seletor);
          if (novo) {
            novo.focus();
            novo.setSelectionRange(novo.value.length, novo.value.length);
          }
        });
      }, 250);
    });
  }

  root.NexoAdminInterno = root.NexoAdminInterno || {};
  root.NexoAdminInterno.estado = {
    dados: estadoAdmin,
    limparEstado,
    cancelarDebounce,
    proximaGeracao,
    geracaoAtual: () => geracao,
    ehGeracaoAtual,
    renderPaginacao,
    vincularPaginacao,
    vincularBuscaDebounced
  };
})(typeof window !== 'undefined' ? window : globalThis);
