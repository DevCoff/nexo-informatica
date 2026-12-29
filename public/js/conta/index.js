'use strict';
(function (root) {
  const { vincularToggleSenha } = root.NexoFormulario;
  const { sessao, autenticacao, perfil, seguranca } = root.NexoContaInterno;

  function renderIndisponivel(mensagem, descricao) {
    return `<section class="painel institucional">
      <small>Conta</small>
      <h1>Minha conta</h1>
      <div class="status-contato status-aviso">${mensagem}</div>
      <p class="lead">${descricao}</p>
      <div class="acoes-rodape"><a class="acao principal" href="#catalogo">Explorar catálogo</a></div>
    </section>`;
  }

  function renderAutenticado(usuario, hooks) {
    return `<section class="painel institucional">
      <small>Minha conta</small>
      ${perfil.renderCabecalho(usuario)}
      ${perfil.renderFormPerfil(usuario)}
      ${seguranca.renderFormSenha()}
      <div id="conta-enderecos" class="bloco-conta"></div>
      ${seguranca.renderBlocoExclusao(usuario)}
      <div class="acoes-rodape">
        ${usuario.papel === 'admin' ? '<a class="acao principal" href="#admin">Abrir painel admin</a>' : ''}
        ${hooks?.temItensCarrinho?.() ? '<a class="acao principal" href="#revisao">Ir para o checkout</a>' : ''}
        <a class="link" href="#pedidos">Meus pedidos</a>
        <a class="link" href="#salvos">Ver meus favoritos</a>
        <a class="link" href="#catalogo">Voltar ao catálogo</a>
      </div>
    </section>`;
  }

  function render(hooks) {
    if (typeof document !== 'undefined' && document.body?.dataset?.modo === 'portatil') {
      return renderIndisponivel(
        'Os recursos de cadastro, login e sincronização de favoritos exigem o servidor online com banco de dados e estão indisponíveis na versão portátil demonstrativa.',
        'Você continua podendo explorar o catálogo, salvar favoritos localmente, usar o carrinho e simular pedidos como visitante.'
      );
    }

    const estado = sessao.obterEstadoInterno();
    if (estado.carregada && !estado.bancoDisponivel && !estado.logoutPendente) {
      return renderIndisponivel(
        'Os recursos de conta exigem conexão com o banco de dados, indisponível neste ambiente.',
        'A navegação, o carrinho, os favoritos locais e a simulação de pedidos continuam funcionando normalmente como visitante.'
      );
    }

    if (estado.autenticado && estado.usuario) {
      return renderAutenticado(estado.usuario, hooks);
    }

    return autenticacao.renderAcesso();
  }

  function vincular(container, hooks) {
    vincularToggleSenha(container);
    autenticacao.vincularAcesso(container, hooks);
    perfil.vincularPerfil(container, hooks);
    seguranca.vincularSeguranca(container, hooks);
  }

  root.NexoConta = {
    carregarSessao: sessao.carregarSessao,
    alternarFavoritoRemoto: sessao.alternarFavoritoRemoto,
    render,
    vincular,
    estadoSessao: sessao.estadoSessao,
    csrf: sessao.csrf,
    definirCsrf: sessao.definirCsrf,
    limparEstadoLocal: sessao.limparEstadoLocal,
    iniciarSincronizacaoAbas: sessao.iniciarSincronizacaoAbas,
    registrarLimpezaAoSair: sessao.registrarLimpezaAoSair,
    estaLogoutPendente: sessao.estaLogoutPendente
  };
})(typeof window !== 'undefined' ? window : globalThis);
