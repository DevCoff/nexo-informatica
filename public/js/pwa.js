'use strict';
(function (root) {
  let eventoInstalacao = null;
  let jaInstalado = false;
  let onlineConfirmado = true;

  function ehPortatilOuArquivo() {
    if (typeof document !== 'undefined' && document.body?.dataset?.modo === 'portatil') return true;
    if (typeof location !== 'undefined' && location.protocol === 'file:') return true;
    return false;
  }

  function detectarInstalado() {
    try {
      return Boolean(
        root.matchMedia?.('(display-mode: standalone)')?.matches ||
        root.navigator?.standalone === true
      );
    } catch {
      return false;
    }
  }

  function detectarIosSafari() {
    const ua = String(root.navigator?.userAgent || '');
    const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && (root.navigator?.maxTouchPoints || 0) > 1);
    const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    return ios && safari;
  }

  function atualizarBotaoInstalar() {
    if (typeof document === 'undefined' || !document.querySelector) return;
    const btn = document.querySelector('#menu-instalar');
    const blocoIos = document.querySelector('#ios-instalar');
    if (!btn) return;

    if (ehPortatilOuArquivo() || jaInstalado) {
      btn.hidden = true;
      if (blocoIos) blocoIos.hidden = true;
      return;
    }

    if (eventoInstalacao || detectarIosSafari()) {
      btn.hidden = false;
    } else {
      btn.hidden = true;
      if (blocoIos) blocoIos.hidden = true;
    }
  }

  async function testarConectividadeReal() {
    if (ehPortatilOuArquivo()) return true;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    try {
      const r = await fetch('manifest.webmanifest?ping=' + Date.now(), { cache: 'no-store' });
      return r.ok;
    } catch {
      return false;
    }
  }

  function atualizarBarraRede(online, mensagemPersonalizada = '') {
    onlineConfirmado = online;
    if (typeof document === 'undefined' || !document.querySelector || ehPortatilOuArquivo()) return;
    const barra = document.querySelector('#barra-rede');
    if (!barra) return;
    if (online) {
      barra.hidden = true;
      barra.innerHTML = '';
      return;
    }
    const texto = mensagemPersonalizada || 'Sem conexão com a internet. Seu carrinho local continua salvo; operações online exigem rede.';
    barra.hidden = false;
    barra.innerHTML = `<div class="rede-inner">
      <span>${texto}</span>
      <button type="button" id="rede-tentar" class="botao-secundario">Tentar novamente</button>
    </div>`;
    const btn = barra.querySelector('#rede-tentar');
    if (btn) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Verificando...';
        const voltou = await testarConectividadeReal();
        if (voltou) {
          atualizarBarraRede(true);
          root.NexoAvisar?.('Conexão restabelecida.');
          root.NexoRecarregarCatalogo?.();
        } else {
          btn.disabled = false;
          btn.textContent = 'Tentar novamente';
          root.NexoAvisar?.('Ainda sem conexão com a internet.');
        }
      });
    }
  }

  function inicializar() {
    if (typeof document === 'undefined' || ehPortatilOuArquivo()) return;

    jaInstalado = detectarInstalado();
    atualizarBotaoInstalar();

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      atualizarBarraRede(false);
    }

    root.addEventListener?.('offline', () => {
      atualizarBarraRede(false);
    });

    root.addEventListener?.('online', async () => {
      const ok = await testarConectividadeReal();
      if (ok) {
        const estavaOffline = !onlineConfirmado;
        atualizarBarraRede(true);
        if (estavaOffline) {
          root.NexoAvisar?.('Conexão restabelecida.');
        }
      }
    });

    root.addEventListener?.('beforeinstallprompt', event => {
      event.preventDefault();
      eventoInstalacao = event;
      atualizarBotaoInstalar();
    });

    root.addEventListener?.('appinstalled', () => {
      jaInstalado = true;
      eventoInstalacao = null;
      atualizarBotaoInstalar();
      root.NexoAvisar?.('Aplicativo Nexo instalado.');
    });

    const btnInstalar = document.querySelector('#menu-instalar');
    const blocoIos = document.querySelector('#ios-instalar');
    if (btnInstalar) {
      btnInstalar.addEventListener('click', async () => {
        if (eventoInstalacao) {
          eventoInstalacao.prompt();
          try {
            const escolha = await eventoInstalacao.userChoice;
            if (escolha?.outcome === 'accepted') {
              jaInstalado = true;
            }
          } catch {}
          eventoInstalacao = null;
          atualizarBotaoInstalar();
          return;
        }
        if (blocoIos) {
          blocoIos.hidden = !blocoIos.hidden;
        }
      });
    }

    // Registro do Service Worker apenas em origem HTTP/HTTPS suportada (nunca em file://)
    const protocoloOk = typeof location !== 'undefined' && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
    if (protocoloOk && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' })
        .then(reg => {
          reg.addEventListener('updatefound', () => {
            const novo = reg.installing;
            if (!novo) return;
            novo.addEventListener('statechange', () => {
              if (novo.state === 'installed' && navigator.serviceWorker.controller) {
                root.NexoAvisar?.('Nova versão disponível. Atualize a página quando desejar.');
              }
            });
          });
        })
        .catch(() => {});
    }
  }

  function estaOffline() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  root.NexoPwa = { inicializar, testarConectividadeReal, atualizarBarraRede, estaOffline };
})(typeof window !== 'undefined' ? window : globalThis);
