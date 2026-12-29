'use strict';
(function (root) {
  const { enviarJson } = root.NexoHttp;
  const SENHA_MIN = 12;
  const CHAVE_LOGOUT_PENDENTE = 'nexo-logout-pendente';

  const sessao = {
    carregada: false,
    bancoDisponivel: false,
    autenticado: false,
    usuario: null,
    csrf: ''
  };

  let abaAtiva = 'login';
  let ocupada = false;
  let logoutPendente = false;
  let avisoSessao = { tipo: '', texto: '' };
  let canalSessao = null;
  let callbackSyncLogout = null;
  let syncIniciada = false;
  const limpezasAoSair = [];

  function registrarLimpezaAoSair(fn) {
    if (typeof fn === 'function' && !limpezasAoSair.includes(fn)) {
      limpezasAoSair.push(fn);
    }
  }

  function lerFlagLogoutPendente() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(CHAVE_LOGOUT_PENDENTE) === '1';
    } catch {
      return false;
    }
  }

  function definirFlagLogoutPendente(ativo) {
    logoutPendente = Boolean(ativo);
    try {
      if (typeof localStorage === 'undefined') return;
      if (logoutPendente) localStorage.setItem(CHAVE_LOGOUT_PENDENTE, '1');
      else localStorage.removeItem(CHAVE_LOGOUT_PENDENTE);
    } catch {}
  }

  logoutPendente = lerFlagLogoutPendente();

  function limparEstadoLocal(motivo) {
    sessao.autenticado = false;
    sessao.usuario = null;
    abaAtiva = 'login';
    if (motivo) avisoSessao = motivo;
    for (const fn of limpezasAoSair) {
      try { fn(); } catch {}
    }
  }

  function notificarAbas(tipo) {
    const evento = { tipo, ts: Date.now() };
    try {
      if (canalSessao) canalSessao.postMessage(evento);
    } catch {}
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('nexo-sessao-evt', JSON.stringify(evento));
      }
    } catch {}
  }

  function processarEventoAba(dados) {
    if (!dados || (dados.tipo !== 'logout' && dados.tipo !== 'logout_pendente')) return;
    const pendente = dados.tipo === 'logout_pendente' || lerFlagLogoutPendente();
    const estavaAutenticado = sessao.autenticado;
    if (!estavaAutenticado && !logoutPendente && !pendente && dados.tipo !== 'logout') return;
    logoutPendente = pendente;
    limparEstadoLocal({
      tipo: 'aviso',
      texto: pendente
        ? 'Encerramento no servidor pendente em outra aba. A área privada foi bloqueada neste navegador.'
        : 'Sua sessão foi encerrada em outra aba.'
    });
    if (!pendente && typeof fetch === 'function') {
      fetch('conta.php', { credentials: 'same-origin', cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (d?.csrf) sessao.csrf = String(d.csrf); })
        .catch(() => {});
    }
    if (estavaAutenticado || pendente) callbackSyncLogout?.();
  }

  async function requisicao(url, payload) {
    const { status, dados } = await enviarJson(url, payload, {
      csrf: sessao.csrf,
      incluirCsrfVazio: true,
      aoAtualizarCsrf: token => { sessao.csrf = token; }
    });
    return { status, dados };
  }

  async function concluirLogoutPendenteNoServidor() {
    if (!lerFlagLogoutPendente() && !logoutPendente) return false;
    try {
      const resGet = await fetch('conta.php', { credentials: 'same-origin', cache: 'no-store' });
      if (!resGet.ok) return false;
      const dadosGet = await resGet.json();
      sessao.carregada = true;
      sessao.bancoDisponivel = Boolean(dadosGet.banco_disponivel);
      if (dadosGet?.csrf) sessao.csrf = String(dadosGet.csrf);

      if (!dadosGet?.autenticado) {
        definirFlagLogoutPendente(false);
        limparEstadoLocal({ tipo: 'sucesso', texto: 'Sessão encerrada com confirmação do servidor.' });
        notificarAbas('logout');
        return true;
      }

      const { status, dados } = await requisicao('conta.php', { acao: 'logout' });
      if (status === 200 && dados?.ok) {
        definirFlagLogoutPendente(false);
        limparEstadoLocal({ tipo: 'sucesso', texto: 'Sessão encerrada com confirmação do servidor.' });
        notificarAbas('logout');
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function iniciarSincronizacaoAbas(aoReceberLogout) {
    callbackSyncLogout = aoReceberLogout;
    if (syncIniciada) return;
    syncIniciada = true;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        canalSessao = new BroadcastChannel('nexo-sessao');
        canalSessao.onmessage = e => processarEventoAba(e.data);
      }
    } catch {}
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('storage', e => {
        if (e.key === CHAVE_LOGOUT_PENDENTE) {
          if (e.newValue === '1') {
            processarEventoAba({ tipo: 'logout_pendente' });
          } else if (logoutPendente) {
            logoutPendente = false;
            avisoSessao = { tipo: 'sucesso', texto: 'Sessão encerrada com confirmação do servidor.' };
            callbackSyncLogout?.();
          }
          return;
        }
        if (e.key !== 'nexo-sessao-evt' || !e.newValue) return;
        try {
          processarEventoAba(JSON.parse(e.newValue));
        } catch {}
      });
      root.addEventListener('online', async () => {
        if (lerFlagLogoutPendente() || logoutPendente) {
          const ok = await concluirLogoutPendenteNoServidor();
          if (ok) callbackSyncLogout?.();
        }
      });
    }
  }

  async function carregarSessao() {
    if (typeof document !== 'undefined' && document.body?.dataset?.modo === 'portatil') {
      sessao.carregada = true;
      sessao.bancoDisponivel = false;
      sessao.autenticado = false;
      sessao.usuario = null;
      sessao.csrf = '';
      return { autenticado: false, usuario: null, favoritos: [], bancoDisponivel: false };
    }
    if (lerFlagLogoutPendente()) {
      logoutPendente = true;
      limparEstadoLocal({
        tipo: 'aviso',
        texto: 'Encerramento da sessão no servidor ainda pendente. A área privada permanece bloqueada neste navegador até confirmação.'
      });
      await concluirLogoutPendenteNoServidor();
      sessao.carregada = true;
      return { autenticado: false, usuario: null, favoritos: [], bancoDisponivel: sessao.bancoDisponivel || true };
    }
    try {
      const res = await fetch('conta.php', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw Error();
      const dados = await res.json();
      sessao.carregada = true;
      sessao.bancoDisponivel = Boolean(dados.banco_disponivel);
      sessao.autenticado = Boolean(dados.autenticado && dados.usuario);
      sessao.usuario = sessao.autenticado ? dados.usuario : null;
      sessao.csrf = String(dados.csrf || '');
      if (dados.sessao_expirada) {
        avisoSessao = { tipo: 'aviso', texto: dados.mensagem || 'Sua sessão expirou por inatividade. Entre novamente.' };
      } else if (sessao.autenticado) {
        definirFlagLogoutPendente(false);
      }
      return {
        autenticado: sessao.autenticado,
        usuario: sessao.usuario,
        favoritos: Array.isArray(dados.favoritos) ? dados.favoritos : [],
        bancoDisponivel: sessao.bancoDisponivel
      };
    } catch {
      sessao.carregada = true;
      sessao.bancoDisponivel = false;
      sessao.autenticado = false;
      sessao.usuario = null;
      return { autenticado: false, usuario: null, favoritos: [], bancoDisponivel: false };
    }
  }

  async function alternarFavoritoRemoto(produtoId) {
    if (!sessao.autenticado) return { ok: false };
    try {
      const { status, dados } = await requisicao('favoritos.php', { acao: 'alternar', produto_id: produtoId });
      if (status === 200 && dados?.ok) {
        return { ok: true, ativo: Boolean(dados.ativo), favoritos: Array.isArray(dados.favoritos) ? dados.favoritos : [] };
      }
      if (status === 401 && dados?.sessao_expirada) {
        limparEstadoLocal({ tipo: 'aviso', texto: dados.mensagem || 'Sua sessão expirou por inatividade. Entre novamente.' });
        callbackSyncLogout?.();
      }
      return { ok: false, mensagem: dados?.mensagem || 'Não foi possível salvar favorito.' };
    } catch {
      return { ok: false, mensagem: 'Não foi possível salvar favorito agora.' };
    }
  }

  async function encerrarSessao(btnSair, hooks) {
    if (ocupada) return;
    ocupada = true;
    btnSair.disabled = true;
    btnSair.textContent = 'Saindo...';
    let confirmado = false;
    let erroMsg = '';
    try {
      const { status, dados } = await requisicao('conta.php', { acao: 'logout' });
      if (status === 200 && dados?.ok) confirmado = true;
      else erroMsg = dados?.mensagem || 'Não foi possível confirmar o encerramento da sessão no servidor.';
    } catch {
      erroMsg = 'Sem conexão para confirmar o encerramento da sessão no servidor. A área privada foi bloqueada localmente; tente encerrar novamente ao reconectar.';
    } finally {
      ocupada = false;
      if (confirmado) {
        definirFlagLogoutPendente(false);
        limparEstadoLocal({ tipo: '', texto: '' });
        notificarAbas('logout');
        hooks.aoSair(true);
      } else {
        definirFlagLogoutPendente(true);
        limparEstadoLocal({
          tipo: 'aviso',
          texto: erroMsg || 'Encerramento no servidor pendente. A área privada foi bloqueada neste navegador.'
        });
        notificarAbas('logout_pendente');
        hooks.aoSair(false);
      }
      hooks.reRender();
    }
  }

  async function retentarLogoutPendente(btnRetentar, hooks) {
    if (ocupada) return;
    ocupada = true;
    btnRetentar.disabled = true;
    btnRetentar.textContent = 'Encerrando...';
    try {
      const ok = await concluirLogoutPendenteNoServidor();
      if (ok) {
        hooks.aoSair(true);
      } else {
        avisoSessao = {
          tipo: 'aviso',
          texto: 'Conexão ainda indisponível. A área privada segue bloqueada neste navegador.'
        };
      }
    } finally {
      ocupada = false;
      hooks.reRender();
    }
  }

  root.NexoContaInterno = root.NexoContaInterno || {};
  root.NexoContaInterno.sessao = {
    SENHA_MIN,
    carregarSessao,
    requisicao,
    alternarFavoritoRemoto,
    encerrarSessao,
    retentarLogoutPendente,
    definirFlagLogoutPendente,
    limparEstadoLocal,
    notificarAbas,
    iniciarSincronizacaoAbas,
    registrarLimpezaAoSair,
    estaLogoutPendente: () => logoutPendente || lerFlagLogoutPendente(),
    estadoSessao: () => ({ autenticado: sessao.autenticado, usuario: sessao.usuario, bancoDisponivel: sessao.bancoDisponivel }),
    obterEstadoInterno: () => ({ ...sessao, abaAtiva, logoutPendente, avisoSessao }),
    definirAbaAtiva: aba => { abaAtiva = aba; },
    definirAutenticado: usuario => {
      sessao.autenticado = true;
      sessao.usuario = usuario;
      definirFlagLogoutPendente(false);
      avisoSessao = { tipo: '', texto: '' };
    },
    atualizarUsuario: usuario => { sessao.usuario = usuario; },
    estaOcupada: () => ocupada,
    definirOcupada: valor => { ocupada = Boolean(valor); },
    csrf: () => sessao.csrf,
    definirCsrf: token => { if (token) sessao.csrf = String(token); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
