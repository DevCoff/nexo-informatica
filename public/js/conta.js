'use strict';
(function (root) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const SENHA_MIN = 12;
  const olhoAberto = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const olhoFechado = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3L21 21M10.6 10.7A3 3 0 0 0 13.3 13.4M9.9 5.2A10.5 10.5 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.3M6.6 6.6A17.6 17.6 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.5-1"/></svg>';

  const sessao = {
    carregada: false,
    bancoDisponivel: false,
    autenticado: false,
    usuario: null,
    csrf: ''
  };

  const CHAVE_LOGOUT_PENDENTE = 'nexo-logout-pendente';
  let abaAtiva = 'login';
  let ocupada = false;
  let logoutPendente = false;
  let avisoSessao = { tipo: '', texto: '' };
  let canalSessao = null;
  let callbackSyncLogout = null;
  let syncIniciada = false;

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
    root.NexoPedidos?.limparCache?.();
    root.NexoAdmin?.limparEstado?.();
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

  function escapar(s) {
    return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function campoSenha(id, name, label, autocomplete) {
    return `<div class="campo">
      <label for="${id}">${label}</label>
      <div class="campo-senha">
        <input id="${id}" name="${name}" type="password" autocomplete="${autocomplete}" maxlength="128" required aria-describedby="erro-${id}">
        <button type="button" class="toggle-senha" data-ver-senha="${id}" aria-label="Mostrar ${label.toLowerCase()}" aria-pressed="false">${olhoAberto}</button>
      </div>
      <p class="erro-campo" id="erro-${id}" role="alert"></p>
    </div>`;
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

  async function requisicao(url, payload) {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': sessao.csrf
      },
      body: JSON.stringify(payload)
    });
    let dados = null;
    try { dados = await res.json(); } catch {}
    if (dados?.csrf) sessao.csrf = String(dados.csrf);
    return { status: res.status, dados };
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

  function render(hooks) {
    if (typeof document !== 'undefined' && document.body?.dataset?.modo === 'portatil') {
      return `<section class="painel institucional">
        <small>Conta</small>
        <h1>Minha conta</h1>
        <div class="status-contato status-aviso">Os recursos de cadastro, login e sincronização de favoritos exigem o servidor online com banco de dados e estão indisponíveis na versão portátil demonstrativa.</div>
        <p class="lead">Você continua podendo explorar o catálogo, salvar favoritos localmente, usar o carrinho e simular pedidos como visitante.</p>
        <div class="acoes-rodape"><a class="acao principal" href="#catalogo">Explorar catálogo</a></div>
      </section>`;
    }

    if (sessao.carregada && !sessao.bancoDisponivel && !logoutPendente) {
      return `<section class="painel institucional">
        <small>Conta</small>
        <h1>Minha conta</h1>
        <div class="status-contato status-aviso">Os recursos de conta exigem conexão com o banco de dados, indisponível neste ambiente.</div>
        <p class="lead">A navegação, o carrinho, os favoritos locais e a simulação de pedidos continuam funcionando normalmente como visitante.</p>
        <div class="acoes-rodape"><a class="acao principal" href="#catalogo">Explorar catálogo</a></div>
      </section>`;
    }

    if (sessao.autenticado && sessao.usuario) {
      return `<section class="painel institucional">
        <small>Minha conta</small>
        <div class="conta-topo">
          <div>
            <h1>Olá, ${escapar(sessao.usuario.nome)}</h1>
            <p class="conta-email">${escapar(sessao.usuario.email)}</p>
          </div>
          <button type="button" id="conta-sair" class="botao-secundario">Sair</button>
        </div>
        <div id="conta-status-geral" class="status-contato" role="status" aria-live="polite"></div>

        <form id="form-perfil" class="form-contato bloco-conta" novalidate>
          <h2>Dados do perfil</h2>
          <div class="campo">
            <label for="perfil-nome">Nome</label>
            <input id="perfil-nome" name="nome" type="text" maxlength="120" autocomplete="name" required value="${escapar(sessao.usuario.nome)}" aria-describedby="erro-perfil-nome">
            <p class="erro-campo" id="erro-perfil-nome" role="alert"></p>
          </div>
          <div class="campo">
            <label for="perfil-email">E-mail</label>
            <input id="perfil-email" name="email" type="email" maxlength="160" autocomplete="email" required value="${escapar(sessao.usuario.email)}" aria-describedby="erro-perfil-email">
            <p class="erro-campo" id="erro-perfil-email" role="alert"></p>
          </div>
          <div id="perfil-status" class="status-contato" role="status" aria-live="polite"></div>
          <button type="submit" id="perfil-salvar" class="principal">Salvar perfil</button>
        </form>

        <form id="form-senha" class="form-contato bloco-conta" novalidate>
          <h2>Alterar senha</h2>
          <p class="dica-campo">Informe sua senha atual e escolha uma nova senha com pelo menos ${SENHA_MIN} caracteres (frases e colagem são permitidas).</p>
          ${campoSenha('senha-atual', 'senha_atual', 'Senha atual', 'current-password')}
          ${campoSenha('nova-senha', 'nova_senha', 'Nova senha', 'new-password')}
          ${campoSenha('nova-confirmacao', 'confirmacao', 'Confirmar nova senha', 'new-password')}
          <div id="senha-status" class="status-contato" role="status" aria-live="polite"></div>
          <button type="submit" id="senha-salvar" class="principal">Atualizar senha</button>
        </form>

        <div id="conta-enderecos" class="bloco-conta"></div>

        ${sessao.usuario.papel === 'cliente' ? `
          <form id="form-excluir-conta" class="form-contato bloco-conta zona-perigo" novalidate>
            <h2>Excluir minha conta</h2>
            <p class="dica-campo">Esta ação encerra sua sessão e remove definitivamente seus dados cadastrais, endereços e favoritos. Eventuais pedidos simulados anteriores permanecem apenas sem vínculo com seu endereço pessoal.</p>
            <div class="campo">
              <label for="excluir-confirmacao">Digite EXCLUIR para confirmar</label>
              <input id="excluir-confirmacao" name="confirmacao_texto" type="text" maxlength="20" autocomplete="off" required placeholder="EXCLUIR" aria-describedby="erro-excluir-confirmacao">
              <p class="erro-campo" id="erro-excluir-confirmacao" role="alert"></p>
            </div>
            ${campoSenha('excluir-senha', 'senha_atual', 'Senha atual para confirmar', 'current-password')}
            <div id="excluir-status" class="status-contato" role="status" aria-live="polite"></div>
            <button type="submit" id="excluir-enviar" class="botao-perigo">Excluir minha conta definitivamente</button>
          </form>
        ` : `
          <div class="bloco-conta">
            <h2>Gerenciamento da conta administrativa</h2>
            <p class="dica-campo">Contas administrativas não podem ser excluídas pela interface da loja.</p>
          </div>
        `}

        <div class="acoes-rodape">
          ${sessao.usuario.papel === 'admin' ? '<a class="acao principal" href="#admin">Abrir painel admin</a>' : ''}
          ${hooks?.temItensCarrinho?.() ? '<a class="acao principal" href="#revisao">Ir para o checkout</a>' : ''}
          <a class="link" href="#pedidos">Meus pedidos</a>
          <a class="link" href="#salvos">Ver meus favoritos</a>
          <a class="link" href="#catalogo">Voltar ao catálogo</a>
        </div>
      </section>`;
    }

    const ehLogin = abaAtiva === 'login';
    const bannerAviso = logoutPendente
      ? `<div id="conta-logout-pendente" class="status-contato status-aviso bloco-logout-pendente" role="alert">
          <span>${escapar(avisoSessao.texto || 'Encerramento no servidor pendente por falha de conexão. A área privada foi bloqueada neste dispositivo.')}</span>
          <button type="button" id="conta-retentar-logout" class="botao-secundario">Tentar encerrar sessão novamente</button>
        </div>`
      : (avisoSessao.texto
        ? `<div id="conta-aviso-sessao" class="status-contato status-${escapar(avisoSessao.tipo || 'aviso')}" role="status" aria-live="polite">${escapar(avisoSessao.texto)}</div>`
        : '');
    return `<section class="painel institucional">
      <small>Minha conta</small>
      <h1>${ehLogin ? 'Entrar na sua conta' : 'Criar conta de cliente'}</h1>
      <p class="lead">Acesse seus favoritos sincronizados entre dispositivos ou continue navegando e simulando pedidos como visitante.</p>
      ${bannerAviso}

      <div class="abas-conta" role="tablist" aria-label="Opções de acesso">
        <button type="button" role="tab" id="tab-login" data-aba="login" aria-selected="${ehLogin}">Entrar</button>
        <button type="button" role="tab" id="tab-cadastro" data-aba="cadastro" aria-selected="${!ehLogin}">Criar conta</button>
      </div>

      ${ehLogin ? `
        <form id="form-login" class="form-contato" novalidate>
          <div class="campo">
            <label for="login-email">E-mail</label>
            <input id="login-email" name="email" type="email" maxlength="160" autocomplete="email" required aria-describedby="erro-login-email">
            <p class="erro-campo" id="erro-login-email" role="alert"></p>
          </div>
          ${campoSenha('login-senha', 'senha', 'Senha', 'current-password')}
          <div id="login-status" class="status-contato" role="status" aria-live="polite"></div>
          <button type="submit" id="login-enviar" class="principal">Entrar</button>
        </form>
      ` : `
        <div class="status-contato status-aviso aviso-academico">Demonstração acadêmica: utilize dados fictícios e uma senha exclusiva com pelo menos ${SENHA_MIN} caracteres (frases com espaços e colagem são permitidas).</div>
        <form id="form-cadastro" class="form-contato" novalidate>
          <div class="campo">
            <label for="cad-nome">Nome</label>
            <input id="cad-nome" name="nome" type="text" maxlength="120" autocomplete="name" required aria-describedby="erro-cad-nome">
            <p class="erro-campo" id="erro-cad-nome" role="alert"></p>
          </div>
          <div class="campo">
            <label for="cad-email">E-mail</label>
            <input id="cad-email" name="email" type="email" maxlength="160" autocomplete="email" required aria-describedby="erro-cad-email">
            <p class="erro-campo" id="erro-cad-email" role="alert"></p>
          </div>
          ${campoSenha('cad-senha', 'senha', 'Senha', 'new-password')}
          ${campoSenha('cad-confirmacao', 'confirmacao', 'Confirmar senha', 'new-password')}
          <div id="cad-status" class="status-contato" role="status" aria-live="polite"></div>
          <button type="submit" id="cad-enviar" class="principal">Criar conta</button>
        </form>
      `}

      <div class="acoes-rodape">
        <a class="link" href="#catalogo">Continuar como visitante</a>
      </div>
    </section>`;
  }

  function definirErros(form, mapaCampos, erros) {
    let primeiro = null;
    for (const [chave, idInput] of Object.entries(mapaCampos)) {
      const input = form.querySelector('#' + idInput);
      const saida = form.querySelector('#erro-' + idInput);
      const msg = erros[chave] || '';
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

  function definirStatus(el, tipo, msg) {
    if (!el) return;
    el.className = 'status-contato' + (tipo ? ' status-' + tipo : '');
    el.textContent = msg;
  }

  function vincular(container, hooks) {
    container.querySelectorAll('[data-aba]').forEach(btn => {
      btn.addEventListener('click', () => {
        abaAtiva = btn.dataset.aba;
        hooks.reRender();
      });
    });

    container.querySelectorAll('[data-ver-senha]').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = container.querySelector('#' + btn.dataset.verSenha);
        if (!input) return;
        const mostrar = input.type === 'password';
        input.type = mostrar ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(mostrar));
        btn.setAttribute('aria-label', (mostrar ? 'Ocultar' : 'Mostrar') + ' senha');
        btn.innerHTML = mostrar ? olhoFechado : olhoAberto;
      });
    });

    const formLogin = container.querySelector('#form-login');
    if (formLogin) {
      formLogin.addEventListener('submit', async e => {
        e.preventDefault();
        if (ocupada) return;
        const email = formLogin.querySelector('#login-email').value.trim();
        const senha = formLogin.querySelector('#login-senha').value;
        const statusEl = formLogin.querySelector('#login-status');
        const erros = {};
        if (!email || !emailRegex.test(email)) erros.email = 'Informe um endereço de e-mail válido.';
        if (!senha) erros.senha = 'Informe sua senha.';
        const foco = definirErros(formLogin, { email: 'login-email', senha: 'login-senha' }, erros);
        if (foco) { foco.focus?.(); return; }

        const btn = formLogin.querySelector('#login-enviar');
        ocupada = true;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.textContent = 'Entrando...';
        definirStatus(statusEl, '', '');

        try {
          const { status, dados } = await requisicao('conta.php', {
            acao: 'login',
            email,
            senha,
            favoritos_locais: hooks.obterFavoritosLocais()
          });
          if (status === 200 && dados?.ok && dados.usuario) {
            sessao.autenticado = true;
            sessao.usuario = dados.usuario;
            definirFlagLogoutPendente(false);
            avisoSessao = { tipo: '', texto: '' };
            hooks.aoEntrar(Array.isArray(dados.favoritos) ? dados.favoritos : []);
            hooks.reRender();
          } else {
            definirStatus(statusEl, 'erro', dados?.mensagem || 'E-mail ou senha inválidos.');
          }
        } catch {
          definirStatus(statusEl, 'erro', 'Não foi possível conectar ao servidor agora.');
        } finally {
          ocupada = false;
          if (btn.isConnected) {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
            btn.textContent = 'Entrar';
          }
        }
      });
    }

    const formCad = container.querySelector('#form-cadastro');
    if (formCad) {
      formCad.addEventListener('submit', async e => {
        e.preventDefault();
        if (ocupada) return;
        const nome = formCad.querySelector('#cad-nome').value.trim();
        const email = formCad.querySelector('#cad-email').value.trim();
        const senha = formCad.querySelector('#cad-senha').value;
        const confirmacao = formCad.querySelector('#cad-confirmacao').value;
        const statusEl = formCad.querySelector('#cad-status');
        const mapa = { nome: 'cad-nome', email: 'cad-email', senha: 'cad-senha', confirmacao: 'cad-confirmacao' };
        const erros = {};
        if (nome.length < 2) erros.nome = 'Informe pelo menos 2 caracteres.';
        if (!emailRegex.test(email)) erros.email = 'Informe um endereço de e-mail válido.';
        if (senha.length < SENHA_MIN || !senha.trim()) erros.senha = `Use pelo menos ${SENHA_MIN} caracteres (frases são permitidas).`;
        if (confirmacao !== senha) erros.confirmacao = 'As senhas não coincidem.';
        const foco = definirErros(formCad, mapa, erros);
        if (foco) { foco.focus?.(); return; }

        const btn = formCad.querySelector('#cad-enviar');
        ocupada = true;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.textContent = 'Criando conta...';
        definirStatus(statusEl, '', '');

        try {
          const { status, dados } = await requisicao('conta.php', {
            acao: 'cadastro',
            nome,
            email,
            senha,
            confirmacao,
            favoritos_locais: hooks.obterFavoritosLocais()
          });
          if (status === 201 && dados?.ok && dados.usuario) {
            sessao.autenticado = true;
            sessao.usuario = dados.usuario;
            definirFlagLogoutPendente(false);
            avisoSessao = { tipo: '', texto: '' };
            hooks.aoEntrar(Array.isArray(dados.favoritos) ? dados.favoritos : []);
            hooks.reRender();
          } else {
            const f = definirErros(formCad, mapa, dados?.erros || {});
            definirStatus(statusEl, 'erro', dados?.mensagem || 'Não foi possível concluir o cadastro.');
            f?.focus?.();
          }
        } catch {
          definirStatus(statusEl, 'erro', 'Não foi possível conectar ao servidor agora.');
        } finally {
          ocupada = false;
          if (btn.isConnected) {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
            btn.textContent = 'Criar conta';
          }
        }
      });
    }

    const btnSair = container.querySelector('#conta-sair');
    if (btnSair) {
      btnSair.addEventListener('click', async () => {
        if (ocupada) return;
        ocupada = true;
        btnSair.disabled = true;
        btnSair.textContent = 'Saindo...';
        let confirmado = false;
        let erroMsg = '';
        try {
          const { status, dados } = await requisicao('conta.php', { acao: 'logout' });
          if (status === 200 && dados?.ok) {
            confirmado = true;
          } else {
            erroMsg = dados?.mensagem || 'Não foi possível confirmar o encerramento da sessão no servidor.';
          }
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
      });
    }

    const btnRetentarLogout = container.querySelector('#conta-retentar-logout');
    if (btnRetentarLogout) {
      btnRetentarLogout.addEventListener('click', async () => {
        if (ocupada) return;
        ocupada = true;
        btnRetentarLogout.disabled = true;
        btnRetentarLogout.textContent = 'Encerrando...';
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
      });
    }

    const formPerfil = container.querySelector('#form-perfil');
    if (formPerfil) {
      formPerfil.addEventListener('submit', async e => {
        e.preventDefault();
        if (ocupada) return;
        const nome = formPerfil.querySelector('#perfil-nome').value.trim();
        const email = formPerfil.querySelector('#perfil-email').value.trim();
        const statusEl = formPerfil.querySelector('#perfil-status');
        const mapa = { nome: 'perfil-nome', email: 'perfil-email' };
        const erros = {};
        if (nome.length < 2) erros.nome = 'Informe pelo menos 2 caracteres.';
        if (!emailRegex.test(email)) erros.email = 'Informe um endereço de e-mail válido.';
        const foco = definirErros(formPerfil, mapa, erros);
        if (foco) { foco.focus?.(); return; }

        const btn = formPerfil.querySelector('#perfil-salvar');
        ocupada = true;
        btn.disabled = true;
        btn.textContent = 'Salvando...';
        definirStatus(statusEl, '', '');

        try {
          const { status, dados } = await requisicao('conta.php', { acao: 'perfil', nome, email });
          if (status === 200 && dados?.ok && dados.usuario) {
            sessao.usuario = dados.usuario;
            hooks.atualizarMenuConta();
            const h1 = container.querySelector('h1');
            const mail = container.querySelector('.conta-email');
            if (h1) h1.textContent = 'Olá, ' + dados.usuario.nome;
            if (mail) mail.textContent = dados.usuario.email;
            definirStatus(statusEl, 'sucesso', dados.mensagem || 'Dados do perfil atualizados.');
          } else if (status === 401) {
            limparEstadoLocal({ tipo: 'aviso', texto: dados?.mensagem || 'Sua sessão expirou. Entre novamente.' });
            hooks.aoSair(false);
            hooks.reRender();
          } else {
            const f = definirErros(formPerfil, mapa, dados?.erros || {});
            definirStatus(statusEl, 'erro', dados?.mensagem || 'Não foi possível atualizar o perfil.');
            f?.focus?.();
          }
        } catch {
          definirStatus(statusEl, 'erro', 'Erro ao conectar ao servidor.');
        } finally {
          ocupada = false;
          if (btn.isConnected) {
            btn.disabled = false;
            btn.textContent = 'Salvar perfil';
          }
        }
      });
    }

    const formSenha = container.querySelector('#form-senha');
    if (formSenha) {
      formSenha.addEventListener('submit', async e => {
        e.preventDefault();
        if (ocupada) return;
        const senha_atual = formSenha.querySelector('#senha-atual').value;
        const nova_senha = formSenha.querySelector('#nova-senha').value;
        const confirmacao = formSenha.querySelector('#nova-confirmacao').value;
        const statusEl = formSenha.querySelector('#senha-status');
        const mapa = { senha_atual: 'senha-atual', nova_senha: 'nova-senha', confirmacao: 'nova-confirmacao' };
        const erros = {};
        if (!senha_atual) erros.senha_atual = 'Informe sua senha atual.';
        if (nova_senha.length < SENHA_MIN || !nova_senha.trim()) erros.nova_senha = `Use pelo menos ${SENHA_MIN} caracteres (frases são permitidas).`;
        if (confirmacao !== nova_senha) erros.confirmacao = 'As senhas não coincidem.';
        const foco = definirErros(formSenha, mapa, erros);
        if (foco) { foco.focus?.(); return; }

        const btn = formSenha.querySelector('#senha-salvar');
        ocupada = true;
        btn.disabled = true;
        btn.textContent = 'Atualizando...';
        definirStatus(statusEl, '', '');

        try {
          const { status, dados } = await requisicao('conta.php', { acao: 'senha', senha_atual, nova_senha, confirmacao });
          if (status === 200 && dados?.ok) {
            formSenha.reset();
            definirErros(formSenha, mapa, {});
            definirStatus(statusEl, 'sucesso', dados.mensagem || 'Senha alterada com sucesso.');
          } else if (status === 401) {
            limparEstadoLocal({ tipo: 'aviso', texto: dados?.mensagem || 'Sua sessão expirou. Entre novamente.' });
            hooks.aoSair(false);
            hooks.reRender();
          } else {
            const f = definirErros(formSenha, mapa, dados?.erros || {});
            definirStatus(statusEl, 'erro', dados?.mensagem || 'Não foi possível alterar a senha.');
            f?.focus?.();
          }
        } catch {
          definirStatus(statusEl, 'erro', 'Erro ao conectar ao servidor.');
        } finally {
          ocupada = false;
          if (btn.isConnected) {
            btn.disabled = false;
            btn.textContent = 'Atualizar senha';
          }
        }
      });
    }

    const formExcluir = container.querySelector('#form-excluir-conta');
    if (formExcluir) {
      formExcluir.addEventListener('submit', async e => {
        e.preventDefault();
        if (ocupada) return;
        const confirmacao_texto = formExcluir.querySelector('#excluir-confirmacao').value.trim();
        const senha_atual = formExcluir.querySelector('#excluir-senha').value;
        const statusEl = formExcluir.querySelector('#excluir-status');
        const mapa = { confirmacao_texto: 'excluir-confirmacao', senha_atual: 'excluir-senha' };
        const erros = {};
        if (confirmacao_texto.toUpperCase() !== 'EXCLUIR') {
          erros.confirmacao_texto = 'Digite exatamente EXCLUIR para confirmar.';
        }
        if (!senha_atual) {
          erros.senha_atual = 'Informe sua senha atual para confirmar.';
        }
        const foco = definirErros(formExcluir, mapa, erros);
        if (foco) { foco.focus?.(); return; }

        const btn = formExcluir.querySelector('#excluir-enviar');
        ocupada = true;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.textContent = 'Excluindo conta...';
        definirStatus(statusEl, '', '');

        try {
          const { status, dados } = await requisicao('conta.php', {
            acao: 'excluir_conta',
            confirmacao_texto,
            senha_atual
          });
          if (status === 200 && dados?.ok) {
            definirFlagLogoutPendente(false);
            limparEstadoLocal({
              tipo: 'sucesso',
              texto: dados.mensagem || 'Sua conta foi excluída e seus dados pessoais vinculados foram removidos.'
            });
            notificarAbas('logout');
            hooks.aoSair(false);
            hooks.reRender();
          } else if (status === 401) {
            limparEstadoLocal({ tipo: 'aviso', texto: dados?.mensagem || 'Sua sessão expirou. Entre novamente.' });
            hooks.aoSair(false);
            hooks.reRender();
          } else {
            const f = definirErros(formExcluir, mapa, dados?.erros || {});
            definirStatus(statusEl, 'erro', dados?.mensagem || 'Não foi possível excluir a conta.');
            f?.focus?.();
          }
        } catch {
          definirStatus(statusEl, 'erro', 'Não foi possível conectar ao servidor agora.');
        } finally {
          ocupada = false;
          if (btn.isConnected) {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
            btn.textContent = 'Excluir minha conta definitivamente';
          }
        }
      });
    }

    const boxEnderecos = container.querySelector('#conta-enderecos');
    if (boxEnderecos && root.NexoPedidos && sessao.autenticado) {
      root.NexoPedidos.montarEnderecos(boxEnderecos, { prefixo: 'conta-end' });
    }
  }

  function estadoSessao() {
    return { autenticado: sessao.autenticado, usuario: sessao.usuario, bancoDisponivel: sessao.bancoDisponivel };
  }

  function csrf() {
    return sessao.csrf;
  }

  function definirCsrf(token) {
    if (token) sessao.csrf = String(token);
  }

  function estaLogoutPendente() {
    return logoutPendente || lerFlagLogoutPendente();
  }

  root.NexoConta = {
    carregarSessao,
    alternarFavoritoRemoto,
    render,
    vincular,
    estadoSessao,
    csrf,
    definirCsrf,
    limparEstadoLocal,
    iniciarSincronizacaoAbas,
    estaLogoutPendente
  };
})(typeof window !== 'undefined' ? window : globalThis);
