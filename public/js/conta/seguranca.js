'use strict';
(function (root) {
  const { aplicarErros: definirErros, definirStatus } = root.NexoFormulario;
  const sessaoMod = root.NexoContaInterno.sessao;
  const { campoSenha } = root.NexoContaInterno.autenticacao;
  const { SENHA_MIN } = sessaoMod;

  function renderFormSenha() {
    return `<form id="form-senha" class="form-contato bloco-conta" novalidate>
      <h2>Alterar senha</h2>
      <p class="dica-campo">Informe sua senha atual e escolha uma nova senha com pelo menos ${SENHA_MIN} caracteres (frases e colagem são permitidas).</p>
      ${campoSenha('senha-atual', 'senha_atual', 'Senha atual', 'current-password')}
      ${campoSenha('nova-senha', 'nova_senha', 'Nova senha', 'new-password')}
      ${campoSenha('nova-confirmacao', 'confirmacao', 'Confirmar nova senha', 'new-password')}
      <div id="senha-status" class="status-contato" role="status" aria-live="polite"></div>
      <button type="submit" id="senha-salvar" class="principal">Atualizar senha</button>
    </form>`;
  }

  function renderBlocoExclusao(usuario) {
    if (usuario.papel !== 'cliente') {
      return `<div class="bloco-conta">
        <h2>Gerenciamento da conta administrativa</h2>
        <p class="dica-campo">Contas administrativas não podem ser excluídas pela interface da loja.</p>
      </div>`;
    }
    return `<form id="form-excluir-conta" class="form-contato bloco-conta zona-perigo" novalidate>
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
    </form>`;
  }

  function vincularFormSenha(formSenha, hooks) {
    formSenha.addEventListener('submit', async e => {
      e.preventDefault();
      if (sessaoMod.estaOcupada()) return;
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
      sessaoMod.definirOcupada(true);
      btn.disabled = true;
      btn.textContent = 'Atualizando...';
      definirStatus(statusEl, '', '');

      try {
        const { status, dados } = await sessaoMod.requisicao('conta.php', { acao: 'senha', senha_atual, nova_senha, confirmacao });
        if (status === 200 && dados?.ok) {
          formSenha.reset();
          definirErros(formSenha, mapa, {});
          definirStatus(statusEl, 'sucesso', dados.mensagem || 'Senha alterada com sucesso.');
        } else if (status === 401) {
          sessaoMod.limparEstadoLocal({ tipo: 'aviso', texto: dados?.mensagem || 'Sua sessão expirou. Entre novamente.' });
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
        sessaoMod.definirOcupada(false);
        if (btn.isConnected) {
          btn.disabled = false;
          btn.textContent = 'Atualizar senha';
        }
      }
    });
  }

  function vincularFormExclusao(formExcluir, hooks) {
    formExcluir.addEventListener('submit', async e => {
      e.preventDefault();
      if (sessaoMod.estaOcupada()) return;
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
      sessaoMod.definirOcupada(true);
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = 'Excluindo conta...';
      definirStatus(statusEl, '', '');

      try {
        const { status, dados } = await sessaoMod.requisicao('conta.php', {
          acao: 'excluir_conta',
          confirmacao_texto,
          senha_atual
        });
        if (status === 200 && dados?.ok) {
          sessaoMod.definirFlagLogoutPendente(false);
          sessaoMod.limparEstadoLocal({
            tipo: 'sucesso',
            texto: dados.mensagem || 'Sua conta foi excluída e seus dados pessoais vinculados foram removidos.'
          });
          sessaoMod.notificarAbas('logout');
          hooks.aoSair(false);
          hooks.reRender();
        } else if (status === 401) {
          sessaoMod.limparEstadoLocal({ tipo: 'aviso', texto: dados?.mensagem || 'Sua sessão expirou. Entre novamente.' });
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
        sessaoMod.definirOcupada(false);
        if (btn.isConnected) {
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
          btn.textContent = 'Excluir minha conta definitivamente';
        }
      }
    });
  }

  function vincularSeguranca(container, hooks) {
    const formSenha = container.querySelector('#form-senha');
    if (formSenha) vincularFormSenha(formSenha, hooks);

    const formExcluir = container.querySelector('#form-excluir-conta');
    if (formExcluir) vincularFormExclusao(formExcluir, hooks);
  }

  root.NexoContaInterno.seguranca = { renderFormSenha, renderBlocoExclusao, vincularSeguranca };
})(typeof window !== 'undefined' ? window : globalThis);
