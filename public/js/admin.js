'use strict';
(function (root) {
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const dinheiro = centavos => moeda.format((Number(centavos) || 0) / 100);
  const ROTULO_CONTATO = {
    recebido: 'Recebido',
    em_atendimento: 'Em atendimento',
    respondido: 'Respondido',
    arquivado: 'Arquivado'
  };
  const BADGE_CONTATO = {
    recebido: 'badge-aviso',
    em_atendimento: 'badge-info',
    respondido: 'badge-ok',
    arquivado: 'badge-neutro'
  };
  const ROTULO_PEDIDO = {
    simulado: 'Simulado',
    pendente: 'Pendente',
    confirmado: 'Confirmado',
    enviado: 'Enviado',
    entregue: 'Entregue',
    cancelado: 'Cancelado'
  };
  const BADGE_PEDIDO = {
    simulado: 'badge-neutro',
    pendente: 'badge-aviso',
    confirmado: 'badge-info',
    enviado: 'badge-info',
    entregue: 'badge-ok',
    cancelado: 'badge-erro'
  };
  const ROTULO_PAGAMENTO = { pix: 'Pix (simulado)', cartao: 'Cartão (simulado)' };

  const estadoAdmin = {
    aba: 'dashboard',
    csrf: '',
    metricas: null,
    categorias: [],
    imagens: [],
    filtros: { q: '', categoria_id: '', status: 'todos', estoque: 'todos', pagina: 1 },
    lista: { itens: [], total: 0, pagina: 1, total_paginas: 1 },
    filtrosPedidos: { q: '', status: 'todos', pagina: 1 },
    listaPedidos: { itens: [], total: 0, pagina: 1, total_paginas: 1, transicoes: {} },
    pedidoAberto: null,
    pedidoDetalhe: null,
    carregandoPedidoDetalhe: false,
    filtrosClientes: { q: '', situacao: 'todos', pagina: 1 },
    listaClientes: { itens: [], total: 0, pagina: 1, total_paginas: 1 },
    clienteAberto: null,
    clientePedidos: [],
    carregandoClientePedidos: false,
    filtrosContatos: { q: '', situacao: 'todos', pagina: 1 },
    listaContatos: { itens: [], total: 0, pagina: 1, total_paginas: 1 },
    contatoAberto: null,
    confirmarArquivar: null,
    editando: null,
    reauthPendente: null,
    aviso: { tipo: '', texto: '' },
    ocupado: false
  };

  function limparEstado() {
    estadoAdmin.csrf = '';
    estadoAdmin.metricas = null;
    estadoAdmin.lista = { itens: [], total: 0, pagina: 1, total_paginas: 1 };
    estadoAdmin.listaPedidos = { itens: [], total: 0, pagina: 1, total_paginas: 1, transicoes: {} };
    estadoAdmin.pedidoAberto = null;
    estadoAdmin.pedidoDetalhe = null;
    estadoAdmin.listaClientes = { itens: [], total: 0, pagina: 1, total_paginas: 1 };
    estadoAdmin.clienteAberto = null;
    estadoAdmin.clientePedidos = [];
    estadoAdmin.listaContatos = { itens: [], total: 0, pagina: 1, total_paginas: 1 };
    estadoAdmin.contatoAberto = null;
    estadoAdmin.confirmarArquivar = null;
    estadoAdmin.editando = null;
    estadoAdmin.reauthPendente = null;
    estadoAdmin.aviso = { tipo: '', texto: '' };
  }

  function escapar(s) {
    return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function formatarData(valor) {
    if (!valor) return '—';
    const d = new Date(String(valor).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return String(valor);
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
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
    const textoValor = typeof valor === 'string' ? escapar(valor) : String(Number(valor) || 0);
    return `<article class="admin-kpi ${destaque}">
      <span>${escapar(titulo)}</span>
      <strong>${textoValor}</strong>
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
        ${cardMetrica('Pedidos registrados', m.total_pedidos, `${m.pedidos_em_andamento || 0} em andamento`)}
        ${cardMetrica('Volume simulado', dinheiro(m.total_simulado_centavos), 'Valores fictícios (acadêmico)')}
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

  function renderClientes() {
    const f = estadoAdmin.filtrosClientes;
    const { itens, total, pagina, total_paginas } = estadoAdmin.listaClientes;
    const linhas = itens.length ? itens.map(c => {
      const aberto = estadoAdmin.clienteAberto === c.id;
      let historicoHtml = '';
      if (aberto) {
        if (estadoAdmin.carregandoClientePedidos) {
          historicoHtml = '<div class="admin-detalhe-caixa"><p>Carregando histórico de pedidos...</p></div>';
        } else if (!estadoAdmin.clientePedidos.length) {
          historicoHtml = '<div class="admin-detalhe-caixa"><p>Nenhum pedido registrado para este cliente até o momento.</p></div>';
        } else {
          historicoHtml = `<div class="admin-detalhe-caixa">
            <strong>Histórico de pedidos (${estadoAdmin.clientePedidos.length})</strong>
            <ul class="admin-sublista">${estadoAdmin.clientePedidos.map(p =>
              `<li><span><strong>${escapar(p.codigo)}</strong> · ${escapar(formatarData(p.criado_em))}</span><span><span class="badge badge-neutro">${escapar(ROTULO_PEDIDO[p.status] || p.status)}</span> <strong>${dinheiro(p.total_centavos)}</strong></span></li>`
            ).join('')}</ul>
          </div>`;
        }
      }
      return `<article class="admin-card ${c.ativo ? '' : 'admin-inativo'}">
        <div class="admin-card-topo">
          <div class="admin-item-info">
            <div class="admin-item-cabecalho">
              <strong>${escapar(c.nome)}</strong>
              <span class="badge ${c.ativo ? 'badge-ok' : 'badge-neutro'}">${c.ativo ? 'Ativo' : 'Inativo'}</span>
              <span class="badge badge-neutro">${c.total_pedidos} pedido(s)</span>
            </div>
            <p>${escapar(c.email)} · Cadastro em ${escapar(formatarData(c.criado_em))}</p>
          </div>
          <div class="admin-item-acoes">
            <button type="button" class="botao-secundario" data-cliente-pedidos="${c.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar pedidos' : 'Ver pedidos'}</button>
          </div>
        </div>
        ${historicoHtml}
      </article>`;
    }).join('') : '<p class="lead">Nenhum cliente encontrado para os filtros informados.</p>';

    return `<div class="admin-topo">
        <div><small>Relacionamento</small><h1>Clientes (${total})</h1></div>
      </div>
      <div class="admin-filtros admin-filtros-2">
        <input id="admin-cli-busca" type="search" aria-label="Pesquisar clientes" placeholder="Pesquisar por nome ou e-mail" value="${escapar(f.q)}">
        <select id="admin-cli-situacao" aria-label="Filtrar clientes por situação">
          <option value="todos" ${f.situacao === 'todos' ? 'selected' : ''}>Todas as situações</option>
          <option value="ativos" ${f.situacao === 'ativos' ? 'selected' : ''}>Somente ativos</option>
          <option value="inativos" ${f.situacao === 'inativos' ? 'selected' : ''}>Somente inativos</option>
        </select>
      </div>
      <div class="admin-lista">${linhas}</div>
      <div class="admin-paginacao">
        <button type="button" class="botao-secundario" data-cli-pag="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''}>Anterior</button>
        <span>Página ${pagina} de ${total_paginas}</span>
        <button type="button" class="botao-secundario" data-cli-pag="${pagina + 1}" ${pagina >= total_paginas ? 'disabled' : ''}>Próxima</button>
      </div>`;
  }

  function renderAtendimento() {
    const f = estadoAdmin.filtrosContatos;
    const { itens, total, pagina, total_paginas } = estadoAdmin.listaContatos;
    const linhas = itens.length ? itens.map(c => {
      const aberto = estadoAdmin.contatoAberto === c.id;
      const confirmando = estadoAdmin.confirmarArquivar === c.id;
      const opcoes = Object.entries(ROTULO_CONTATO).map(([val, label]) =>
        `<option value="${val}" ${(confirmando ? 'arquivado' : c.situacao) === val ? 'selected' : ''}>${escapar(label)}</option>`
      ).join('');
      return `<article class="admin-card ${c.situacao === 'arquivado' ? 'admin-inativo' : ''}">
        <div class="admin-card-topo">
          <div class="admin-item-info">
            <div class="admin-item-cabecalho">
              <strong>${escapar(c.protocolo)}</strong>
              <span class="badge ${BADGE_CONTATO[c.situacao] || 'badge-neutro'}">${escapar(ROTULO_CONTATO[c.situacao] || c.situacao)}</span>
            </div>
            <p><strong>${escapar(c.assunto)}</strong> — ${escapar(c.nome)} (${escapar(c.email)}) · ${escapar(formatarData(c.criado_em))}</p>
          </div>
          <div class="admin-item-acoes">
            <button type="button" class="botao-secundario" data-contato-abrir="${c.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar mensagem' : 'Ver mensagem'}</button>
          </div>
        </div>
        ${aberto ? `<div class="admin-detalhe-caixa">
          <p class="admin-mensagem-corpo">${escapar(c.mensagem)}</p>
          <div class="admin-status-linha">
            <label for="con-sit-${c.id}">Situação</label>
            <select id="con-sit-${c.id}" data-contato-select="${c.id}">${opcoes}</select>
            <button type="button" class="principal" data-contato-salvar="${c.id}">Salvar situação</button>
          </div>
          ${confirmando ? `<div class="status-contato status-aviso admin-confirmacao" role="alert">
            <span>Confirma o arquivamento da mensagem <strong>${escapar(c.protocolo)}</strong>?</span>
            <div class="admin-item-acoes">
              <button type="button" class="principal" data-contato-confirmar-arq="${c.id}">Confirmar arquivamento</button>
              <button type="button" class="botao-secundario" data-contato-cancelar-arq>Cancelar</button>
            </div>
          </div>` : ''}
        </div>` : ''}
      </article>`;
    }).join('') : '<p class="lead">Nenhuma mensagem encontrada para os filtros informados.</p>';

    return `<div class="admin-topo">
        <div><small>Central interna</small><h1>Atendimento (${total})</h1></div>
      </div>
      <p class="dica-campo">A alteração de situação atualiza apenas o registro interno de atendimento. Nenhum e-mail é enviado automaticamente.</p>
      <div class="admin-filtros admin-filtros-2">
        <input id="admin-con-busca" type="search" aria-label="Pesquisar mensagens de atendimento" placeholder="Pesquisar por protocolo, nome ou assunto" value="${escapar(f.q)}">
        <select id="admin-con-situacao" aria-label="Filtrar mensagens por situação">
          <option value="todos" ${f.situacao === 'todos' ? 'selected' : ''}>Todas as situações</option>
          <option value="recebido" ${f.situacao === 'recebido' ? 'selected' : ''}>Recebido</option>
          <option value="em_atendimento" ${f.situacao === 'em_atendimento' ? 'selected' : ''}>Em atendimento</option>
          <option value="respondido" ${f.situacao === 'respondido' ? 'selected' : ''}>Respondido</option>
          <option value="arquivado" ${f.situacao === 'arquivado' ? 'selected' : ''}>Arquivado</option>
        </select>
      </div>
      <div class="admin-lista">${linhas}</div>
      <div class="admin-paginacao">
        <button type="button" class="botao-secundario" data-con-pag="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''}>Anterior</button>
        <span>Página ${pagina} de ${total_paginas}</span>
        <button type="button" class="botao-secundario" data-con-pag="${pagina + 1}" ${pagina >= total_paginas ? 'disabled' : ''}>Próxima</button>
      </div>`;
  }

  function renderPedidos() {
    const f = estadoAdmin.filtrosPedidos;
    const { itens, total, pagina, total_paginas, transicoes } = estadoAdmin.listaPedidos;
    const linhas = itens.length ? itens.map(p => {
      const aberto = estadoAdmin.pedidoAberto === p.id;
      const detalhe = aberto && estadoAdmin.pedidoDetalhe?.id === p.id ? estadoAdmin.pedidoDetalhe : null;
      const proximos = (transicoes && transicoes[p.status]) || [];
      let detalheHtml = '';
      if (aberto) {
        if (estadoAdmin.carregandoPedidoDetalhe || !detalhe) {
          detalheHtml = '<div class="admin-detalhe-caixa"><p>Carregando detalhes do pedido...</p></div>';
        } else {
          const itensHtml = (detalhe.itens || []).map(i =>
            `<li><span>${i.quantidade} × ${escapar(i.produto_nome)} (${dinheiro(i.preco_unitario_centavos)} un.)</span><strong>${dinheiro(i.subtotal_centavos)}</strong></li>`
          ).join('');
          const estoqueNota = detalhe.estoque_restituido
            ? '<p><span class="badge badge-ok">Estoque já restituído</span></p>'
            : (detalhe.estoque_baixado ? '<p class="dica-campo">Ao cancelar este pedido, o estoque baixado será restituído uma única vez.</p>' : '<p class="dica-campo">Este pedido não baixou estoque (pagamento simulado recusado).</p>');
          const controleStatus = proximos.length
            ? `<div class="admin-status-linha">
                <label for="ped-st-${detalhe.id}">Nova situação</label>
                <select id="ped-st-${detalhe.id}" data-pedido-select="${detalhe.id}">
                  ${proximos.map(st => `<option value="${st}">${escapar(ROTULO_PEDIDO[st] || st)}</option>`).join('')}
                </select>
                <button type="button" class="principal" data-pedido-salvar="${detalhe.id}">Atualizar situação</button>
              </div>`
            : '<p class="dica-campo">Este pedido atingiu um estado final e não permite novas transições.</p>';
          detalheHtml = `<div class="admin-detalhe-caixa">
            <p><strong>Cliente:</strong> ${escapar(detalhe.cliente_nome)}${detalhe.cliente_email ? ' (' + escapar(detalhe.cliente_email) + ')' : ''}</p>
            ${detalhe.endereco_resumo ? `<p><strong>Entrega:</strong> ${escapar(detalhe.endereco_resumo)}</p>` : ''}
            <p><strong>Pagamento simulado:</strong> ${escapar(ROTULO_PAGAMENTO[detalhe.metodo_pagamento] || detalhe.metodo_pagamento)} · ${detalhe.pagamento_status === 'aprovado' ? 'Aprovado' : 'Recusado'}</p>
            <ul class="admin-sublista">${itensHtml}</ul>
            ${estoqueNota}
            ${controleStatus}
          </div>`;
        }
      }

      const pagBadge = p.pagamento_status === 'aprovado' ? 'badge-ok' : 'badge-erro';
      return `<article class="admin-card ${p.status === 'cancelado' ? 'admin-inativo' : ''}">
        <div class="admin-card-topo">
          <div class="admin-item-info">
            <div class="admin-item-cabecalho">
              <strong>${escapar(p.codigo)}</strong>
              <span class="badge ${BADGE_PEDIDO[p.status] || 'badge-neutro'}">${escapar(ROTULO_PEDIDO[p.status] || p.status)}</span>
              <span class="badge ${pagBadge}">${p.pagamento_status === 'aprovado' ? 'Simulação aprovada' : 'Simulação recusada'}</span>
            </div>
            <p>${escapar(p.cliente_nome)} · ${p.total_itens} item(ns) · ${escapar(formatarData(p.criado_em))} · Total simulado: <strong>${dinheiro(p.total_centavos)}</strong></p>
          </div>
          <div class="admin-item-acoes">
            <button type="button" class="botao-secundario" data-pedido-abrir="${p.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar detalhes' : 'Ver detalhes'}</button>
          </div>
        </div>
        ${detalheHtml}
      </article>`;
    }).join('') : '<p class="lead">Nenhum pedido encontrado para os filtros informados.</p>';

    return `<div class="admin-topo">
        <div><small>Operação simulada</small><h1>Pedidos (${total})</h1></div>
      </div>
      <p class="dica-campo">Todos os valores exibidos são simulados para demonstração acadêmica, sem transações financeiras reais.</p>
      <div class="admin-filtros admin-filtros-2">
        <input id="admin-ped-busca" type="search" aria-label="Pesquisar pedidos" placeholder="Pesquisar por código ou cliente" value="${escapar(f.q)}">
        <select id="admin-ped-status" aria-label="Filtrar pedidos por situação">
          <option value="todos" ${f.status === 'todos' ? 'selected' : ''}>Todas as situações</option>
          <option value="pendente" ${f.status === 'pendente' ? 'selected' : ''}>Pendente</option>
          <option value="confirmado" ${f.status === 'confirmado' ? 'selected' : ''}>Confirmado</option>
          <option value="enviado" ${f.status === 'enviado' ? 'selected' : ''}>Enviado</option>
          <option value="entregue" ${f.status === 'entregue' ? 'selected' : ''}>Entregue</option>
          <option value="cancelado" ${f.status === 'cancelado' ? 'selected' : ''}>Cancelado</option>
        </select>
      </div>
      <div class="admin-lista">${linhas}</div>
      <div class="admin-paginacao">
        <button type="button" class="botao-secundario" data-ped-pag="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''}>Anterior</button>
        <span>Página ${pagina} de ${total_paginas}</span>
        <button type="button" class="botao-secundario" data-ped-pag="${pagina + 1}" ${pagina >= total_paginas ? 'disabled' : ''}>Próxima</button>
      </div>`;
  }

  function renderConteudoAba() {
    if (estadoAdmin.aba === 'produtos') return renderProdutos();
    if (estadoAdmin.aba === 'pedidos') return renderPedidos();
    if (estadoAdmin.aba === 'clientes') return renderClientes();
    if (estadoAdmin.aba === 'atendimento') return renderAtendimento();
    return renderDashboard();
  }

  function renderLayout() {
    const avisoHtml = estadoAdmin.aviso.texto
      ? `<div id="admin-aviso" class="status-contato status-${estadoAdmin.aviso.tipo}" role="status" aria-live="polite">${escapar(estadoAdmin.aviso.texto)}</div>`
      : '<div id="admin-aviso" class="status-contato" role="status" aria-live="polite"></div>';
    const reauthHtml = estadoAdmin.reauthPendente
      ? `<form id="form-admin-reauth" class="admin-reauth" novalidate>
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
        </form>`
      : '';

    return `<div class="admin-shell">
      <aside class="admin-sidebar" aria-label="Navegação administrativa">
        <small>Administração</small>
        <div class="admin-nav" role="navigation" aria-label="Seções do painel">
          <button type="button" data-admin-aba="dashboard" aria-current="${estadoAdmin.aba === 'dashboard' ? 'page' : 'false'}">Dashboard</button>
          <button type="button" data-admin-aba="produtos" aria-current="${estadoAdmin.aba === 'produtos' ? 'page' : 'false'}">Produtos</button>
          <button type="button" data-admin-aba="pedidos" aria-current="${estadoAdmin.aba === 'pedidos' ? 'page' : 'false'}">Pedidos</button>
          <button type="button" data-admin-aba="clientes" aria-current="${estadoAdmin.aba === 'clientes' ? 'page' : 'false'}">Clientes</button>
          <button type="button" data-admin-aba="atendimento" aria-current="${estadoAdmin.aba === 'atendimento' ? 'page' : 'false'}">Atendimento</button>
          <a href="#inicio" class="admin-voltar">← Voltar à loja</a>
        </div>
      </aside>
      <section class="painel admin-conteudo">
        ${avisoHtml}
        ${reauthHtml}
        ${renderConteudoAba()}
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
    if (dash.status === 401) {
      limparEstado();
      return { acesso: 401, mensagem: dash.dados?.mensagem || 'Entre com uma conta de administrador para acessar o painel.' };
    }
    if (dash.status === 403) {
      limparEstado();
      return { acesso: 403, mensagem: 'Acesso restrito a administradores.' };
    }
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
    } else if (estadoAdmin.aba === 'pedidos') {
      const f = estadoAdmin.filtrosPedidos;
      const lista = await apiGet({
        acao: 'pedidos',
        q: f.q,
        status: f.status,
        pagina: f.pagina
      });
      if (lista.status === 200 && lista.dados?.ok) {
        estadoAdmin.listaPedidos = lista.dados;
      } else {
        estadoAdmin.aviso = { tipo: 'erro', texto: lista.dados?.mensagem || 'Não foi possível carregar os pedidos.' };
      }
    } else if (estadoAdmin.aba === 'clientes') {
      const f = estadoAdmin.filtrosClientes;
      const lista = await apiGet({
        acao: 'clientes',
        q: f.q,
        situacao: f.situacao,
        pagina: f.pagina
      });
      if (lista.status === 200 && lista.dados?.ok) {
        estadoAdmin.listaClientes = lista.dados;
      } else {
        estadoAdmin.aviso = { tipo: 'erro', texto: lista.dados?.mensagem || 'Não foi possível carregar os clientes.' };
      }
    } else if (estadoAdmin.aba === 'atendimento') {
      const f = estadoAdmin.filtrosContatos;
      const lista = await apiGet({
        acao: 'contatos',
        q: f.q,
        situacao: f.situacao,
        pagina: f.pagina
      });
      if (lista.status === 200 && lista.dados?.ok) {
        estadoAdmin.listaContatos = lista.dados;
      } else {
        estadoAdmin.aviso = { tipo: 'erro', texto: lista.dados?.mensagem || 'Não foi possível carregar as mensagens.' };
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

    if (root.NexoConta?.estaLogoutPendente?.()) {
      limparEstado();
      container.innerHTML = renderBloqueado(
        'Encerramento de sessão pendente',
        'A área administrativa está bloqueada até a confirmação do encerramento de sessão no servidor.',
        true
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
              await recarregar();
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
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
      });
    });

    container.querySelectorAll('[data-admin-aba]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.aba = btn.dataset.adminAba;
        estadoAdmin.aviso = { tipo: '', texto: '' };
        estadoAdmin.confirmarArquivar = null;
        recarregar();
      });
    });

    container.querySelectorAll('[data-pedido-abrir]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.pedidoAbrir);
        if (estadoAdmin.pedidoAberto === id) {
          estadoAdmin.pedidoAberto = null;
          estadoAdmin.pedidoDetalhe = null;
          container.innerHTML = renderLayout();
          vincularEventos(container, hooks);
          return;
        }
        estadoAdmin.pedidoAberto = id;
        estadoAdmin.pedidoDetalhe = null;
        estadoAdmin.carregandoPedidoDetalhe = true;
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);

        const res = await apiGet({ acao: 'pedido_detalhe', id });
        estadoAdmin.carregandoPedidoDetalhe = false;
        if (res.status === 200 && res.dados?.ok) {
          estadoAdmin.pedidoDetalhe = res.dados.pedido;
        } else {
          estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível carregar os detalhes do pedido.' };
        }
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
      });
    });

    const executarAtualizacaoPedido = async (id, novoStatus) => {
      if (estadoAdmin.ocupado) return;
      estadoAdmin.ocupado = true;
      try {
        const res = await apiPost({ acao: 'atualizar_pedido', id, status: novoStatus });
        if (res.status === 200 && res.dados?.ok) {
          if (res.dados.metricas) estadoAdmin.metricas = res.dados.metricas;
          if (res.dados.pedido) estadoAdmin.pedidoDetalhe = res.dados.pedido;
          estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
          if (res.dados.estoque_restituido_agora) {
            await hooks.recarregarCatalogo();
          }
          await recarregar();
        } else if (res.status === 403 && res.dados?.reautenticacao_necessaria) {
          estadoAdmin.reauthPendente = {
            mensagem: res.dados.mensagem || 'Confirme sua senha de administrador para cancelar este pedido.',
            retomar: () => executarAtualizacaoPedido(id, novoStatus)
          };
          container.innerHTML = renderLayout();
          vincularEventos(container, hooks);
        } else {
          estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível atualizar a situação do pedido.' };
          await recarregar();
        }
      } finally {
        estadoAdmin.ocupado = false;
      }
    };

    container.querySelectorAll('[data-pedido-salvar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.pedidoSalvar);
        const sel = container.querySelector(`[data-pedido-select="${id}"]`);
        if (!sel) return;
        executarAtualizacaoPedido(id, sel.value);
      });
    });

    container.querySelectorAll('[data-ped-pag]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.filtrosPedidos.pagina = Math.max(1, Number(btn.dataset.pedPag));
        estadoAdmin.pedidoAberto = null;
        estadoAdmin.pedidoDetalhe = null;
        recarregar();
      });
    });

    const pedBusca = container.querySelector('#admin-ped-busca');
    if (pedBusca) {
      let debounce;
      pedBusca.addEventListener('input', () => {
        estadoAdmin.filtrosPedidos.q = pedBusca.value;
        estadoAdmin.filtrosPedidos.pagina = 1;
        estadoAdmin.pedidoAberto = null;
        estadoAdmin.pedidoDetalhe = null;
        clearTimeout(debounce);
        debounce = setTimeout(() => recarregar().then(() => {
          const novo = container.querySelector('#admin-ped-busca');
          if (novo) { novo.focus(); novo.setSelectionRange(novo.value.length, novo.value.length); }
        }), 250);
      });
    }

    const pedStatus = container.querySelector('#admin-ped-status');
    if (pedStatus) {
      pedStatus.addEventListener('change', () => {
        estadoAdmin.filtrosPedidos.status = pedStatus.value;
        estadoAdmin.filtrosPedidos.pagina = 1;
        estadoAdmin.pedidoAberto = null;
        estadoAdmin.pedidoDetalhe = null;
        recarregar();
      });
    }

    container.querySelectorAll('[data-cliente-pedidos]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.clientePedidos);
        if (estadoAdmin.clienteAberto === id) {
          estadoAdmin.clienteAberto = null;
          estadoAdmin.clientePedidos = [];
          container.innerHTML = renderLayout();
          vincularEventos(container, hooks);
          return;
        }
        estadoAdmin.clienteAberto = id;
        estadoAdmin.clientePedidos = [];
        estadoAdmin.carregandoClientePedidos = true;
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);

        const res = await apiGet({ acao: 'cliente_pedidos', cliente_id: id });
        estadoAdmin.carregandoClientePedidos = false;
        if (res.status === 200 && res.dados?.ok) {
          estadoAdmin.clientePedidos = res.dados.pedidos || [];
        } else {
          estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível carregar os pedidos do cliente.' };
        }
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
      });
    });

    container.querySelectorAll('[data-cli-pag]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.filtrosClientes.pagina = Math.max(1, Number(btn.dataset.cliPag));
        estadoAdmin.clienteAberto = null;
        recarregar();
      });
    });

    const cliBusca = container.querySelector('#admin-cli-busca');
    if (cliBusca) {
      let debounce;
      cliBusca.addEventListener('input', () => {
        estadoAdmin.filtrosClientes.q = cliBusca.value;
        estadoAdmin.filtrosClientes.pagina = 1;
        estadoAdmin.clienteAberto = null;
        clearTimeout(debounce);
        debounce = setTimeout(() => recarregar().then(() => {
          const novo = container.querySelector('#admin-cli-busca');
          if (novo) { novo.focus(); novo.setSelectionRange(novo.value.length, novo.value.length); }
        }), 250);
      });
    }

    const cliSit = container.querySelector('#admin-cli-situacao');
    if (cliSit) {
      cliSit.addEventListener('change', () => {
        estadoAdmin.filtrosClientes.situacao = cliSit.value;
        estadoAdmin.filtrosClientes.pagina = 1;
        estadoAdmin.clienteAberto = null;
        recarregar();
      });
    }

    const salvarSituacaoContato = async (id, situacao) => {
      if (estadoAdmin.ocupado) return;
      estadoAdmin.ocupado = true;
      try {
        const res = await apiPost({ acao: 'atualizar_contato', id, situacao });
        estadoAdmin.confirmarArquivar = null;
        if (res.status === 200 && res.dados?.ok) {
          if (res.dados.metricas) estadoAdmin.metricas = res.dados.metricas;
          estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
          await recarregar();
        } else {
          estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível atualizar a situação.' };
          await recarregar();
        }
      } finally {
        estadoAdmin.ocupado = false;
      }
    };

    container.querySelectorAll('[data-contato-abrir]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.contatoAbrir);
        estadoAdmin.contatoAberto = estadoAdmin.contatoAberto === id ? null : id;
        estadoAdmin.confirmarArquivar = null;
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
      });
    });

    container.querySelectorAll('[data-contato-salvar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.contatoSalvar);
        const sel = container.querySelector(`[data-contato-select="${id}"]`);
        const item = estadoAdmin.listaContatos.itens.find(c => c.id === id);
        if (!sel || !item) return;
        const novaSituacao = sel.value;
        if (novaSituacao === 'arquivado' && item.situacao !== 'arquivado') {
          estadoAdmin.confirmarArquivar = id;
          container.innerHTML = renderLayout();
          vincularEventos(container, hooks);
          return;
        }
        salvarSituacaoContato(id, novaSituacao);
      });
    });

    container.querySelectorAll('[data-contato-confirmar-arq]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.contatoConfirmarArq);
        salvarSituacaoContato(id, 'arquivado');
      });
    });

    container.querySelectorAll('[data-contato-cancelar-arq]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.confirmarArquivar = null;
        container.innerHTML = renderLayout();
        vincularEventos(container, hooks);
      });
    });

    container.querySelectorAll('[data-con-pag]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.filtrosContatos.pagina = Math.max(1, Number(btn.dataset.conPag));
        estadoAdmin.contatoAberto = null;
        estadoAdmin.confirmarArquivar = null;
        recarregar();
      });
    });

    const conBusca = container.querySelector('#admin-con-busca');
    if (conBusca) {
      let debounce;
      conBusca.addEventListener('input', () => {
        estadoAdmin.filtrosContatos.q = conBusca.value;
        estadoAdmin.filtrosContatos.pagina = 1;
        estadoAdmin.contatoAberto = null;
        estadoAdmin.confirmarArquivar = null;
        clearTimeout(debounce);
        debounce = setTimeout(() => recarregar().then(() => {
          const novo = container.querySelector('#admin-con-busca');
          if (novo) { novo.focus(); novo.setSelectionRange(novo.value.length, novo.value.length); }
        }), 250);
      });
    }

    const conSit = container.querySelector('#admin-con-situacao');
    if (conSit) {
      conSit.addEventListener('change', () => {
        estadoAdmin.filtrosContatos.situacao = conSit.value;
        estadoAdmin.filtrosContatos.pagina = 1;
        estadoAdmin.contatoAberto = null;
        estadoAdmin.confirmarArquivar = null;
        recarregar();
      });
    }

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

    const executarAlternarStatus = async (id, ativo) => {
      if (estadoAdmin.ocupado) return;
      estadoAdmin.ocupado = true;
      try {
        const res = await apiPost({ acao: 'alternar_status', id, ativo });
        if (res.status === 200 && res.dados?.ok) {
          estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
          await hooks.recarregarCatalogo();
          await recarregar();
        } else if (res.status === 403 && res.dados?.reautenticacao_necessaria) {
          estadoAdmin.reauthPendente = {
            mensagem: res.dados.mensagem || 'Confirme sua senha de administrador para desativar este produto.',
            retomar: () => executarAlternarStatus(id, ativo)
          };
          container.innerHTML = renderLayout();
          vincularEventos(container, hooks);
        } else {
          estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível alterar o status.' };
          await recarregar();
        }
      } finally {
        estadoAdmin.ocupado = false;
      }
    };

    container.querySelectorAll('[data-admin-status]').forEach(btn => {
      btn.addEventListener('click', () => {
        executarAlternarStatus(Number(btn.dataset.adminStatus), Number(btn.dataset.ativo));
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

  root.NexoAdmin = { montar, parseCentavos, limparEstado };
})(typeof window !== 'undefined' ? window : globalThis);
