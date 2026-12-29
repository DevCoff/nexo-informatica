'use strict';
(function (root) {
  const { escapar } = root.NexoFormato;
  const { EMAIL_REGEX: emailRegex, aplicarErros: definirErros, definirStatus } = root.NexoFormulario;
  const sessaoMod = root.NexoContaInterno.sessao;

  function renderCabecalho(usuario) {
    return `<div class="conta-topo">
        <div>
          <h1>Olá, ${escapar(usuario.nome)}</h1>
          <p class="conta-email">${escapar(usuario.email)}</p>
        </div>
        <button type="button" id="conta-sair" class="botao-secundario">Sair</button>
      </div>
      <div id="conta-status-geral" class="status-contato" role="status" aria-live="polite"></div>`;
  }

  function renderFormPerfil(usuario) {
    return `<form id="form-perfil" class="form-contato bloco-conta" novalidate>
      <h2>Dados do perfil</h2>
      <div class="campo">
        <label for="perfil-nome">Nome</label>
        <input id="perfil-nome" name="nome" type="text" maxlength="120" autocomplete="name" required value="${escapar(usuario.nome)}" aria-describedby="erro-perfil-nome">
        <p class="erro-campo" id="erro-perfil-nome" role="alert"></p>
      </div>
      <div class="campo">
        <label for="perfil-email">E-mail</label>
        <input id="perfil-email" name="email" type="email" maxlength="160" autocomplete="email" required value="${escapar(usuario.email)}" aria-describedby="erro-perfil-email">
        <p class="erro-campo" id="erro-perfil-email" role="alert"></p>
      </div>
      <div id="perfil-status" class="status-contato" role="status" aria-live="polite"></div>
      <button type="submit" id="perfil-salvar" class="principal">Salvar perfil</button>
    </form>`;
  }

  function vincularFormPerfil(container, formPerfil, hooks) {
    formPerfil.addEventListener('submit', async e => {
      e.preventDefault();
      if (sessaoMod.estaOcupada()) return;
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
      sessaoMod.definirOcupada(true);
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      definirStatus(statusEl, '', '');

      try {
        const { status, dados } = await sessaoMod.requisicao('conta.php', { acao: 'perfil', nome, email });
        if (status === 200 && dados?.ok && dados.usuario) {
          sessaoMod.atualizarUsuario(dados.usuario);
          hooks.atualizarMenuConta();
          const h1 = container.querySelector('h1');
          const mail = container.querySelector('.conta-email');
          if (h1) h1.textContent = 'Olá, ' + dados.usuario.nome;
          if (mail) mail.textContent = dados.usuario.email;
          definirStatus(statusEl, 'sucesso', dados.mensagem || 'Dados do perfil atualizados.');
        } else if (status === 401) {
          sessaoMod.limparEstadoLocal({ tipo: 'aviso', texto: dados?.mensagem || 'Sua sessão expirou. Entre novamente.' });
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
        sessaoMod.definirOcupada(false);
        if (btn.isConnected) {
          btn.disabled = false;
          btn.textContent = 'Salvar perfil';
        }
      }
    });
  }

  function vincularPerfil(container, hooks) {
    const btnSair = container.querySelector('#conta-sair');
    if (btnSair) {
      btnSair.addEventListener('click', () => sessaoMod.encerrarSessao(btnSair, hooks));
    }

    const formPerfil = container.querySelector('#form-perfil');
    if (formPerfil) vincularFormPerfil(container, formPerfil, hooks);

    const boxEnderecos = container.querySelector('#conta-enderecos');
    if (boxEnderecos && root.NexoPedidos && sessaoMod.estadoSessao().autenticado) {
      root.NexoPedidos.montarEnderecos(boxEnderecos, { prefixo: 'conta-end' });
    }
  }

  root.NexoContaInterno.perfil = { renderCabecalho, renderFormPerfil, vincularPerfil };
})(typeof window !== 'undefined' ? window : globalThis);
