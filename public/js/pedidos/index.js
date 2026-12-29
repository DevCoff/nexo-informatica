'use strict';
(function (root) {
  const { api, enderecos, checkout, historico } = root.NexoPedidosInterno;

  root.NexoPedidos = {
    montarEnderecos: enderecos.montarEnderecos,
    montarCheckout: checkout.montarCheckout,
    montarPedidos: historico.montarPedidos,
    validarEnderecoCliente: enderecos.validarEnderecoCliente,
    limparCache: api.limparCache
  };
})(typeof window !== 'undefined' ? window : globalThis);
