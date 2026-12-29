'use strict';
(function (root) {
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const dinheiro = centavos => moeda.format((Number(centavos) || 0) / 100);
  const UFS = [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
    'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
    'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
  ];
  const ROTULO_STATUS = {
    simulado: 'Simulado',
    pendente: 'Pendente',
    confirmado: 'Confirmado',
    enviado: 'Enviado',
    entregue: 'Entregue',
    cancelado: 'Cancelado'
  };
  const BADGE_STATUS = {
    simulado: 'badge-neutro',
    pendente: 'badge-aviso',
    confirmado: 'badge-info',
    enviado: 'badge-info',
    entregue: 'badge-ok',
    cancelado: 'badge-erro'
  };
  const ROTULO_METODO = { pix: 'Pix (simulado)', cartao: 'Cartão (simulado)' };

  let enderecosCache = [];
  let avisoGlobalPedidos = '';

  function escapar(s) {
    return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function formatarCep(cep) {
    const d = String(cep ?? '').replace(/\D+/g, '');
    return d.length === 8 ? d.slice(0, 5) + '-' + d.slice(5) : d;
  }

  function formatarData(valor) {
    if (!valor) return '—';
    const d = new Date(String(valor).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return String(valor);
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  function gerarChaveIdempotencia() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'chk_' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
    }
    return 'chk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
  }

  function obterCsrf() {
    return root.NexoConta?.csrf?.() || '';
  }

  function salvarCsrf(token) {
    if (token && root.NexoConta?.definirCsrf) {
      root.NexoConta.definirCsrf(String(token));
    }
  }

  async function apiGet(url) {
    const res = await fetch(url, { credentials: 'same-origin' });
    let dados = null;
    try { dados = await res.json(); } catch {}
    if (dados?.csrf) salvarCsrf(dados.csrf);
    return { status: res.status, dados };
  }

  async function apiPost(url, payload) {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': obterCsrf()
      },
      body: JSON.stringify(payload)
    });
    let dados = null;
    try { dados = await res.json(); } catch {}
    if (dados?.csrf) salvarCsrf(dados.csrf);
    return { status: res.status, dados };
  }

  function validarEnderecoCliente(dados) {
    const erros = {};
    const cep = String(dados.cep || '').replace(/\D+/g, '');
    if (dados.rotulo.length < 2 || dados.rotulo.length > 40) erros.rotulo = 'Informe entre 2 e 40 caracteres.';
    if (cep.length !== 8) erros.cep = 'Informe um CEP com 8 dígitos.';
    if (dados.logradouro.length < 3) erros.logradouro = 'Informe o logradouro.';
    if (dados.numero.length < 1) erros.numero = 'Informe o número.';
    if (dados.bairro.length < 2) erros.bairro = 'Informe o bairro.';
    if (dados.cidade.length < 2) erros.cidade = 'Informe a cidade.';
    if (!UFS.includes(dados.uf)) erros.uf = 'Selecione uma UF válida.';
    return erros;
  }

  function renderFormEndereco(e, prefixo) {
    const editando = Boolean(e?.id);
    const ufAtual = e?.uf || 'RS';
    return `<form class="form-contato end-form" data-end-form="${prefixo}" novalidate>
      <div class="admin-topo">
        <h3>${editando ? 'Editar endereço' : 'Novo endereço de entrega'}</h3>
        <button type="button" class="botao-secundario" data-end-cancelar>Cancelar</button>
      </div>
      <div class="admin-form-grid">
        <div class="campo">
          <label for="${prefixo}-rotulo">Identificação</label>
          <input id="${prefixo}-rotulo" name="rotulo" type="text" maxlength="40" placeholder="Casa, Trabalho..." value="${escapar(e?.rotulo || 'Casa')}" aria-describedby="erro-${prefixo}-rotulo">
          <p class="erro-campo" id="erro-${prefixo}-rotulo" role="alert"></p>
        </div>
        <div class="campo">
          <label for="${prefixo}-cep">CEP</label>
          <input id="${prefixo}-cep" name="cep" type="text" inputmode="numeric" maxlength="9" placeholder="90010-000" value="${escapar(e?.cep ? formatarCep(e.cep) : '')}" aria-describedby="erro-${prefixo}-cep">
          <p class="erro-campo" id="erro-${prefixo}-cep" role="alert"></p>
        </div>
        <div class="campo">
          <label for="${prefixo}-logradouro">Logradouro</label>
          <input id="${prefixo}-logradouro" name="logradouro" type="text" maxlength="140" value="${escapar(e?.logradouro || '')}" aria-describedby="erro-${prefixo}-logradouro">
          <p class="erro-campo" id="erro-${prefixo}-logradouro" role="alert"></p>
        </div>
        <div class="campo">
          <label for="${prefixo}-numero">Número</label>
          <input id="${prefixo}-numero" name="numero" type="text" maxlength="20" value="${escapar(e?.numero || '')}" aria-describedby="erro-${prefixo}-numero">
          <p class="erro-campo" id="erro-${prefixo}-numero" role="alert"></p>
        </div>
        <div class="campo">
          <label for="${prefixo}-complemento">Complemento (opcional)</label>
          <input id="${prefixo}-complemento" name="complemento" type="text" maxlength="80" value="${escapar(e?.complemento || '')}" aria-describedby="erro-${prefixo}-complemento">
          <p class="erro-campo" id="erro-${prefixo}-complemento" role="alert"></p>
        </div>
        <div class="campo">
          <label for="${prefixo}-bairro">Bairro</label>
          <input id="${prefixo}-bairro" name="bairro" type="text" maxlength="80" value="${escapar(e?.bairro || '')}" aria-describedby="erro-${prefixo}-bairro">
          <p class="erro-campo" id="erro-${prefixo}-bairro" role="alert"></p>
        </div>
        <div class="campo">
          <label for="${prefixo}-cidade">Cidade</label>
          <input id="${prefixo}-cidade" name="cidade" type="text" maxlength="80" value="${escapar(e?.cidade || '')}" aria-describedby="erro-${prefixo}-cidade">
          <p class="erro-campo" id="erro-${prefixo}-cidade" role="alert"></p>
        </div>
        <div class="campo">
          <label for="${prefixo}-uf">UF</label>
          <select id="${prefixo}-uf" name="uf" aria-describedby="erro-${prefixo}-uf">
            ${UFS.map(u => `<option value="${u}" ${ufAtual === u ? 'selected' : ''}>${u}</option>`).join('')}
          </select>
          <p class="erro-campo" id="erro-${prefixo}-uf" role="alert"></p>
        </div>
      </div>
      <label class="admin-check"><input id="${prefixo}-principal" name="principal" type="checkbox" ${(e?.principal ?? 1) ? 'checked' : ''}> Definir como endereço principal</label>
      <div class="status-contato" data-end-form-status role="status" aria-live="polite"></div>
      <div class="acoes-rodape">
        <button type="submit" class="principal" data-end-salvar>${editando ? 'Salvar alterações' : 'Salvar endereço'}</button>
      </div>
    </form>`;
  }

  async function montarEnderecos(container, opcoes = {}) {
    if (!container) return;
    const prefixo = opcoes.prefixo || 'end';
    let editando = null;
    let aviso = { tipo: '', texto: '' };
    let ocupado = false;

    container.innerHTML = '<p>Carregando endereços...</p>';
    const carga = await apiGet('enderecos.php');
    if (carga.status === 200 && carga.dados?.ok) {
      enderecosCache = carga.dados.enderecos || [];
    } else {
      container.innerHTML = `<div class="status-contato status-erro">${escapar(carga.dados?.mensagem || 'Não foi possível carregar os endereços.')}</div>`;
      return;
    }

    const desenhar = () => {
      const listaHtml = enderecosCache.length
        ? enderecosCache.map(e => `<article class="end-card">
            <div class="end-info">
              <div class="admin-item-cabecalho">
                <strong>${escapar(e.rotulo)}</strong>
                ${e.principal ? '<span class="badge badge-ok">Principal</span>' : ''}
              </div>
              <p>${escapar(e.logradouro)}, ${escapar(e.numero)}${e.complemento ? ' — ' + escapar(e.complemento) : ''}</p>
              <p>${escapar(e.bairro)} · ${escapar(e.cidade)}/${escapar(e.uf)} · CEP ${escapar(formatarCep(e.cep))}</p>
            </div>
            <div class="admin-item-acoes">
              <button type="button" class="botao-secundario" data-end-editar="${e.id}">Editar</button>
              ${e.principal ? '' : `<button type="button" class="botao-secundario" data-end-principal="${e.id}">Tornar principal</button>`}
            </div>
          </article>`).join('')
        : '<p class="dica-campo">Nenhum endereço cadastrado. Cadastre um endereço fictício para utilizar no checkout simulado.</p>';

      container.innerHTML = `<div class="admin-topo">
          <div><h2>Endereços de entrega</h2><p class="dica-campo">Utilize endereços fictícios para demonstração acadêmica. Alterações não modificam pedidos já registrados.</p></div>
          ${editando ? '' : '<button type="button" class="botao-secundario" data-end-novo>+ Novo endereço</button>'}
        </div>
        ${aviso.texto ? `<div class="status-contato status-${aviso.tipo}" role="status" aria-live="polite">${escapar(aviso.texto)}</div>` : ''}
        ${editando ? renderFormEndereco(editando, prefixo) : ''}
        <div class="end-lista">${listaHtml}</div>`;

      container.querySelector('[data-end-novo]')?.addEventListener('click', () => {
        editando = { rotulo: 'Casa', uf: 'RS', principal: enderecosCache.length === 0 ? 1 : 0 };
        aviso = { tipo: '', texto: '' };
        desenhar();
        container.querySelector(`#${prefixo}-rotulo`)?.focus?.();
      });

      container.querySelector('[data-end-cancelar]')?.addEventListener('click', () => {
        editando = null;
        desenhar();
      });

      container.querySelectorAll('[data-end-editar]').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = enderecosCache.find(x => x.id === Number(btn.dataset.endEditar));
          if (!item) return;
          editando = { ...item };
          aviso = { tipo: '', texto: '' };
          desenhar();
          container.querySelector(`#${prefixo}-rotulo`)?.focus?.();
        });
      });

      container.querySelectorAll('[data-end-principal]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (ocupado) return;
          ocupado = true;
          btn.disabled = true;
          try {
            const res = await apiPost('enderecos.php', { acao: 'definir_principal', id: Number(btn.dataset.endPrincipal) });
            if (res.status === 200 && res.dados?.ok) {
              enderecosCache = res.dados.enderecos || enderecosCache;
              aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
              opcoes.aoAlterar?.(enderecosCache);
            } else {
              aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível atualizar o endereço principal.' };
            }
            desenhar();
          } finally {
            ocupado = false;
          }
        });
      });

      const form = container.querySelector(`[data-end-form="${prefixo}"]`);
      if (form) {
        form.addEventListener('submit', async ev => {
          ev.preventDefault();
          if (ocupado) return;
          const dados = {
            rotulo: form.querySelector(`#${prefixo}-rotulo`).value.trim(),
            cep: form.querySelector(`#${prefixo}-cep`).value.trim(),
            logradouro: form.querySelector(`#${prefixo}-logradouro`).value.trim(),
            numero: form.querySelector(`#${prefixo}-numero`).value.trim(),
            complemento: form.querySelector(`#${prefixo}-complemento`).value.trim(),
            bairro: form.querySelector(`#${prefixo}-bairro`).value.trim(),
            cidade: form.querySelector(`#${prefixo}-cidade`).value.trim(),
            uf: form.querySelector(`#${prefixo}-uf`).value.trim().toUpperCase(),
            principal: form.querySelector(`#${prefixo}-principal`).checked
          };
          const campos = ['rotulo', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'];
          const mostrarErros = errObj => {
            let primeiro = null;
            for (const c of campos) {
              const input = form.querySelector(`#${prefixo}-${c}`);
              const saida = form.querySelector(`#erro-${prefixo}-${c}`);
              const msg = errObj[c] || '';
              if (saida) saida.textContent = msg;
              if (input) {
                if (msg) { input.setAttribute('aria-invalid', 'true'); if (!primeiro) primeiro = input; }
                else input.removeAttribute('aria-invalid');
              }
            }
            return primeiro;
          };
          const erros = validarEnderecoCliente(dados);
          const foco = mostrarErros(erros);
          if (foco) { foco.focus?.(); return; }

          const btn = form.querySelector('[data-end-salvar]');
          const statusEl = form.querySelector('[data-end-form-status]');
          ocupado = true;
          btn.disabled = true;
          btn.textContent = 'Salvando...';
          try {
            const res = await apiPost('enderecos.php', {
              acao: editando?.id ? 'editar' : 'criar',
              id: editando?.id || undefined,
              ...dados
            });
            if ((res.status === 200 || res.status === 201) && res.dados?.ok) {
              enderecosCache = res.dados.enderecos || enderecosCache;
              editando = null;
              aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
              opcoes.aoAlterar?.(enderecosCache, res.dados.endereco?.id);
              desenhar();
            } else {
              const f = mostrarErros(res.dados?.erros || {});
              if (statusEl) {
                statusEl.className = 'status-contato status-erro';
                statusEl.textContent = res.dados?.mensagem || 'Não foi possível salvar o endereço.';
              }
              f?.focus?.();
            }
          } finally {
            ocupado = false;
            if (btn.isConnected) {
              btn.disabled = false;
              btn.textContent = editando?.id ? 'Salvar alterações' : 'Salvar endereço';
            }
          }
        });
      }
    };

    desenhar();
  }

  function passoAndamento(status) {
    if (status === 'cancelado') {
      return '<div class="pedido-trilha pedido-cancelado"><span class="trilha-passo ativo">Pedido cancelado</span></div>';
    }
    const ordem = ['confirmado', 'enviado', 'entregue'];
    const atual = status === 'pendente' ? -1 : ordem.indexOf(status);
    return `<div class="pedido-trilha" aria-label="Andamento do pedido">${ordem.map((etapa, i) =>
      `<span class="trilha-passo ${i <= atual ? 'ativo' : ''}">${escapar(ROTULO_STATUS[etapa])}</span>`
    ).join('')}</div>`;
  }

  async function montarCheckout(container, hooks) {
    const itens = hooks.obterItensCarrinho();
    if (!itens.length) {
      hooks.mostrarCarrinhoVazio();
      return;
    }

    const sess = root.NexoConta?.estadoSessao?.() || { autenticado: false, bancoDisponivel: false };
    if (!sess.autenticado) {
      const resumo = itens.map(i => `<div class="checkout-linha"><span>${i.quantidade} × ${escapar(i.nome)}</span><strong>${dinheiro(i.centavos * i.quantidade)}</strong></div>`).join('');
      container.innerHTML = `<section class="painel institucional">
        <small>Checkout</small>
        <h1>Finalizar pedido simulado</h1>
        <div class="status-contato status-aviso">Para registrar seu pedido no histórico da conta, entre ou crie uma conta. Os itens do seu carrinho serão preservados.</div>
        <div class="checkout-resumo">${resumo}<div class="checkout-total"><span>Total estimado</span><strong>${dinheiro(hooks.obterTotal())}</strong></div></div>
        <div class="acoes-rodape">
          <a class="acao principal" href="#conta">Entrar ou criar conta</a>
          <a class="link" href="#carrinho">Voltar ao carrinho</a>
        </div>
      </section>`;
      return;
    }

    container.innerHTML = '<section class="painel"><p>Preparando checkout...</p></section>';
    const cargaEnd = await apiGet('enderecos.php');
    if (cargaEnd.status === 401) {
      location.hash = 'conta';
      return;
    }
    if (cargaEnd.status !== 200 || !cargaEnd.dados?.ok) {
      container.innerHTML = `<section class="painel institucional"><h1>Checkout indisponível</h1><div class="status-contato status-erro">${escapar(cargaEnd.dados?.mensagem || 'Não foi possível carregar seus endereços.')}</div><a class="link" href="#carrinho">Voltar ao carrinho</a></section>`;
      return;
    }

    enderecosCache = cargaEnd.dados.enderecos || [];
    let enderecoSelecionado = enderecosCache.find(e => e.principal)?.id || enderecosCache[0]?.id || 0;
    let metodo = 'pix';
    let resultadoSimulacao = 'aprovado';
    let confirmado = false;
    let mostrandoFormEnd = enderecosCache.length === 0;
    let chaveIdempotencia = gerarChaveIdempotencia();
    let avisoCheckout = { tipo: '', texto: '' };
    let enviando = false;

    const desenhar = () => {
      const itensAtuais = hooks.obterItensCarrinho();
      const totalAtual = hooks.obterTotal();
      const listaEndHtml = enderecosCache.length
        ? `<div class="checkout-opcoes" role="radiogroup" aria-label="Endereço de entrega">${enderecosCache.map(e =>
            `<label class="opcao-card ${enderecoSelecionado === e.id ? 'selecionada' : ''}">
              <input type="radio" name="checkout_endereco" value="${e.id}" ${enderecoSelecionado === e.id ? 'checked' : ''}>
              <span>
                <strong>${escapar(e.rotulo)} ${e.principal ? '<span class="badge badge-ok">Principal</span>' : ''}</strong>
                <small>${escapar(e.logradouro)}, ${escapar(e.numero)}${e.complemento ? ' (' + escapar(e.complemento) + ')' : ''} — ${escapar(e.bairro)}, ${escapar(e.cidade)}/${escapar(e.uf)} · CEP ${escapar(formatarCep(e.cep))}</small>
              </span>
            </label>`
          ).join('')}</div>`
        : '<p class="dica-campo">Cadastre um endereço de entrega fictício abaixo para continuar.</p>';

      const resumoHtml = itensAtuais.map(i =>
        `<div class="checkout-linha"><span>${i.quantidade} × ${escapar(i.nome)} (${dinheiro(i.centavos)} un.)</span><strong>${dinheiro(i.centavos * i.quantidade)}</strong></div>`
      ).join('');

      container.innerHTML = `<section class="painel institucional">
        <small>Checkout acadêmico</small>
        <h1>Revisar e simular pedido</h1>
        <div class="status-contato status-aviso">Pagamento exclusivamente simulado para demonstração acadêmica. Não informe dados reais de cartão, CVV ou CPF. Nenhuma cobrança real será realizada.</div>

        <div class="bloco-conta">
          <div class="admin-topo">
            <h2>1. Endereço de entrega</h2>
            <button type="button" class="botao-secundario" id="chk-toggle-end">${mostrandoFormEnd ? 'Ocultar formulário' : '+ Novo endereço'}</button>
          </div>
          ${listaEndHtml}
          ${mostrandoFormEnd ? renderFormEndereco({ rotulo: 'Casa', uf: 'RS', principal: enderecosCache.length === 0 ? 1 : 0 }, 'chk-end') : ''}
        </div>

        <div class="bloco-conta">
          <h2>2. Resumo dos produtos</h2>
          <div class="checkout-resumo">
            ${resumoHtml}
            <div class="checkout-total"><span>Total calculado</span><strong>${dinheiro(totalAtual)}</strong></div>
          </div>
          <a class="link" href="#carrinho">Editar carrinho</a>
        </div>

        <div class="bloco-conta">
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
        </div>

        <div class="bloco-conta">
          <label class="admin-check">
            <input type="checkbox" id="chk-confirmar" ${confirmado ? 'checked' : ''}>
            Confirmo a revisão dos produtos, do endereço e do pagamento exclusivamente simulado.
          </label>
          <div id="chk-status" class="status-contato ${avisoCheckout.tipo ? 'status-' + avisoCheckout.tipo : ''}" role="status" aria-live="polite">${escapar(avisoCheckout.texto)}</div>
          <div class="acoes-rodape">
            <button type="button" id="chk-finalizar" class="principal" ${enviando || !enderecoSelecionado ? 'disabled' : ''}>${enviando ? 'Registrando pedido...' : 'Concluir pedido simulado'}</button>
            <a class="link" href="#catalogo">Voltar ao catálogo</a>
          </div>
        </div>
      </section>`;

      container.querySelector('#chk-toggle-end')?.addEventListener('click', () => {
        mostrandoFormEnd = !mostrandoFormEnd;
        desenhar();
      });

      container.querySelector('[data-end-cancelar]')?.addEventListener('click', () => {
        mostrandoFormEnd = false;
        desenhar();
      });

      container.querySelectorAll('input[name="checkout_endereco"]').forEach(r => {
        r.addEventListener('change', () => {
          enderecoSelecionado = Number(r.value);
          chaveIdempotencia = gerarChaveIdempotencia();
          desenhar();
        });
      });

      container.querySelectorAll('input[name="metodo_pagamento"]').forEach(r => {
        r.addEventListener('change', () => {
          metodo = r.value;
          chaveIdempotencia = gerarChaveIdempotencia();
          desenhar();
        });
      });

      container.querySelectorAll('input[name="resultado_simulacao"]').forEach(r => {
        r.addEventListener('change', () => {
          resultadoSimulacao = r.value;
          chaveIdempotencia = gerarChaveIdempotencia();
          desenhar();
        });
      });

      container.querySelector('#chk-confirmar')?.addEventListener('change', ev => {
        confirmado = ev.target.checked;
      });

      const formEnd = container.querySelector('[data-end-form="chk-end"]');
      if (formEnd) {
        formEnd.addEventListener('submit', async ev => {
          ev.preventDefault();
          const dados = {
            rotulo: formEnd.querySelector('#chk-end-rotulo').value.trim(),
            cep: formEnd.querySelector('#chk-end-cep').value.trim(),
            logradouro: formEnd.querySelector('#chk-end-logradouro').value.trim(),
            numero: formEnd.querySelector('#chk-end-numero').value.trim(),
            complemento: formEnd.querySelector('#chk-end-complemento').value.trim(),
            bairro: formEnd.querySelector('#chk-end-bairro').value.trim(),
            cidade: formEnd.querySelector('#chk-end-cidade').value.trim(),
            uf: formEnd.querySelector('#chk-end-uf').value.trim().toUpperCase(),
            principal: formEnd.querySelector('#chk-end-principal').checked
          };
          const campos = ['rotulo', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'];
          const erros = validarEnderecoCliente(dados);
          let primeiro = null;
          for (const c of campos) {
            const inp = formEnd.querySelector(`#chk-end-${c}`);
            const errEl = formEnd.querySelector(`#erro-chk-end-${c}`);
            if (errEl) errEl.textContent = erros[c] || '';
            if (inp) {
              if (erros[c]) { inp.setAttribute('aria-invalid', 'true'); if (!primeiro) primeiro = inp; }
              else inp.removeAttribute('aria-invalid');
            }
          }
          if (primeiro) { primeiro.focus?.(); return; }

          const btn = formEnd.querySelector('[data-end-salvar]');
          btn.disabled = true;
          btn.textContent = 'Salvando...';
          const res = await apiPost('enderecos.php', { acao: 'criar', ...dados });
          if (res.status === 201 && res.dados?.ok) {
            enderecosCache = res.dados.enderecos || [];
            enderecoSelecionado = res.dados.endereco?.id || enderecosCache[0]?.id || 0;
            mostrandoFormEnd = false;
            avisoCheckout = { tipo: 'sucesso', texto: 'Endereço salvo e selecionado para entrega.' };
            desenhar();
          } else {
            btn.disabled = false;
            btn.textContent = 'Salvar endereço';
            const st = formEnd.querySelector('[data-end-form-status]');
            if (st) { st.className = 'status-contato status-erro'; st.textContent = res.dados?.mensagem || 'Não foi possível salvar o endereço.'; }
          }
        });
      }

      container.querySelector('#chk-finalizar')?.addEventListener('click', async () => {
        if (enviando) return;
        if (root.NexoPwa?.estaOffline?.()) {
          root.NexoPwa.atualizarBarraRede(false);
          avisoCheckout = { tipo: 'aviso', texto: 'Sem conexão com a internet. O pedido não foi enviado; seu carrinho e sua seleção foram preservados.' };
          desenhar();
          return;
        }
        if (!enderecoSelecionado) {
          avisoCheckout = { tipo: 'erro', texto: 'Cadastre e selecione um endereço de entrega.' };
          desenhar();
          return;
        }
        if (!confirmado) {
          avisoCheckout = { tipo: 'erro', texto: 'Marque a confirmação de revisão antes de concluir o pedido.' };
          desenhar();
          container.querySelector('#chk-confirmar')?.focus?.();
          return;
        }

        enviando = true;
        avisoCheckout = { tipo: '', texto: '' };
        desenhar();

        try {
          const payload = {
            acao: 'criar',
            endereco_id: enderecoSelecionado,
            metodo_pagamento: metodo,
            resultado_simulacao: resultadoSimulacao,
            confirmado: true,
            chave_idempotencia: chaveIdempotencia,
            itens: hooks.obterItensCarrinho().map(i => ({ produto_id: i.id, quantidade: i.quantidade }))
          };
          const res = await apiPost('pedidos.php', payload);
          if ((res.status === 200 || res.status === 201) && res.dados?.ok) {
            if (res.dados.aprovado) {
              avisoGlobalPedidos = res.dados.mensagem || 'Pedido simulado registrado com sucesso.';
              hooks.limparSacola();
              await hooks.recarregarCatalogo();
              location.hash = 'pedidos';
              return;
            }
            // Pagamento simulado recusado: preserva carrinho e gera nova chave para eventual nova tentativa
            chaveIdempotencia = gerarChaveIdempotencia();
            avisoCheckout = { tipo: 'aviso', texto: res.dados.mensagem };
          } else {
            avisoCheckout = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível registrar o pedido.' };
            if (res.status === 409) {
              chaveIdempotencia = gerarChaveIdempotencia();
              await hooks.recarregarCatalogo();
            }
          }
        } catch {
          const semRede = Boolean(root.NexoPwa?.estaOffline?.());
          if (semRede) {
            root.NexoPwa.atualizarBarraRede(false);
            avisoCheckout = { tipo: 'aviso', texto: 'Conexão perdida durante o envio. O pedido não foi confirmado; seus itens foram preservados.' };
          } else {
            avisoCheckout = { tipo: 'erro', texto: 'Servidor temporariamente indisponível ao registrar o pedido. Seus itens foram preservados.' };
          }
        } finally {
          enviando = false;
          if (location.hash === '#revisao') desenhar();
        }
      });
    };

    desenhar();
  }

  async function montarPedidos(container, hooks) {
    const sess = root.NexoConta?.estadoSessao?.() || { autenticado: false, bancoDisponivel: false };
    const locais = hooks.obterPedidosLocais();

    if (!sess.autenticado) {
      const locaisHtml = locais.length
        ? `<div class="bloco-conta"><h2>Simulações salvas neste navegador</h2><p class="dica-campo">Registros locais de demonstração (não vinculados a uma conta online).</p>${locais.map(p =>
            `<article class="admin-card"><strong>${escapar(p.data)} · ${dinheiro(p.total)}</strong><p>${escapar(p.resumo)}</p></article>`
          ).join('')}</div>`
        : '';
      container.innerHTML = `<section class="painel institucional">
        <small>Pedidos</small>
        <h1>Meus pedidos</h1>
        <div class="status-contato status-aviso">Entre na sua conta para acompanhar seus pedidos persistentes com status, endereço e pagamento simulado.</div>
        <div class="acoes-rodape">
          <a class="acao principal" href="#conta">Entrar ou criar conta</a>
          <a class="link" href="#catalogo">Voltar ao catálogo</a>
        </div>
        ${locaisHtml}
      </section>`;
      return;
    }

    container.innerHTML = '<section class="painel"><p>Carregando seus pedidos...</p></section>';
    const res = await apiGet('pedidos.php');
    if (res.status !== 200 || !res.dados?.ok) {
      container.innerHTML = `<section class="painel institucional"><h1>Meus pedidos</h1><div class="status-contato status-erro">${escapar(res.dados?.mensagem || 'Não foi possível carregar seu histórico de pedidos.')}</div><a class="link" href="#catalogo">Voltar ao catálogo</a></section>`;
      return;
    }

    const pedidos = res.dados.pedidos || [];
    const banner = avisoGlobalPedidos
      ? `<div class="status-contato status-sucesso" role="status" aria-live="polite">${escapar(avisoGlobalPedidos)}</div>`
      : '';
    avisoGlobalPedidos = '';

    const abertoSet = new Set(pedidos.length ? [pedidos[0].id] : []);
    const desenhar = () => {
      const cardsHtml = pedidos.length ? pedidos.map(p => {
        const aberto = abertoSet.has(p.id);
        const pagBadge = p.pagamento_status === 'aprovado' ? 'badge-ok' : 'badge-erro';
        const pagTexto = p.pagamento_status === 'aprovado' ? 'Simulação aprovada' : 'Simulação recusada';
        return `<article class="admin-card">
          <div class="admin-card-topo">
            <div class="admin-item-info">
              <div class="admin-item-cabecalho">
                <strong>${escapar(p.codigo)}</strong>
                <span class="badge ${BADGE_STATUS[p.status] || 'badge-neutro'}">${escapar(ROTULO_STATUS[p.status] || p.status)}</span>
                <span class="badge ${pagBadge}">${escapar(pagTexto)}</span>
              </div>
              <p>${escapar(formatarData(p.criado_em))} · ${escapar(ROTULO_METODO[p.metodo_pagamento] || p.metodo_pagamento)} · Total simulado: <strong>${dinheiro(p.total_centavos)}</strong></p>
            </div>
            <button type="button" class="botao-secundario" data-ped-toggle="${p.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar detalhes' : 'Ver detalhes'}</button>
          </div>
          ${passoAndamento(p.status)}
          ${aberto ? `<div class="admin-detalhe-caixa">
            ${p.endereco_resumo ? `<p><strong>Entrega:</strong> ${escapar(p.endereco_resumo)}</p>` : ''}
            <ul class="admin-sublista">${(p.itens || []).map(i =>
              `<li><span>${i.quantidade} × ${escapar(i.produto_nome)} (${dinheiro(i.preco_unitario_centavos)} un.)</span><strong>${dinheiro(i.subtotal_centavos)}</strong></li>`
            ).join('')}</ul>
          </div>` : ''}
        </article>`;
      }).join('') : '<p class="lead">Você ainda não registrou nenhum pedido simulado nesta conta.</p>';

      container.innerHTML = `<section class="painel institucional">
        <small>Histórico persistente</small>
        <h1>Meus pedidos (${pedidos.length})</h1>
        ${banner}
        <p class="dica-campo">Pedidos registrados em banco de dados para demonstração acadêmica, sem cobrança ou envio real.</p>
        <div class="admin-lista">${cardsHtml}</div>
        <div class="acoes-rodape">
          <a class="acao principal" href="#catalogo">Explorar catálogo</a>
          <a class="link" href="#conta">Gerenciar endereços</a>
        </div>
      </section>`;

      container.querySelectorAll('[data-ped-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.pedToggle);
          if (abertoSet.has(id)) abertoSet.delete(id);
          else abertoSet.add(id);
          desenhar();
        });
      });
    };

    desenhar();
  }

  function limparCache() {
    enderecosCache = [];
    avisoGlobalPedidos = '';
  }

  root.NexoPedidos = { montarEnderecos, montarCheckout, montarPedidos, validarEnderecoCliente, limparCache };
})(typeof window !== 'undefined' ? window : globalThis);
