'use strict';
(function (root) {
  async function lerJsonSeguro(res) {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  async function obterJson(url, opcoes = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: opcoes.cache || 'default'
    });
    const dados = await lerJsonSeguro(res);
    if (dados?.csrf && typeof opcoes.aoAtualizarCsrf === 'function') {
      opcoes.aoAtualizarCsrf(String(dados.csrf));
    }
    return { status: res.status, ok: res.ok, dados };
  }

  async function enviarJson(url, payload, opcoes = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (typeof opcoes.csrf === 'string' && opcoes.csrf !== '') {
      headers['X-CSRF-Token'] = opcoes.csrf;
    } else if (opcoes.incluirCsrfVazio) {
      headers['X-CSRF-Token'] = '';
    }
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(payload)
    });
    const dados = await lerJsonSeguro(res);
    if (dados?.csrf && typeof opcoes.aoAtualizarCsrf === 'function') {
      opcoes.aoAtualizarCsrf(String(dados.csrf));
    }
    return { status: res.status, ok: res.ok, dados };
  }

  root.NexoHttp = { obterJson, enviarJson };
})(typeof window !== 'undefined' ? window : globalThis);
