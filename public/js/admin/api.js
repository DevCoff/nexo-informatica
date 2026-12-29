'use strict';
(function (root) {
  const { escapar } = root.NexoFormato;
  const { obterJson, enviarJson } = root.NexoHttp;
  const { dados: estadoAdmin, limparEstado, ehGeracaoAtual } = root.NexoAdminInterno.estado;

  async function apiGet(params) {
    const qs = new URLSearchParams(params).toString();
    const { status, dados } = await obterJson('admin.php?' + qs, {
      aoAtualizarCsrf: token => { estadoAdmin.csrf = token; }
    });
    return { status, dados };
  }

  async function apiPost(payload) {
    const { status, dados } = await enviarJson('admin.php', payload, {
      csrf: estadoAdmin.csrf,
      incluirCsrfVazio: true
    });
    return { status, dados };
  }

  async function carregarDadosAba(g) {
    const aba = estadoAdmin.aba;
    if (aba === 'produtos') {
      const f = estadoAdmin.filtros;
      const lista = await apiGet({ acao: 'produtos', q: f.q, categoria_id: f.categoria_id, status: f.status, estoque: f.estoque, pagina: f.pagina });
      if (!ehGeracaoAtual(g)) return false;
      if (lista.status === 200 && lista.dados?.ok) estadoAdmin.lista = lista.dados;
      return true;
    }
    if (aba === 'pedidos') {
      const f = estadoAdmin.filtrosPedidos;
      const lista = await apiGet({ acao: 'pedidos', q: f.q, status: f.status, pagina: f.pagina });
      if (!ehGeracaoAtual(g)) return false;
      if (lista.status === 200 && lista.dados?.ok) estadoAdmin.listaPedidos = lista.dados;
      else estadoAdmin.aviso = { tipo: 'erro', texto: lista.dados?.mensagem || 'Não foi possível carregar os pedidos.' };
      return true;
    }
    if (aba === 'clientes') {
      const f = estadoAdmin.filtrosClientes;
      const lista = await apiGet({ acao: 'clientes', q: f.q, situacao: f.situacao, pagina: f.pagina });
      if (!ehGeracaoAtual(g)) return false;
      if (lista.status === 200 && lista.dados?.ok) estadoAdmin.listaClientes = lista.dados;
      else estadoAdmin.aviso = { tipo: 'erro', texto: lista.dados?.mensagem || 'Não foi possível carregar os clientes.' };
      return true;
    }
    if (aba === 'atendimento') {
      const f = estadoAdmin.filtrosContatos;
      const lista = await apiGet({ acao: 'contatos', q: f.q, situacao: f.situacao, pagina: f.pagina });
      if (!ehGeracaoAtual(g)) return false;
      if (lista.status === 200 && lista.dados?.ok) estadoAdmin.listaContatos = lista.dados;
      else estadoAdmin.aviso = { tipo: 'erro', texto: lista.dados?.mensagem || 'Não foi possível carregar as mensagens.' };
      return true;
    }
    return true;
  }

  async function carregarDados(g) {
    const dash = await apiGet({ acao: 'dashboard' });
    if (!ehGeracaoAtual(g)) return { obsoleto: true };
    if (dash.status === 401) {
      limparEstado(true);
      return { acesso: 401, mensagem: dash.dados?.mensagem || 'Entre com uma conta de administrador para acessar o painel.' };
    }
    if (dash.status === 403) {
      limparEstado(true);
      return { acesso: 403, mensagem: 'Acesso restrito a administradores.' };
    }
    if (dash.status !== 200 || !dash.dados?.ok) {
      return { acesso: 503, mensagem: dash.dados?.mensagem || 'Painel administrativo indisponível no momento.' };
    }

    estadoAdmin.metricas = dash.dados.metricas;
    estadoAdmin.categorias = dash.dados.categorias || [];
    estadoAdmin.imagens = dash.dados.imagens || [];
    const vigente = await carregarDadosAba(g);
    if (!vigente) return { obsoleto: true };
    return { acesso: 200 };
  }

  function renderReauth() {
    if (!estadoAdmin.reauthPendente) return '';
    return `<form id="form-admin-reauth" class="admin-reauth" novalidate>
      <h2>Confirme sua senha de administrador</h2>
      <p class="dica-campo">${escapar(estadoAdmin.reauthPendente.mensagem)}</p>
      <div class="campo">
        <label for="admin-reauth-senha">Senha atual</label>
        <input id="admin-reauth-senha" name="senha_atual" type="password" autocomplete="current-password" maxlength="128" required>
      </div>
      <div id="admin-reauth-status" class="status-contato" role="status" aria-live="polite"></div>
      <div class="acoes-rodape">
        <button type="submit" id="admin-reauth-enviar" class="principal">Confirmar e continuar</button>
        <button type="button" class="botao-secundario" data-admin-reauth-cancelar>Cancelar</button>
      </div>
    </form>`;
  }

  function vincularReauth(container, ctx) {
    const formReauth = container.querySelector('#form-admin-reauth');
    if (formReauth) {
      formReauth.addEventListener('submit', async e => {
        e.preventDefault();
        if (estadoAdmin.ocupado) return;
        const senha = formReauth.querySelector('#admin-reauth-senha').value;
        const statusEl = formReauth.querySelector('#admin-reauth-status');
        if (!senha) {
          statusEl.className = 'status-contato status-erro';
          statusEl.textContent = 'Informe sua senha atual.';
          return;
        }
        const btn = formReauth.querySelector('#admin-reauth-enviar');
        estadoAdmin.ocupado = true;
        btn.disabled = true;
        btn.textContent = 'Validando...';
        try {
          const res = await apiPost({ acao: 'reautenticar', senha_atual: senha });
          if (res.status === 200 && res.dados?.ok) {
            const retomar = estadoAdmin.reauthPendente?.retomar;
            estadoAdmin.reauthPendente = null;
            estadoAdmin.ocupado = false;
            if (typeof retomar === 'function') {
              await retomar();
            } else {
              estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem || 'Reautenticação confirmada.' };
              await ctx.recarregar();
            }
            return;
          }
          statusEl.className = 'status-contato status-erro';
          statusEl.textContent = res.dados?.mensagem || 'Senha inválida.';
        } finally {
          estadoAdmin.ocupado = false;
          if (btn.isConnected) {
            btn.disabled = false;
            btn.textContent = 'Confirmar e continuar';
          }
        }
      });
    }

    container.querySelectorAll('[data-admin-reauth-cancelar]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.reauthPendente = null;
        ctx.desenhar();
      });
    });
  }

  root.NexoAdminInterno.api = { apiGet, apiPost, carregarDados, renderReauth, vincularReauth };
})(typeof window !== 'undefined' ? window : globalThis);
