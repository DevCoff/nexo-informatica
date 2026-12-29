'use strict';
(function (root) {
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const dinheiro = centavos => moeda.format((Number(centavos) || 0) / 100);

  const estadoAdmin = {
    aba: 'dashboard',
    csrf: '',
    metricas: null,
    categorias: [],
    imagens: [],
    filtros: { q: '', categoria_id: '', status: 'todos', estoque: 'todos', pagina: 1 },
    lista: { itens: [], total: 0, pagina: 1, total_paginas: 1 },
    editando: null,
    aviso: { tipo: '', texto: '' },
    ocupado: false
  };

  function escapar(s) {
    return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function formatarPrecoInput(centavos) {
    return ((Number(centavos) || 0) / 100).toFixed(2).replace('.', ',');
  }

  function parseCentavos(texto) {
    const limpo = String(texto ?? '').trim().replaceAll('.', '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return NaN;
    return Math.round(Number(limpo) * 100);
  }

  async function apiGet(params) {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch('admin.php?' + qs, { credentials: 'same-origin' });
    let dados = null;
    try { dados = await res.json(); } catch {}
    if (dados?.csrf) estadoAdmin.csrf = String(dados.csrf);
    return { status: res.status, dados };
  }

  async function apiPost(payload) {
    const res = await fetch('admin.php', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': estadoAdmin.csrf
      },
      body: JSON.stringify(payload)
    });
    let dados = null;
    try { dados = await res.json(); } catch {}
    return { status: res.status, dados };
  }

  function cardMetrica(titulo, valor, detalhe, destaque = '') {
    return `<article class="admin-kpi ${destaque}">
      <span>${escapar(titulo)}</span>
      <strong>${Number(valor) || 0}</strong>
      ${detalhe ? `<small>${escapar(detalhe)}</small>` : ''}
    </article>`;
  }

  function renderDashboard() {
    const m = estadoAdmin.metricas;
    if (!m) return '<p>Carregando indicadores...</p>';
    return `<div class="admin-topo">
        <div><small>Visão geral</small><h1>Painel administrativo</h1></div>
        <button type="button" class="principal" data-admin-aba="produtos">Gerenciar produtos</button>
      </div>
      <div class="admin-kpis">
        ${cardMetrica('Produtos ativos', m.produtos_ativos, m.produtos_inativos ? `${m.produtos_inativos} inativo(s)` : 'Catálogo publicado')}
        ${cardMetrica('Sem estoque', m.sem_estoque, 'Ativos com 0 un.', m.sem_estoque > 0 ? 'kpi-alerta' : '')}
        ${cardMetrica('Estoque baixo', m.estoque_baixo, 'Entre 1 e 5 un.', m.estoque_baixo > 0 ? 'kpi-aviso' : '')}
        ${cardMetrica('Clientes', m.total_clientes, 'Contas cadastradas')}
        ${cardMetrica('Mensagens pendentes', m.mensagens_pendentes, 'Recebidas ou em atendimento', m.mensagens_pendentes > 0 ? 'kpi-aviso' : '')}
      </div>`;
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
      <div class="admin-paginacao">
        <button type="button" class="botao-secundario" data-admin-pag="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''}>Anterior</button>
        <span>Página ${pagina} de ${total_paginas}</span>
        <button type="button" class="botao-secundario" data-admin-pag="${pagina + 1}" ${pagina >= total_paginas ? 'disabled' : ''}>Próxima</button>
      </div>`;
  }

  function renderLayout() {
    const avisoHtml = estadoAdmin.aviso.texto
      ? `<div id="admin-aviso" class="status-contato status-${estadoAdmin.aviso.tipo}" role="status" aria-live="polite">${escapar(estadoAdmin.aviso.texto)}</div>`
      : '<div id="admin-aviso" class="status-contato" role="status" aria-live="polite"></div>';

    return `<div class="admin-shell">
      <aside class="admin-sidebar" aria-label="Navegação administrativa">
        <small>Administração</small>
        <div class="admin-nav" role="navigation" aria-label="Seções do painel">
          <button type="button" data-admin-aba="dashboard" aria-current="${estadoAdmin.aba === 'dashboard' ? 'page' : 'false'}">Dashboard</button>
          <button type="button" data-admin-aba="produtos" aria-current="${estadoAdmin.aba === 'produtos' ? 'page' : 'false'}">Produtos</button>
          <a href="#inicio" class="admin-voltar">← Voltar à loja</a>
        </div>
      </aside>
      <section class="painel admin-conteudo">
        ${avisoHtml}
        ${estadoAdmin.aba === 'produtos' ? renderProdutos() : renderDashboard()}
      </section>
    </div>`;
  }

  function renderBloqueado(titulo, mensagem, mostrarLogin) {
    return `<section class="painel institucional">
      <small>Administração</small>
      <h1>${escapar(titulo)}</h1>
      <div class="status-contato status-aviso">${escapar(mensagem)}</div>
      <div class="acoes-rodape">
        ${mostrarLogin ? '<a class="acao principal" href="#conta">Ir para Minha conta</a>' : ''}
        <a class="link" href="#inicio">Voltar à loja</a>
      </div>
    </section>`;
  }

  async function carregarDados() {
    const dash = await apiGet({ acao: 'dashboard' });
    if (dash.status === 401) return { acesso: 401, mensagem: 'Entre com uma conta de administrador para acessar o painel.' };
    if (dash.status === 403) return { acesso: 403, mensagem: 'Acesso restrito a administradores.' };
    if (dash.status !== 200 || !dash.dados?.ok) return { acesso: 503, mensagem: dash.dados?.mensagem || 'Painel administrativo indisponível no momento.' };

    estadoAdmin.metricas = dash.dados.metricas;
    estadoAdmin.categorias = dash.dados.categorias || [];
    estadoAdmin.imagens = dash.dados.imagens || [];

    if (estadoAdmin.aba === 'produtos') {
      const f = estadoAdmin.filtros;
      const lista = await apiGet({
        acao: 'produtos',
        q: f.q,
        categoria_id: f.categoria_id,
        status: f.status,
        estoque: f.estoque,
        pagina: f.pagina
      });
      if (lista.status === 200 && lista.dados?.ok) {
        estadoAdmin.lista = lista.dados;
      }
    }
    return { acesso: 200 };
  }

  async function montar(container, hooks) {
    if (typeof document !== 'undefined' && document.body?.dataset?.modo === 'portatil') {
      container.innerHTML = renderBloqueado(
        'Painel administrativo',
        'O painel administrativo exige o servidor PHP autenticado com banco de dados e não é simulado na versão portátil.',
        false
      );
      return;
    }

    container.innerHTML = '<section class="painel"><p>Verificando acesso administrativo...</p></section>';
    const acesso = await carregarDados();
    if (acesso.acesso !== 200) {
      container.innerHTML = renderBloqueado('Acesso restrito', acesso.mensagem, acesso.acesso === 401);
      return;
    }

    container.innerHTML = renderLayout();
    vincularEventos(container, hooks);
  }

  function vincularEventos(container, hooks) {
    const recarregar = async () => {
      const r = await carregarDados();
      if (r.acesso !== 200) {
        container.innerHTML = renderBloqueado('Acesso restrito', r.mensagem, r.acesso === 401);
        return;
      }
      container.innerHTML = renderLayout();
      vincularEventos(container, hooks);
    };

    container.querySelectorAll('[data-admin-aba]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.aba = btn.dataset.adminAba;
        estadoAdmin.aviso = { tipo: '', texto: '' };
        recarregar();
      });
    });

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
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
        container.querySelector('#adm-nome')?.focus?.();
      });
    }

    container.querySelectorAll('[data-admin-cancelar]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.editando = null;
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
      });
    });

    container.querySelectorAll('[data-admin-editar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.adminEditar);
        const prod = estadoAdmin.lista.itens.find(i => i.id === id);
        if (!prod) return;
        estadoAdmin.editando = { ...prod };
        estadoAdmin.aviso = { tipo: '', texto: '' };
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
        container.querySelector('#adm-nome')?.focus?.();
      });
    });

    container.querySelectorAll('[data-admin-status]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (estadoAdmin.ocupado) return;
        const id = Number(btn.dataset.adminStatus);
        const ativo = Number(btn.dataset.ativo);
        estadoAdmin.ocupado = true;
        btn.disabled = true;
        try {
          const res = await apiPost({ acao: 'alternar_status', id, ativo });
          if (res.status === 200 && res.dados?.ok) {
            estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
            await hooks.recarregarCatalogo();
            await recarregar();
          } else {
            estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível alterar o status.' };
            await recarregar();
          }
        } finally {
          estadoAdmin.ocupado = false;
        }
      });
    });

    container.querySelectorAll('[data-admin-pag]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.filtros.pagina = Math.max(1, Number(btn.dataset.adminPag));
        recarregar();
      });
    });

    const inputBusca = container.querySelector('#admin-busca');
    if (inputBusca) {
      let debounce;
      inputBusca.addEventListener('input', () => {
        estadoAdmin.filtros.q = inputBusca.value;
        estadoAdmin.filtros.pagina = 1;
        clearTimeout(debounce);
        debounce = setTimeout(() => recarregar().then(() => {
          const novo = container.querySelector('#admin-busca');
          if (novo) { novo.focus(); novo.setSelectionRange(novo.value.length, novo.value.length); }
        }), 250);
      });
    }

    for (const [id, chave] of [['#admin-cat', 'categoria_id'], ['#admin-status', 'status'], ['#admin-estoque', 'estoque']]) {
      const sel = container.querySelector(id);
      if (sel) {
        sel.addEventListener('change', () => {
          estadoAdmin.filtros[chave] = sel.value;
          estadoAdmin.filtros.pagina = 1;
          recarregar();
        });
      }
    }

    const selImg = container.querySelector('#adm-imagem');
    if (selImg) {
      selImg.addEventListener('change', () => {
        const previa = container.querySelector('#adm-img-previa');
        if (previa) previa.src = 'img/' + encodeURIComponent(selImg.value) + '.svg';
      });
    }

    const form = container.querySelector('#form-admin-produto');
    if (form) {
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
          centavos: 'adm-preco',
          estoque: 'adm-estoque',
          imagem: 'adm-imagem',
          descricao: 'adm-descricao'
        };
        const erros = {};
        if (nome.length < 2) erros.nome = 'Informe pelo menos 2 caracteres.';
        if (!Number.isInteger(centavos) || centavos <= 0) erros.centavos = 'Informe um preço válido maior que zero (ex.: 249,90).';
        if (!Number.isInteger(estoque) || estoque < 0) erros.estoque = 'O estoque não pode ser negativo.';
        if (descricao.length < 4) erros.descricao = 'Informe uma descrição com pelo menos 4 caracteres.';

        const mostrarErros = errObj => {
          let primeiro = null;
          for (const [k, idEl] of Object.entries(mapa)) {
            const saida = form.querySelector('#erro-' + (k === 'centavos' ? 'adm-centavos' : idEl));
            const campo = form.querySelector('#' + idEl);
            const msg = errObj[k] || '';
            if (saida) saida.textContent = msg;
            if (campo) {
              if (msg) { campo.setAttribute('aria-invalid', 'true'); if (!primeiro) primeiro = campo; }
              else campo.removeAttribute('aria-invalid');
            }
          }
          return primeiro;
        };

        const foco = mostrarErros(erros);
        if (foco) { foco.focus?.(); return; }

        const btn = form.querySelector('#adm-salvar');
        const statusEl = form.querySelector('#adm-form-status');
        estadoAdmin.ocupado = true;
        btn.disabled = true;
        btn.textContent = 'Salvando...';

        try {
          const payload = {
            acao: estadoAdmin.editando?.id ? 'editar_produto' : 'criar_produto',
            id: estadoAdmin.editando?.id || undefined,
            nome, categoria_id, centavos, estoque, imagem, descricao, ativo
          };
          const res = await apiPost(payload);
          if ((res.status === 200 || res.status === 201) && res.dados?.ok) {
            estadoAdmin.editando = null;
            estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
            await hooks.recarregarCatalogo();
            await recarregar();
          } else {
            const f = mostrarErros(res.dados?.erros || {});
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
  }

  root.NexoAdmin = { montar, parseCentavos };
})(typeof window !== 'undefined' ? window : globalThis);
