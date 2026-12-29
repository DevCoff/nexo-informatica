'use strict';
(function (root) {
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const ICONE_OLHO_ABERTO = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ICONE_OLHO_FECHADO = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3L21 21M10.6 10.7A3 3 0 0 0 13.3 13.4M9.9 5.2A10.5 10.5 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.3M6.6 6.6A17.6 17.6 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.5-1"/></svg>';

  /**
   * Exibe mensagens de erro inline por campo, atualiza aria-invalid e retorna o primeiro campo inválido.
   * Aceita:
   * - entradas como objeto { chaveErro: { input: seletor, erro: seletor } | 'id-do-input' }
   */
  function aplicarErros(form, mapaCampos, erros) {
    let primeiro = null;
    for (const [chave, destino] of Object.entries(mapaCampos)) {
      const seletorInput = typeof destino === 'string' ? '#' + destino : destino.input;
      const seletorErro = typeof destino === 'string' ? '#erro-' + destino : destino.erro;
      const input = form.querySelector(seletorInput);
      const saida = form.querySelector(seletorErro);
      const msg = (erros && erros[chave]) || '';
      if (saida) saida.textContent = msg;
      if (input) {
        if (msg) {
          input.setAttribute('aria-invalid', 'true');
          if (!primeiro) primeiro = input;
        } else {
          input.removeAttribute('aria-invalid');
        }
      }
    }
    return primeiro;
  }

  function definirStatus(el, tipo, mensagem) {
    if (!el) return;
    el.className = 'status-contato' + (tipo ? ' status-' + tipo : '');
    el.textContent = mensagem;
  }

  function vincularToggleSenha(container) {
    container.querySelectorAll('[data-ver-senha]').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = container.querySelector('#' + btn.dataset.verSenha);
        if (!input) return;
        const mostrar = input.type === 'password';
        input.type = mostrar ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(mostrar));
        btn.setAttribute('aria-label', (mostrar ? 'Ocultar' : 'Mostrar') + ' senha');
        btn.innerHTML = mostrar ? ICONE_OLHO_FECHADO : ICONE_OLHO_ABERTO;
      });
    });
  }

  root.NexoFormulario = {
    EMAIL_REGEX,
    ICONE_OLHO_ABERTO,
    ICONE_OLHO_FECHADO,
    aplicarErros,
    definirStatus,
    vincularToggleSenha
  };
})(typeof window !== 'undefined' ? window : globalThis);
