'use strict';
(function (root) {
  const { obterJson, enviarJson } = root.NexoHttp;

  let enderecosCache = [];
  let avisoGlobalPedidos = '';
  let geracao = 0;
  let geracaoSessao = 0;
  let checkoutChave = { assinatura: '', chave: '' };
  const confirmacoesProcessadas = new Set();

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

  function assinaturaCheckout({ endereco_id, metodo_pagamento, resultado_simulacao, itens }) {
    const lista = [...(itens || [])]
      .map(i => `${Number(i.id || i.produto_id)}:${Number(i.quantidade)}`)
      .sort()
      .join(',');
    return `${Number(endereco_id)}|${metodo_pagamento}|${resultado_simulacao}|${lista}`;
  }

  function obterChaveCheckout(assinatura) {
    if (!checkoutChave.chave || checkoutChave.assinatura !== assinatura) {
      checkoutChave = { assinatura, chave: gerarChaveIdempotencia() };
    }
    return checkoutChave.chave;
  }

  function limparChaveCheckout(chaveEsperada = '') {
    if (!chaveEsperada || checkoutChave.chave === chaveEsperada) {
      checkoutChave = { assinatura: '', chave: '' };
    }
  }

  function jaProcessouConfirmacao(chave, codigoPedido = '') {
    if (chave && confirmacoesProcessadas.has('k:' + chave)) return true;
    if (codigoPedido && confirmacoesProcessadas.has('p:' + codigoPedido)) return true;
    return false;
  }

  function marcarConfirmacaoProcessada(chave, codigoPedido = '') {
    if (chave) confirmacoesProcessadas.add('k:' + chave);
    if (codigoPedido) confirmacoesProcessadas.add('p:' + codigoPedido);
  }

  function proximaGeracao() {
    return ++geracao;
  }

  function ehSessaoVigente(gSessao) {
    if (gSessao !== geracaoSessao) return false;
    if (root.NexoConta?.estaLogoutPendente?.()) return false;
    return Boolean(root.NexoConta?.estadoSessao?.().autenticado);
  }

  function ehGeracaoVigente(g, container, hashEsperado) {
    if (g !== geracao) return false;
    if (!ehSessaoVigente(geracaoSessao)) return false;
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
    geracaoSessao++;
    proximaGeracao();
    limparChaveCheckout();
    confirmacoesProcessadas.clear();
    enderecosCache = [];
    avisoGlobalPedidos = '';
  }

  root.NexoPedidosInterno = root.NexoPedidosInterno || {};
  root.NexoPedidosInterno.api = {
    apiGet,
    apiPost,
    gerarChaveIdempotencia,
    assinaturaCheckout,
    obterChaveCheckout,
    limparChaveCheckout,
    jaProcessouConfirmacao,
    marcarConfirmacaoProcessada,
    proximaGeracao,
    geracaoAtual: () => geracao,
    geracaoSessaoAtual: () => geracaoSessao,
    ehSessaoVigente,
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
