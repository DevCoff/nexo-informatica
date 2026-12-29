'use strict';
(function (root) {
  const { escapar } = root.NexoFormato;
  const { EMAIL_REGEX: emailRegex, ICONE_OLHO_ABERTO: olhoAberto, aplicarErros: definirErros, definirStatus } = root.NexoFormulario;
  const sessaoMod = root.NexoContaInterno.sessao;
  const { SENHA_MIN } = sessaoMod;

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

  function renderBannerAviso(logoutPendente, avisoSessao) {
    if (logoutPendente) {
      return `<div id="conta-logout-pendente" class="status-contato status-aviso bloco-logout-pendente" role="alert">
        <span>${escapar(avisoSessao.texto || 'Encerramento no servidor pendente por falha de conexão. A área privada foi bloqueada neste dispositivo.')}</span>
        <button type="button" id="conta-retentar-logout" class="botao-secundario">Tentar encerrar sessão novamente</button>
      </div>`;
    }
    if (!avisoSessao.texto) return '';
    return `<div id="conta-aviso-sessao" class="status-contato status-${escapar(avisoSessao.tipo || 'aviso')}" role="status" aria-live="polite">${escapar(avisoSessao.texto)}</div>`;
  }

  function renderFormLogin() {
    return `<form id="form-login" class="form-contato" novalidate>
      <div class="campo">
        <label for="login-email">E-mail</label>
        <input id="login-email" name="email" type="email" maxlength="160" autocomplete="email" required aria-describedby="erro-login-email">
        <p class="erro-campo" id="erro-login-email" role="alert"></p>
      </div>
      ${campoSenha('login-senha', 'senha', 'Senha', 'current-password')}
      <div id="login-status" class="status-contato" role="status" aria-live="polite"></div>
      <button type="submit" id="login-enviar" class="principal">Entrar</button>
    </form>`;
  }

  function renderFormCadastro() {
    return `<div class="status-contato status-aviso aviso-academico">Demonstração acadêmica: utilize dados fictícios e uma senha exclusiva com pelo menos ${SENHA_MIN} caracteres (frases com espaços e colagem são permitidas).</div>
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
      </form>`;
  }

  function renderAcesso() {
    const { abaAtiva, logoutPendente, avisoSessao } = sessaoMod.obterEstadoInterno();
    const ehLogin = abaAtiva === 'login';
    return `<section class="painel institucional">
      <small>Minha conta</small>
      <h1>${ehLogin ? 'Entrar na sua conta' : 'Criar conta de cliente'}</h1>
      <p class="lead">Acesse seus favoritos sincronizados entre dispositivos ou continue navegando e simulando pedidos como visitante.</p>
      ${renderBannerAviso(logoutPendente, avisoSessao)}

      <div class="abas-conta" role="tablist" aria-label="Opções de acesso">
        <button type="button" role="tab" id="tab-login" data-aba="login" aria-selected="${ehLogin}">Entrar</button>
        <button type="button" role="tab" id="tab-cadastro" data-aba="cadastro" aria-selected="${!ehLogin}">Criar conta</button>
      </div>

      ${ehLogin ? renderFormLogin() : renderFormCadastro()}

      <div class="acoes-rodape">
        <a class="link" href="#catalogo">Continuar como visitante</a>
      </div>
    </section>`;
  }

  function vincularLogin(formLogin, hooks) {
    formLogin.addEventListener('submit', async e => {
      e.preventDefault();
      if (sessaoMod.estaOcupada()) return;
      const email = formLogin.querySelector('#login-email').value.trim();
      const senha = formLogin.querySelector('#login-senha').value;
      const statusEl = formLogin.querySelector('#login-status');
      const erros = {};
      if (!email || !emailRegex.test(email)) erros.email = 'Informe um endereço de e-mail válido.';
      if (!senha) erros.senha = 'Informe sua senha.';
      const foco = definirErros(formLogin, { email: 'login-email', senha: 'login-senha' }, erros);
      if (foco) { foco.focus?.(); return; }

      const btn = formLogin.querySelector('#login-enviar');
      sessaoMod.definirOcupada(true);
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = 'Entrando...';
      definirStatus(statusEl, '', '');

      try {
        const { status, dados } = await sessaoMod.requisicao('conta.php', {
          acao: 'login',
          email,
          senha,
          favoritos_locais: hooks.obterFavoritosLocais()
        });
        if (status === 200 && dados?.ok && dados.usuario) {
          sessaoMod.definirAutenticado(dados.usuario);
          hooks.aoEntrar(Array.isArray(dados.favoritos) ? dados.favoritos : []);
          hooks.reRender();
        } else {
          definirStatus(statusEl, 'erro', dados?.mensagem || 'E-mail ou senha inválidos.');
        }
      } catch {
        definirStatus(statusEl, 'erro', 'Não foi possível conectar ao servidor agora.');
      } finally {
        sessaoMod.definirOcupada(false);
        if (btn.isConnected) {
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
          btn.textContent = 'Entrar';
        }
      }
    });
  }

  function vincularCadastro(formCad, hooks) {
    formCad.addEventListener('submit', async e => {
      e.preventDefault();
      if (sessaoMod.estaOcupada()) return;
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
      sessaoMod.definirOcupada(true);
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = 'Criando conta...';
      definirStatus(statusEl, '', '');

      try {
        const { status, dados } = await sessaoMod.requisicao('conta.php', {
          acao: 'cadastro',
          nome,
          email,
          senha,
          confirmacao,
          favoritos_locais: hooks.obterFavoritosLocais()
        });
        if (status === 201 && dados?.ok && dados.usuario) {
          sessaoMod.definirAutenticado(dados.usuario);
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
        sessaoMod.definirOcupada(false);
        if (btn.isConnected) {
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
          btn.textContent = 'Criar conta';
        }
      }
    });
  }

  function vincularAcesso(container, hooks) {
    container.querySelectorAll('[data-aba]').forEach(btn => {
      btn.addEventListener('click', () => {
        sessaoMod.definirAbaAtiva(btn.dataset.aba);
        hooks.reRender();
      });
    });

    const btnRetentar = container.querySelector('#conta-retentar-logout');
    if (btnRetentar) {
      btnRetentar.addEventListener('click', () => sessaoMod.retentarLogoutPendente(btnRetentar, hooks));
    }

    const formLogin = container.querySelector('#form-login');
    if (formLogin) vincularLogin(formLogin, hooks);

    const formCad = container.querySelector('#form-cadastro');
    if (formCad) vincularCadastro(formCad, hooks);
  }

  root.NexoContaInterno.autenticacao = { campoSenha, renderAcesso, vincularAcesso };
})(typeof window !== 'undefined' ? window : globalThis);
