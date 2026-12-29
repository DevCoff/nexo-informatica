'use strict';
(function (root) {
  const { escapar } = root.NexoFormato;
  const { aplicarErros } = root.NexoFormulario;
  const api = root.NexoPedidosInterno.api;

  const UFS = [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
    'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
    'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
  ];
  const CAMPOS_ENDERECO = ['rotulo', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'];

  function formatarCep(cep) {
    const d = String(cep ?? '').replace(/\D+/g, '');
    return d.length === 8 ? d.slice(0, 5) + '-' + d.slice(5) : d;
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

  function lerDadosFormEndereco(form, prefixo) {
    return {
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
  }

  function vincularFormEndereco(form, prefixo, aoEnviar) {
    const mapaCampos = Object.fromEntries(CAMPOS_ENDERECO.map(c => [c, `${prefixo}-${c}`]));
    const mostrarErros = errObj => aplicarErros(form, mapaCampos, errObj);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const dados = lerDadosFormEndereco(form, prefixo);
      const foco = mostrarErros(validarEnderecoCliente(dados));
      if (foco) { foco.focus?.(); return; }
      const btn = form.querySelector('[data-end-salvar]');
      const statusEl = form.querySelector('[data-end-form-status]');
      await aoEnviar(dados, { btn, statusEl, mostrarErros });
    });
  }

  function renderListaEnderecos(lista) {
    if (!lista.length) {
      return '<p class="dica-campo">Nenhum endereço cadastrado. Cadastre um endereço fictício para utilizar no checkout simulado.</p>';
    }
    return lista.map(e => `<article class="end-card">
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
    </article>`).join('');
  }

  async function montarEnderecos(container, opcoes = {}) {
    if (!container) return;
    const prefixo = opcoes.prefixo || 'end';
    const g = api.proximaGeracao();
    let editando = null;
    let aviso = { tipo: '', texto: '' };
    let ocupado = false;

    container.innerHTML = '<p>Carregando endereços...</p>';
    const carga = await api.apiGet('enderecos.php');
    if (!api.ehGeracaoVigente(g, container)) return;
    if (carga.status === 200 && carga.dados?.ok) {
      api.definirEnderecos(carga.dados.enderecos || []);
    } else {
      container.innerHTML = `<div class="status-contato status-erro">${escapar(carga.dados?.mensagem || 'Não foi possível carregar os endereços.')}</div>`;
      return;
    }

    const desenhar = () => {
      const lista = api.obterEnderecos();
      container.innerHTML = `<div class="admin-topo">
          <div><h2>Endereços de entrega</h2><p class="dica-campo">Utilize endereços fictícios para demonstração acadêmica. Alterações não modificam pedidos já registrados.</p></div>
          ${editando ? '' : '<button type="button" class="botao-secundario" data-end-novo>+ Novo endereço</button>'}
        </div>
        ${aviso.texto ? `<div class="status-contato status-${aviso.tipo}" role="status" aria-live="polite">${escapar(aviso.texto)}</div>` : ''}
        ${editando ? renderFormEndereco(editando, prefixo) : ''}
        <div class="end-lista">${renderListaEnderecos(lista)}</div>`;

      container.querySelector('[data-end-novo]')?.addEventListener('click', () => {
        editando = { rotulo: 'Casa', uf: 'RS', principal: lista.length === 0 ? 1 : 0 };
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
          const item = api.obterEnderecos().find(x => x.id === Number(btn.dataset.endEditar));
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
            const res = await api.apiPost('enderecos.php', { acao: 'definir_principal', id: Number(btn.dataset.endPrincipal) });
            if (!api.ehGeracaoVigente(g, container)) return;
            if (res.status === 200 && res.dados?.ok) {
              api.definirEnderecos(res.dados.enderecos || api.obterEnderecos());
              aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
              opcoes.aoAlterar?.(api.obterEnderecos());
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
        vincularFormEndereco(form, prefixo, async (dados, { btn, statusEl, mostrarErros }) => {
          if (ocupado) return;
          ocupado = true;
          btn.disabled = true;
          btn.textContent = 'Salvando...';
          try {
            const res = await api.apiPost('enderecos.php', {
              acao: editando?.id ? 'editar' : 'criar',
              id: editando?.id || undefined,
              ...dados
            });
            if (!api.ehGeracaoVigente(g, container)) return;
            if ((res.status === 200 || res.status === 201) && res.dados?.ok) {
              api.definirEnderecos(res.dados.enderecos || api.obterEnderecos());
              editando = null;
              aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
              opcoes.aoAlterar?.(api.obterEnderecos(), res.dados.endereco?.id);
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

  root.NexoPedidosInterno.enderecos = {
    formatarCep,
    validarEnderecoCliente,
    renderFormEndereco,
    vincularFormEndereco,
    montarEnderecos
  };
})(typeof window !== 'undefined' ? window : globalThis);
