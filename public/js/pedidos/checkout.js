'use strict';
(function (root) {
  const { escapar, dinheiro } = root.NexoFormato;
  const api = root.NexoPedidosInterno.api;
  const { formatarCep, renderFormEndereco, vincularFormEndereco } = root.NexoPedidosInterno.enderecos;

  function renderVisitanteCheckout(itens, total) {
    const resumo = itens.map(i => `<div class="checkout-linha"><span>${i.quantidade} × ${escapar(i.nome)}</span><strong>${dinheiro(i.centavos * i.quantidade)}</strong></div>`).join('');
    return `<section class="painel institucional">
      <small>Checkout</small>
      <h1>Finalizar pedido simulado</h1>
      <div class="status-contato status-aviso">Para registrar seu pedido no histórico da conta, entre ou crie uma conta. Os itens do seu carrinho serão preservados.</div>
      <div class="checkout-resumo">${resumo}<div class="checkout-total"><span>Total estimado</span><strong>${dinheiro(total)}</strong></div></div>
      <div class="acoes-rodape">
        <a class="acao principal" href="#conta">Entrar ou criar conta</a>
        <a class="link" href="#carrinho">Voltar ao carrinho</a>
      </div>
    </section>`;
  }

  function renderOpcoesEndereco(enderecos, selecionado) {
    if (!enderecos.length) {
      return '<p class="dica-campo">Cadastre um endereço de entrega fictício abaixo para continuar.</p>';
    }
    return `<div class="checkout-opcoes" role="radiogroup" aria-label="Endereço de entrega">${enderecos.map(e =>
      `<label class="opcao-card ${selecionado === e.id ? 'selecionada' : ''}">
        <input type="radio" name="checkout_endereco" value="${e.id}" ${selecionado === e.id ? 'checked' : ''}>
        <span>
          <strong>${escapar(e.rotulo)} ${e.principal ? '<span class="badge badge-ok">Principal</span>' : ''}</strong>
          <small>${escapar(e.logradouro)}, ${escapar(e.numero)}${e.complemento ? ' (' + escapar(e.complemento) + ')' : ''} — ${escapar(e.bairro)}, ${escapar(e.cidade)}/${escapar(e.uf)} · CEP ${escapar(formatarCep(e.cep))}</small>
        </span>
      </label>`
    ).join('')}</div>`;
  }

  function renderOpcoesPagamento(metodo, resultadoSimulacao) {
    return `<div class="bloco-conta">
      <h2>3. Pagamento simulado</h2>
      <p class="dica-campo">Escolha o método e o resultado da simulação. A aprovação baixa o estoque; a recusa preserva estoque e carrinho.</p>
      <div class="checkout-opcoes-2" role="radiogroup" aria-label="Método de pagamento simulado">
        <label class="opcao-card ${metodo === 'pix' ? 'selecionada' : ''}">
          <input type="radio" name="metodo_pagamento" value="pix" ${metodo === 'pix' ? 'checked' : ''}>
          <span><strong>Pix (simulado)</strong><small>Sem geração de cobrança ou QR Code pagável</small></span>
        </label>
        <label class="opcao-card ${metodo === 'cartao' ? 'selecionada' : ''}">
          <input type="radio" name="metodo_pagamento" value="cartao" ${metodo === 'cartao' ? 'checked' : ''}>
          <span><strong>Cartão (simulado)</strong><small>Sem coleta de número de cartão ou CVV</small></span>
        </label>
      </div>
      <div class="checkout-opcoes-2" role="radiogroup" aria-label="Resultado da simulação">
        <label class="opcao-card ${resultadoSimulacao === 'aprovado' ? 'selecionada' : ''}">
          <input type="radio" name="resultado_simulacao" value="aprovado" ${resultadoSimulacao === 'aprovado' ? 'checked' : ''}>
          <span><strong>Simular aprovação</strong><small>Confirma o pedido e baixa o estoque</small></span>
        </label>
        <label class="opcao-card ${resultadoSimulacao === 'recusado' ? 'selecionada' : ''}">
          <input type="radio" name="resultado_simulacao" value="recusado" ${resultadoSimulacao === 'recusado' ? 'checked' : ''}>
          <span><strong>Simular recusa</strong><small>Registra tentativa recusada sem alterar estoque</small></span>
        </label>
      </div>
    </div>`;
  }

  function renderCheckoutHtml(st, itensAtuais, totalAtual) {
    const enderecos = api.obterEnderecos();
    const resumoHtml = itensAtuais.map(i =>
      `<div class="checkout-linha"><span>${i.quantidade} × ${escapar(i.nome)} (${dinheiro(i.centavos)} un.)</span><strong>${dinheiro(i.centavos * i.quantidade)}</strong></div>`
    ).join('');
    return `<section class="painel institucional">
      <small>Checkout acadêmico</small>
      <h1>Revisar e simular pedido</h1>
      <div class="status-contato status-aviso">Pagamento exclusivamente simulado para demonstração acadêmica. Não informe dados reais de cartão, CVV ou CPF. Nenhuma cobrança real será realizada.</div>

      <div class="bloco-conta">
        <div class="admin-topo">
          <h2>1. Endereço de entrega</h2>
          <button type="button" class="botao-secundario" id="chk-toggle-end">${st.mostrandoFormEnd ? 'Ocultar formulário' : '+ Novo endereço'}</button>
        </div>
        ${renderOpcoesEndereco(enderecos, st.enderecoSelecionado)}
        ${st.mostrandoFormEnd ? renderFormEndereco({ rotulo: 'Casa', uf: 'RS', principal: enderecos.length === 0 ? 1 : 0 }, 'chk-end') : ''}
      </div>

      <div class="bloco-conta">
        <h2>2. Resumo dos produtos</h2>
        <div class="checkout-resumo">
          ${resumoHtml}
          <div class="checkout-total"><span>Total calculado</span><strong>${dinheiro(totalAtual)}</strong></div>
        </div>
        <a class="link" href="#carrinho">Editar carrinho</a>
      </div>

      ${renderOpcoesPagamento(st.metodo, st.resultadoSimulacao)}

      <div class="bloco-conta">
        <label class="admin-check">
          <input type="checkbox" id="chk-confirmar" ${st.confirmado ? 'checked' : ''}>
          Confirmo a revisão dos produtos, do endereço e do pagamento exclusivamente simulado.
        </label>
        <div id="chk-status" class="status-contato ${st.aviso.tipo ? 'status-' + st.aviso.tipo : ''}" role="status" aria-live="polite">${escapar(st.aviso.texto)}</div>
        <div class="acoes-rodape">
          <button type="button" id="chk-finalizar" class="principal" ${st.enviando || !st.enderecoSelecionado ? 'disabled' : ''}>${st.enviando ? 'Registrando pedido...' : 'Concluir pedido simulado'}</button>
          <a class="link" href="#catalogo">Voltar ao catálogo</a>
        </div>
      </div>
    </section>`;
  }

  async function finalizarPedido(st, g, container, hooks, desenhar) {
    if (st.enviando) return;
    if (root.NexoPwa?.estaOffline?.()) {
      root.NexoPwa.atualizarBarraRede(false);
      st.aviso = { tipo: 'aviso', texto: 'Sem conexão com a internet. O pedido não foi enviado; seu carrinho e sua seleção foram preservados.' };
      desenhar();
      return;
    }
    if (!st.enderecoSelecionado) {
      st.aviso = { tipo: 'erro', texto: 'Cadastre e selecione um endereço de entrega.' };
      desenhar();
      return;
    }
    if (!st.confirmado) {
      st.aviso = { tipo: 'erro', texto: 'Marque a confirmação de revisão antes de concluir o pedido.' };
      desenhar();
      container.querySelector('#chk-confirmar')?.focus?.();
      return;
    }

    const itensCarrinho = hooks.obterItensCarrinho();
    const itensEnviados = itensCarrinho.map(i => ({ produto_id: i.id, quantidade: i.quantidade }));
    const assinatura = api.assinaturaCheckout({
      endereco_id: st.enderecoSelecionado,
      metodo_pagamento: st.metodo,
      resultado_simulacao: st.resultadoSimulacao,
      itens: itensCarrinho
    });
    const chave = api.obterChaveCheckout(assinatura);
    const gSessao = api.geracaoSessaoAtual();

    st.enviando = true;
    st.aviso = { tipo: '', texto: '' };
    desenhar();

    try {
      const res = await api.apiPost('pedidos.php', {
        acao: 'criar',
        endereco_id: st.enderecoSelecionado,
        metodo_pagamento: st.metodo,
        resultado_simulacao: st.resultadoSimulacao,
        confirmado: true,
        chave_idempotencia: chave,
        itens: itensEnviados
      });
      if (!api.ehSessaoVigente(gSessao)) return;
      if ((res.status === 200 || res.status === 201) && res.dados?.ok) {
        if (res.dados.aprovado) {
          const codigoPedido = String(res.dados.pedido?.codigo || '');
          api.limparChaveCheckout(chave);
          if (api.jaProcessouConfirmacao(chave, codigoPedido)) {
            if (api.ehGeracaoVigente(g, container, '#revisao')) location.hash = 'pedidos';
            return;
          }
          api.marcarConfirmacaoProcessada(chave, codigoPedido);
          api.definirAvisoGlobal(res.dados.mensagem || 'Pedido simulado registrado com sucesso.');
          hooks.limparSacola(itensEnviados);
          await hooks.recarregarCatalogo();
          if (!api.ehSessaoVigente(gSessao)) return;
          if (api.ehGeracaoVigente(g, container, '#revisao')) {
            location.hash = 'pedidos';
          } else {
            root.NexoAvisar?.('Pedido simulado confirmado.');
          }
          return;
        }
        api.limparChaveCheckout(chave);
        st.aviso = { tipo: 'aviso', texto: res.dados.mensagem };
      } else {
        st.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível registrar o pedido.' };
        if (res.status === 409) {
          api.limparChaveCheckout(chave);
          await hooks.recarregarCatalogo();
        }
      }
    } catch {
      if (!api.ehSessaoVigente(gSessao)) return;
      if (root.NexoPwa?.estaOffline?.()) {
        root.NexoPwa.atualizarBarraRede(false);
        st.aviso = { tipo: 'aviso', texto: 'Conexão perdida durante o envio. O pedido não foi confirmado; seus itens foram preservados.' };
      } else {
        st.aviso = { tipo: 'erro', texto: 'Servidor temporariamente indisponível ao registrar o pedido. Seus itens foram preservados.' };
      }
    } finally {
      st.enviando = false;
      if (api.ehGeracaoVigente(g, container, '#revisao')) desenhar();
    }
  }

  async function montarCheckout(container, hooks) {
    const itens = hooks.obterItensCarrinho();
    if (!itens.length) {
      hooks.mostrarCarrinhoVazio();
      return;
    }

    const sess = root.NexoConta?.estadoSessao?.() || { autenticado: false, bancoDisponivel: false };
    if (!sess.autenticado || root.NexoConta?.estaLogoutPendente?.()) {
      container.innerHTML = renderVisitanteCheckout(itens, hooks.obterTotal());
      return;
    }

    const g = api.proximaGeracao();
    container.innerHTML = '<section class="painel"><p>Preparando checkout...</p></section>';
    const cargaEnd = await api.apiGet('enderecos.php');
    if (!api.ehGeracaoVigente(g, container, '#revisao')) return;
    if (cargaEnd.status === 401) {
      location.hash = 'conta';
      return;
    }
    if (cargaEnd.status !== 200 || !cargaEnd.dados?.ok) {
      container.innerHTML = `<section class="painel institucional"><h1>Checkout indisponível</h1><div class="status-contato status-erro">${escapar(cargaEnd.dados?.mensagem || 'Não foi possível carregar seus endereços.')}</div><a class="link" href="#carrinho">Voltar ao carrinho</a></section>`;
      return;
    }

    const listaEnd = cargaEnd.dados.enderecos || [];
    api.definirEnderecos(listaEnd);
    const st = {
      enderecoSelecionado: listaEnd.find(e => e.principal)?.id || listaEnd[0]?.id || 0,
      metodo: 'pix',
      resultadoSimulacao: 'aprovado',
      confirmado: false,
      mostrandoFormEnd: listaEnd.length === 0,
      aviso: { tipo: '', texto: '' },
      enviando: false
    };

    const desenhar = () => {
      container.innerHTML = renderCheckoutHtml(st, hooks.obterItensCarrinho(), hooks.obterTotal());

      container.querySelector('#chk-toggle-end')?.addEventListener('click', () => {
        st.mostrandoFormEnd = !st.mostrandoFormEnd;
        desenhar();
      });
      container.querySelector('[data-end-cancelar]')?.addEventListener('click', () => {
        st.mostrandoFormEnd = false;
        desenhar();
      });
      container.querySelectorAll('input[name="checkout_endereco"]').forEach(r => {
        r.addEventListener('change', () => {
          st.enderecoSelecionado = Number(r.value);
          desenhar();
        });
      });
      container.querySelectorAll('input[name="metodo_pagamento"]').forEach(r => {
        r.addEventListener('change', () => {
          st.metodo = r.value;
          desenhar();
        });
      });
      container.querySelectorAll('input[name="resultado_simulacao"]').forEach(r => {
        r.addEventListener('change', () => {
          st.resultadoSimulacao = r.value;
          desenhar();
        });
      });
      container.querySelector('#chk-confirmar')?.addEventListener('change', ev => {
        st.confirmado = ev.target.checked;
      });

      const formEnd = container.querySelector('[data-end-form="chk-end"]');
      if (formEnd) {
        vincularFormEndereco(formEnd, 'chk-end', async (dados, { btn, statusEl, mostrarErros }) => {
          btn.disabled = true;
          btn.textContent = 'Salvando...';
          const res = await api.apiPost('enderecos.php', { acao: 'criar', ...dados });
          if (!api.ehGeracaoVigente(g, container, '#revisao')) return;
          if (res.status === 201 && res.dados?.ok) {
            const atualizados = res.dados.enderecos || [];
            api.definirEnderecos(atualizados);
            st.enderecoSelecionado = res.dados.endereco?.id || atualizados[0]?.id || 0;
            st.mostrandoFormEnd = false;
            st.aviso = { tipo: 'sucesso', texto: 'Endereço salvo e selecionado para entrega.' };
            desenhar();
          } else {
            btn.disabled = false;
            btn.textContent = 'Salvar endereço';
            const f = mostrarErros(res.dados?.erros || {});
            if (statusEl) {
              statusEl.className = 'status-contato status-erro';
              statusEl.textContent = res.dados?.mensagem || 'Não foi possível salvar o endereço.';
            }
            f?.focus?.();
          }
        });
      }

      container.querySelector('#chk-finalizar')?.addEventListener('click', () => finalizarPedido(st, g, container, hooks, desenhar));
    };

    desenhar();
  }

  root.NexoPedidosInterno.checkout = { montarCheckout };
})(typeof window !== 'undefined' ? window : globalThis);
