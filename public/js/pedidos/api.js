'use strict';
(function (root) {
  const { obterJson, enviarJson } = root.NexoHttp;

  let enderecosCache = [];
  let avisoGlobalPedidos = '';
  let geracao = 0;

  function obterCsrf() {
    return root.NexoConta?.csrf?.() || '';
  }

  function salvarCsrf(token) {
    if (token && root.NexoConta?.definirCsrf) {
      root.NexoConta.definirCsrf(String(token));
    }
  }

  function gerarChaveIdempotencia() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'chk_' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
    }
    return 'chk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
  }

  function proximaGeracao() {
    return ++geracao;
  }

  function ehGeracaoVigente(g, container, hashEsperado) {
    if (g !== geracao) return false;
    if (root.NexoConta?.estaLogoutPendente?.()) return false;
    if (!root.NexoConta?.estadoSessao?.().autenticado) return false;
    if (container && container.isConnected === false) return false;
    if (hashEsperado && typeof location !== 'undefined' && location.hash !== hashEsperado) return false;
    return true;
  }

  async function apiGet(url) {
    const { status, dados } = await obterJson(url, { aoAtualizarCsrf: salvarCsrf });
    return { status, dados };
  }

  async function apiPost(url, payload) {
    const { status, dados } = await enviarJson(url, payload, {
      csrf: obterCsrf(),
      incluirCsrfVazio: true,
      aoAtualizarCsrf: salvarCsrf
    });
    return { status, dados };
  }

  function limparCache() {
    proximaGeracao();
    enderecosCache = [];
    avisoGlobalPedidos = '';
  }

  root.NexoPedidosInterno = root.NexoPedidosInterno || {};
  root.NexoPedidosInterno.api = {
    apiGet,
    apiPost,
    gerarChaveIdempotencia,
    proximaGeracao,
    geracaoAtual: () => geracao,
    ehGeracaoVigente,
    limparCache,
    obterEnderecos: () => enderecosCache,
    definirEnderecos: lista => { enderecosCache = Array.isArray(lista) ? lista : []; },
    definirAvisoGlobal: texto => { avisoGlobalPedidos = String(texto || ''); },
    consumirAvisoGlobal: () => {
      const atual = avisoGlobalPedidos;
      avisoGlobalPedidos = '';
      return atual;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
