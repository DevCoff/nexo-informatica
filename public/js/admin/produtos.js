'use strict';
(function (root) {
  const { escapar, dinheiro } = root.NexoFormato;
  const { aplicarErros } = root.NexoFormulario;
  const { dados: estadoAdmin, geracaoAtual, ehGeracaoAtual, renderPaginacao, vincularPaginacao, vincularBuscaDebounced } = root.NexoAdminInterno.estado;
  const { apiPost } = root.NexoAdminInterno.api;

  function formatarPrecoInput(centavos) {
    return ((Number(centavos) || 0) / 100).toFixed(2).replace('.', ',');
  }

  function parseCentavos(texto) {
    const limpo = String(texto ?? '').trim().replaceAll('.', '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return NaN;
    return Math.round(Number(limpo) * 100);
  }

  function renderFormulario() {
    const p = estadoAdmin.editando;
    if (!p) return '';
    const novo = !p.id;
    const catOpcoes = estadoAdmin.categorias.map(c =>
      `<option value="${c.id}" ${Number(p.categoria_id) === c.id ? 'selected' : ''}>${escapar(c.nome)}</option>`
    ).join('');
    const imgOpcoes = estadoAdmin.imagens.map(img =>
      `<option value="${escapar(img)}" ${p.imagem === img ? 'selected' : ''}>${escapar(img)}</option>`
    ).join('');
    const imgAtual = p.imagem || estadoAdmin.imagens[0] || 'fone';

    return `<form id="form-admin-produto" class="admin-form form-contato" novalidate>
      <div class="admin-topo">
        <h2>${novo ? 'Cadastrar produto' : `Editar produto #${p.id}`}</h2>
        <button type="button" class="botao-secundario" data-admin-cancelar>Cancelar</button>
      </div>
      <div class="admin-form-grid">
        <div class="campo">
          <label for="adm-nome">Nome</label>
          <input id="adm-nome" name="nome" type="text" maxlength="120" required value="${escapar(p.nome || '')}" aria-describedby="erro-adm-nome">
          <p class="erro-campo" id="erro-adm-nome" role="alert"></p>
        </div>
        <div class="campo">
          <label for="adm-categoria">Categoria</label>
          <select id="adm-categoria" name="categoria_id" aria-describedby="erro-adm-categoria">${catOpcoes}</select>
          <p class="erro-campo" id="erro-adm-categoria" role="alert"></p>
        </div>
        <div class="campo">
          <label for="adm-preco">Preço (R$)</label>
          <input id="adm-preco" name="preco" type="text" inputmode="decimal" placeholder="249,90" required value="${p.centavos ? formatarPrecoInput(p.centavos) : ''}" aria-describedby="erro-adm-centavos">
          <p class="erro-campo" id="erro-adm-centavos" role="alert"></p>
        </div>
        <div class="campo">
          <label for="adm-estoque">Estoque (unidades)</label>
          <input id="adm-estoque" name="estoque" type="number" min="0" max="999999" step="1" required value="${p.estoque ?? 0}" aria-describedby="erro-adm-estoque">
          <p class="erro-campo" id="erro-adm-estoque" role="alert"></p>
        </div>
        <div class="campo">
          <label for="adm-imagem">Ilustração SVG</label>
          <div class="admin-img-select">
            <img id="adm-img-previa" src="img/${encodeURIComponent(imgAtual)}.svg" alt="">
            <select id="adm-imagem" name="imagem" aria-describedby="erro-adm-imagem">${imgOpcoes}</select>
          </div>
          <p class="erro-campo" id="erro-adm-imagem" role="alert"></p>
        </div>
        <div class="campo">
          <label for="adm-ativo">Visibilidade</label>
          <label class="admin-check"><input id="adm-ativo" name="ativo" type="checkbox" ${(p.ativo ?? 1) ? 'checked' : ''}> Produto ativo na loja</label>
        </div>
      </div>
      <div class="campo">
        <label for="adm-descricao">Descrição e especificações</label>
        <input id="adm-descricao" name="descricao" type="text" maxlength="255" required value="${escapar(p.descricao || '')}" aria-describedby="erro-adm-descricao">
        <p class="erro-campo" id="erro-adm-descricao" role="alert"></p>
      </div>
      <div id="adm-form-status" class="status-contato" role="status" aria-live="polite"></div>
      <div class="acoes-rodape">
        <button type="submit" id="adm-salvar" class="principal">${novo ? 'Salvar produto' : 'Salvar alterações'}</button>
        <button type="button" class="botao-secundario" data-admin-cancelar>Fechar formulário</button>
      </div>
    </form>`;
  }

  function renderProdutos() {
    const f = estadoAdmin.filtros;
    const { itens, total, pagina, total_paginas } = estadoAdmin.lista;
    const catOpcoes = `<option value="">Todas as categorias</option>` + estadoAdmin.categorias.map(c =>
      `<option value="${c.id}" ${String(f.categoria_id) === String(c.id) ? 'selected' : ''}>${escapar(c.nome)}</option>`
    ).join('');

    const linhas = itens.length ? itens.map(p => {
      const classeEstoque = p.estoque === 0 ? 'badge-erro' : p.estoque <= 5 ? 'badge-aviso' : 'badge-ok';
      const textoEstoque = p.estoque === 0 ? 'Sem estoque' : `${p.estoque} un.`;
      return `<article class="admin-item ${p.ativo ? '' : 'admin-inativo'}">
        <img src="img/${encodeURIComponent(p.imagem)}.svg" alt="">
        <div class="admin-item-info">
          <div class="admin-item-cabecalho">
            <strong>#${p.id} ${escapar(p.nome)}</strong>
            <span class="badge ${p.ativo ? 'badge-ok' : 'badge-neutro'}">${p.ativo ? 'Ativo' : 'Inativo'}</span>
            <span class="badge ${classeEstoque}">${textoEstoque}</span>
          </div>
          <p>${escapar(p.categoria)} · ${escapar(p.descricao)}</p>
        </div>
        <div class="admin-item-lado">
          <strong class="preco">${dinheiro(p.centavos)}</strong>
          <div class="admin-item-acoes">
            <button type="button" class="botao-secundario" data-admin-editar="${p.id}">Editar</button>
            <button type="button" class="botao-secundario" data-admin-status="${p.id}" data-ativo="${p.ativo ? 0 : 1}">${p.ativo ? 'Desativar' : 'Ativar'}</button>
          </div>
        </div>
      </article>`;
    }).join('') : '<p class="lead">Nenhum produto encontrado para os filtros atuais.</p>';

    return `<div class="admin-topo">
        <div><small>Catálogo</small><h1>Produtos (${total})</h1></div>
        <button type="button" id="adm-novo-btn" class="principal" data-admin-novo>+ Novo produto</button>
      </div>
      ${renderFormulario()}
      <div class="admin-filtros">
        <input id="admin-busca" type="search" aria-label="Pesquisar produtos no painel" placeholder="Pesquisar por nome ou descrição" value="${escapar(f.q)}">
        <select id="admin-cat" aria-label="Filtrar por categoria">${catOpcoes}</select>
        <select id="admin-status" aria-label="Filtrar por status">
          <option value="todos" ${f.status === 'todos' ? 'selected' : ''}>Todos os status</option>
          <option value="ativos" ${f.status === 'ativos' ? 'selected' : ''}>Somente ativos</option>
          <option value="inativos" ${f.status === 'inativos' ? 'selected' : ''}>Somente inativos</option>
        </select>
        <select id="admin-estoque" aria-label="Filtrar por estoque">
          <option value="todos" ${f.estoque === 'todos' ? 'selected' : ''}>Todo o estoque</option>
          <option value="zerado" ${f.estoque === 'zerado' ? 'selected' : ''}>Sem estoque (0)</option>
          <option value="baixo" ${f.estoque === 'baixo' ? 'selected' : ''}>Estoque baixo (1–5)</option>
          <option value="normal" ${f.estoque === 'normal' ? 'selected' : ''}>Acima de 5</option>
        </select>
      </div>
      <div class="admin-lista">${linhas}</div>
      ${renderPaginacao('data-admin-pag', pagina, total_paginas)}`;
  }

  async function executarAlternarStatus(id, ativo, ctx) {
    if (estadoAdmin.ocupado) return;
    const g = geracaoAtual();
    estadoAdmin.ocupado = true;
    try {
      const res = await apiPost({ acao: 'alternar_status', id, ativo });
      if (!ehGeracaoAtual(g)) return;
      if (res.status === 200 && res.dados?.ok) {
        estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
        await ctx.hooks.recarregarCatalogo();
        if (!ehGeracaoAtual(g)) return;
        await ctx.recarregar();
      } else if (res.status === 403 && res.dados?.reautenticacao_necessaria) {
        estadoAdmin.reauthPendente = {
          mensagem: res.dados.mensagem || 'Confirme sua senha de administrador para desativar este produto.',
          retomar: () => executarAlternarStatus(id, ativo, ctx)
        };
        ctx.desenhar();
      } else {
        estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível alterar o status.' };
        await ctx.recarregar();
      }
    } finally {
      estadoAdmin.ocupado = false;
    }
  }

  function vincularFormulario(form, ctx) {
    const selImg = form.querySelector('#adm-imagem');
    if (selImg) {
      selImg.addEventListener('change', () => {
        const previa = form.querySelector('#adm-img-previa');
        if (previa) previa.src = 'img/' + encodeURIComponent(selImg.value) + '.svg';
      });
    }

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (estadoAdmin.ocupado) return;
      const nome = form.querySelector('#adm-nome').value.trim();
      const categoria_id = Number(form.querySelector('#adm-categoria').value);
      const centavos = parseCentavos(form.querySelector('#adm-preco').value);
      const estoque = Number(form.querySelector('#adm-estoque').value);
      const imagem = form.querySelector('#adm-imagem').value;
      const descricao = form.querySelector('#adm-descricao').value.trim();
      const ativo = form.querySelector('#adm-ativo').checked ? 1 : 0;

      const mapa = {
        nome: 'adm-nome',
        categoria_id: 'adm-categoria',
        centavos: { input: '#adm-preco', erro: '#erro-adm-centavos' },
        estoque: 'adm-estoque',
        imagem: 'adm-imagem',
        descricao: 'adm-descricao'
      };
      const erros = {};
      if (nome.length < 2) erros.nome = 'Informe pelo menos 2 caracteres.';
      if (!Number.isInteger(centavos) || centavos <= 0) erros.centavos = 'Informe um preço válido maior que zero (ex.: 249,90).';
      if (!Number.isInteger(estoque) || estoque < 0) erros.estoque = 'O estoque não pode ser negativo.';
      if (descricao.length < 4) erros.descricao = 'Informe uma descrição com pelo menos 4 caracteres.';

      const foco = aplicarErros(form, mapa, erros);
      if (foco) { foco.focus?.(); return; }

      const btn = form.querySelector('#adm-salvar');
      const statusEl = form.querySelector('#adm-form-status');
      estadoAdmin.ocupado = true;
      btn.disabled = true;
      btn.textContent = 'Salvando...';

      try {
        const res = await apiPost({
          acao: estadoAdmin.editando?.id ? 'editar_produto' : 'criar_produto',
          id: estadoAdmin.editando?.id || undefined,
          nome, categoria_id, centavos, estoque, imagem, descricao, ativo
        });
        if ((res.status === 200 || res.status === 201) && res.dados?.ok) {
          estadoAdmin.editando = null;
          estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
          await ctx.hooks.recarregarCatalogo();
          await ctx.recarregar();
        } else {
          const f = aplicarErros(form, mapa, res.dados?.erros || {});
          if (statusEl) {
            statusEl.className = 'status-contato status-erro';
            statusEl.textContent = res.dados?.mensagem || 'Não foi possível salvar o produto.';
          }
          f?.focus?.();
        }
      } finally {
        estadoAdmin.ocupado = false;
        if (btn.isConnected) {
          btn.disabled = false;
          btn.textContent = estadoAdmin.editando?.id ? 'Salvar alterações' : 'Salvar produto';
        }
      }
    });
  }

  function vincularProdutos(container, ctx) {
    const btnNovo = container.querySelector('[data-admin-novo]');
    if (btnNovo) {
      btnNovo.addEventListener('click', () => {
        estadoAdmin.editando = {
          categoria_id: estadoAdmin.categorias[0]?.id || 1,
          imagem: estadoAdmin.imagens[0] || 'fone',
          estoque: 0,
          ativo: 1
        };
        estadoAdmin.aviso = { tipo: '', texto: '' };
        ctx.desenhar();
        container.querySelector('#adm-nome')?.focus?.();
      });
    }

    container.querySelectorAll('[data-admin-cancelar]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.editando = null;
        ctx.desenhar();
      });
    });

    container.querySelectorAll('[data-admin-editar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const prod = estadoAdmin.lista.itens.find(i => i.id === Number(btn.dataset.adminEditar));
        if (!prod) return;
        estadoAdmin.editando = { ...prod };
        estadoAdmin.aviso = { tipo: '', texto: '' };
        ctx.desenhar();
        container.querySelector('#adm-nome')?.focus?.();
      });
    });

    container.querySelectorAll('[data-admin-status]').forEach(btn => {
      btn.addEventListener('click', () => {
        executarAlternarStatus(Number(btn.dataset.adminStatus), Number(btn.dataset.ativo), ctx);
      });
    });

    vincularPaginacao(container, 'data-admin-pag', pag => {
      estadoAdmin.filtros.pagina = pag;
      ctx.recarregar();
    });

    vincularBuscaDebounced(container, '#admin-busca', val => {
      estadoAdmin.filtros.q = val;
      estadoAdmin.filtros.pagina = 1;
    }, ctx.recarregar);

    for (const [id, chave] of [['#admin-cat', 'categoria_id'], ['#admin-status', 'status'], ['#admin-estoque', 'estoque']]) {
      const sel = container.querySelector(id);
      if (sel) {
        sel.addEventListener('change', () => {
          estadoAdmin.filtros[chave] = sel.value;
          estadoAdmin.filtros.pagina = 1;
          ctx.recarregar();
        });
      }
    }

    const form = container.querySelector('#form-admin-produto');
    if (form) vincularFormulario(form, ctx);
  }

  root.NexoAdminInterno.produtos = { parseCentavos, renderProdutos, vincularProdutos };
})(typeof window !== 'undefined' ? window : globalThis);
