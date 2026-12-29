'use strict';
(function (root) {
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  const ROTULO_PEDIDO = {
    simulado: 'Simulado',
    pendente: 'Pendente',
    confirmado: 'Confirmado',
    enviado: 'Enviado',
    entregue: 'Entregue',
    cancelado: 'Cancelado'
  };

  const BADGE_PEDIDO = {
    simulado: 'badge-neutro',
    pendente: 'badge-aviso',
    confirmado: 'badge-info',
    enviado: 'badge-info',
    entregue: 'badge-ok',
    cancelado: 'badge-erro'
  };

  const ROTULO_PAGAMENTO = {
    pix: 'Pix (simulado)',
    cartao: 'Cartão (simulado)'
  };

  function escapar(valor) {
    return String(valor ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  function dinheiro(centavos) {
    return moeda.format((Number(centavos) || 0) / 100);
  }

  function formatarData(valor) {
    if (!valor) return '—';
    const d = new Date(String(valor).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return String(valor);
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  root.NexoFormato = {
    escapar,
    dinheiro,
    formatarData,
    ROTULO_PEDIDO,
    BADGE_PEDIDO,
    ROTULO_PAGAMENTO
  };
})(typeof window !== 'undefined' ? window : globalThis);
